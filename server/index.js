require('dotenv').config();

const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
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
const searchRoutes = require('./routes/search');
const settingsRoutes = require('./routes/settings');
const savedRoutes = require('./routes/saved');
const Notification = require('./models/Notification');
const Report = require('./models/Report');
const registerSocketHandlers = require('./socket');

const app = express();
const PORT = process.env.PORT || 4000;
const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: process.env.CLIENT_ORIGIN || 'http://localhost:3000' }
});

// =========================
// Middleware
// =========================
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:3000' }));
app.use(express.json({ limit: '10mb' }));
app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));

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
app.use('/api/search', searchRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/saved', savedRoutes);

app.get('/api/notifications', require('./middleware/authMiddleware'), async (req, res) => {
    const notifications = await Notification.find({ recipient: req.user.userId })
        .populate('actor', 'name username profilePicture')
        .sort({ createdAt: -1 })
        .limit(50);
    res.json(notifications);
});

app.patch('/api/notifications/read', require('./middleware/authMiddleware'), async (req, res) => {
    await Notification.updateMany({ recipient: req.user.userId, read: false }, { read: true });
    res.json({ message: 'Notifications marked as read' });
});

app.post('/api/reports', require('./middleware/authMiddleware'), async (req, res) => {
    const { post, reportedUser, reason } = req.body;
    if ((!post && !reportedUser) || !reason?.trim()) {
        return res.status(400).json({ message: 'A target and report reason are required' });
    }
    const report = await Report.create({ reporter: req.user.userId, post, reportedUser, reason: reason.trim() });
    res.status(201).json({ message: 'Report submitted', reportId: report._id });
});

app.use((error, req, res, next) => {
    if (error.type === 'entity.too.large') {
        return res.status(413).json({ message: 'Upload is too large. Please choose a file under 10 MB.' });
    }
    return next(error);
});

// =========================
// MongoDB Connection
// =========================
mongoose
    .connect(process.env.MONGO_URI)
    .then(() => {
        console.log('✅ MongoDB connected');
    })
    .catch((error) => {
        console.error('❌ MongoDB connection error:', error.message);
    });

// =========================
// Test Route
// =========================
app.get('/', (req, res) => {
    res.send('Yuwa Platform API is running!');
});

// =========================
// JWT Secret Check
// =========================
console.log(
    '🔐 JWT_SECRET loaded:',
    process.env.JWT_SECRET ? 'YES' : 'NO'
);

// =========================
// Start Server
// =========================
registerSocketHandlers(io);

server.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
});