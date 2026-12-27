require('dotenv').config();

const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const http = require('http');
const rateLimit = require('express-rate-limit');
const { Server } = require('socket.io');

const authRoutes = require('./routes/auth');
const postRoutes = require('./routes/posts');
const messageRoutes = require('./routes/messages');
const userRoutes = require('./routes/users');
const locationRoutes = require('./routes/locations');
const storyRoutes = require('./routes/stories');
const reelRoutes = require('./routes/reels');
const mediaRoutes = require('./routes/media');
const searchRoutes = require('./routes/search');
const settingsRoutes = require('./routes/settings');
const savedRoutes = require('./routes/saved');
const adminRoutes = require('./routes/admin');
const Notification = require('./models/Notification');
const User = require('./models/User');
const Report = require('./models/Report');
const registerSocketHandlers = require('./socket');
const cleanupExpiredStories = require('./services/cleanupExpiredStories');
const { createRequestOriginProtection, isAllowedClientOrigin } = require('./utils/requestProtection');
const { visibleUserIds } = require('./utils/profileAccess');

const app = express();
const PORT = process.env.PORT || 4000;
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
const corsOptions = {
    credentials: true,
    origin: (origin, callback) => callback(null, !origin || isAllowedClientOrigin(origin))
};
const server = http.createServer(app);
const io = new Server(server, {
    cors: corsOptions
});
app.set('io', io);
io.engine.use(cookieParser());

// =========================
// Middleware
// =========================

app.use(cors(corsOptions));
app.use(helmet());
app.use(cookieParser());
app.use(express.json({ limit: '10mb' }));
app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));
app.use(createRequestOriginProtection());

// =========================
// Authentication Routes
// =========================

app.use('/api/auth', authRoutes);
app.use('/api/posts', postRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/users', userRoutes);
app.use('/api/locations', locationRoutes);
app.use('/api/stories', storyRoutes);
app.use('/api/reels', reelRoutes);
app.use('/api/media', mediaRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/saved', savedRoutes);
app.use('/api/admin', adminRoutes);

app.get('/api/notifications', require('./middleware/authMiddleware'), async (req, res) => {
    try {
        const [notifications, currentUser] = await Promise.all([
            Notification.find({ recipient: req.user.userId })
                .populate('actor', 'name username profilePicture')
                .populate('post', 'image media caption user')
                .sort({ createdAt: -1 })
                .limit(50),
            User.findById(req.user.userId).select('following')
        ]);
        const followingIds = new Set((currentUser?.following || []).map(String));
        const contentVisibleToUser = new Set((await visibleUserIds(req.user.userId)).map(String));
        const responseItems = await Promise.all(notifications.map(async (notification) => {
            const result = notification.toObject();
            if (result.post && !contentVisibleToUser.has(String(result.post.user))) {
                result.post = null;
            }
            result.followBack = ['follow', 'follow_accept'].includes(notification.type)
                && Boolean(notification.actor)
                && !followingIds.has(String(notification.actor._id));
            return result;
        }));
        return res.json(responseItems);
    } catch (error) {
        console.error('❌ Notification load failed:', error.message);
        return res.status(500).json({ message: 'Unable to load notifications' });
    }
});

app.patch('/api/notifications/read', require('./middleware/authMiddleware'), async (req, res) => {
    try {
        await Notification.updateMany({ recipient: req.user.userId, read: false }, { read: true });
        return res.json({ message: 'Notifications marked as read' });
    } catch (error) {
        console.error('❌ Notification read update failed:', error.message);
        return res.status(500).json({ message: 'Unable to update notifications' });
    }
});

app.patch('/api/notifications/:id/read', require('./middleware/authMiddleware'), async (req, res) => {
    try {
        const notification = await Notification.findOneAndUpdate(
            { _id: req.params.id, recipient: req.user.userId },
            { read: true },
            { new: true }
        );
        if (!notification) return res.status(404).json({ message: 'Notification not found' });
        return res.json({ notificationId: String(notification._id), read: true });
    } catch (error) {
        console.error('❌ Notification read update failed:', error.message);
        return res.status(500).json({ message: 'Unable to update notification' });
    }
});

app.post('/api/reports', require('./middleware/authMiddleware'), async (req, res) => {
    const { post, reportedUser, reason } = req.body;
    if ((!post && !reportedUser) || !reason?.trim()) {
        return res.status(400).json({ message: 'A target and report reason are required' });
    }
    const report = await Report.create({ reporter: req.user.userId, post, reportedUser, reason: reason.trim() });
    res.status(201).json({ message: 'Report submitted', reportId: report._id });
});

app.get('/', (req, res) => {
    const connected = mongoose.connection.readyState === 1;
    res.status(connected ? 200 : 503).json({
        status: connected ? 'ok' : 'unavailable',
        database: connected ? 'connected' : 'disconnected'
    });
});

app.use('/api', (req, res) => {
    res.status(404).json({ message: 'API route not found' });
});

app.use((req, res) => {
    res.status(404).json({ message: 'Route not found' });
});

app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);

    const isLargeUpload = error.type === 'entity.too.large' || error.code === 'LIMIT_FILE_SIZE';
    const statusCode = isLargeUpload ? 413 : Number(error.statusCode || error.status) || 500;
    if (statusCode >= 500) console.error('❌ Request failed:', error.message);

    const message = isLargeUpload
        ? 'Upload is too large. Please choose a smaller file.'
        : statusCode >= 500
            ? 'Internal server error'
            : error.message || 'Request failed';
    res.status(statusCode).json({ message });
});

registerSocketHandlers(io);

async function startServer() {
    if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required');
    if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is required');

    await mongoose.connect(process.env.MONGO_URI);
    console.log('✅ MongoDB connected');

    const runStoryCleanup = () => cleanupExpiredStories().catch((error) => {
        console.error('❌ Expired story cleanup failed:', error.message);
    });
    runStoryCleanup();
    const storyCleanupTimer = setInterval(runStoryCleanup, 60 * 60 * 1000);
    storyCleanupTimer.unref();

    await new Promise((resolve, reject) => {
        const handleError = (error) => {
            server.off('listening', handleListening);
            reject(error);
        };
        const handleListening = () => {
            server.off('error', handleError);
            resolve();
        };
        server.once('error', handleError);
        server.once('listening', handleListening);
        server.listen(PORT);
    });

    console.log(`🚀 Server running on http://localhost:${PORT}`);
}

startServer().catch(async (error) => {
    console.error('❌ Server startup failed:', error.message);
    await mongoose.disconnect().catch((disconnectError) => {
        console.error('❌ MongoDB disconnect failed:', disconnectError.message);
    });
    process.exitCode = 1;
});
