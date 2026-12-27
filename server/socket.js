const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Message = require('./models/Message');
const User = require('./models/User');
const { getOwnedMediaAsset } = require('./utils/mediaStorage');
const { AUTH_COOKIE_NAME } = require('./utils/session');
const { findAccessibleConversation } = require('./utils/conversationAccess');
const { isAllowedClientOrigin } = require('./utils/requestProtection');

function registerSocketHandlers(io) {
    io.use(async (socket, next) => {
        let user;
        try {
            const cookieToken = socket.request.cookies?.[AUTH_COOKIE_NAME];
            if (cookieToken && !isAllowedClientOrigin(socket.handshake.headers.origin)) {
                return next(new Error('Request origin is not allowed'));
            }
            const token = cookieToken || socket.handshake.auth?.token;
            if (!token) return next(new Error('Authentication required'));
            user = jwt.verify(token, process.env.JWT_SECRET);
        } catch (error) {
            next(new Error('Invalid or expired token'));
            return;
        }
        if (!user.userId || (user.scope && user.scope !== 'session') || !mongoose.isValidObjectId(user.userId)) {
            return next(new Error('Invalid or expired token'));
        }
        try {
            const currentUser = await User.findById(user.userId).select('+sessionVersion');
            if (!currentUser || Number(user.sessionVersion || 0) !== Number(currentUser.sessionVersion || 0)) {
                return next(new Error('Invalid or expired token'));
            }
        } catch (error) {
            console.error('❌ Socket session check failed:', error.message);
            return next(new Error('Authentication service unavailable'));
        }
        socket.user = user;
        return next();
    });

    io.on('connection', (socket) => {
        const currentUserId = socket.user.userId;
        socket.join(`user:${currentUserId}`);
        User.findByIdAndUpdate(currentUserId, { status: 'online' })
            .then(() => io.emit('presence:update', { userId: currentUserId, status: 'online' }))
            .catch((error) => console.error('❌ Presence update failed:', error.message));

        socket.on('conversation:join', async (conversationId) => {
            const conversation = await findAccessibleConversation(conversationId, currentUserId);
            if (conversation) socket.join(`conversation:${conversationId}`);
        });
        socket.on('conversation:leave', (conversationId) => socket.leave(`conversation:${conversationId}`));
        socket.on('typing:start', (conversationId) => {
            const room = `conversation:${conversationId}`;
            if (socket.rooms.has(room)) socket.to(room).emit('typing:start', { conversationId, userId: currentUserId });
        });
        socket.on('typing:stop', (conversationId) => {
            const room = `conversation:${conversationId}`;
            if (socket.rooms.has(room)) socket.to(room).emit('typing:stop', { conversationId, userId: currentUserId });
        });

        socket.on('message:send', async (payload, callback) => {
            try {
                const messageText = String(payload?.message || '').trim();
                const mediaUrl = String(payload?.mediaUrl || '').trim();
                const messageType = payload?.messageType || 'text';
                if (!payload?.conversationId || (!messageText && !mediaUrl)) {
                    return callback?.({ error: 'Conversation and message content are required' });
                }
                if (!['text', 'image', 'video', 'document', 'voice', 'location'].includes(messageType)) {
                    return callback?.({ error: 'Message type is invalid' });
                }
                const ownedMedia = mediaUrl ? getOwnedMediaAsset(mediaUrl, currentUserId) : null;
                if (messageType === 'image' && ownedMedia && ownedMedia.resourceType !== 'image') {
                    return callback?.({ error: 'Image message must use an image upload' });
                }
                if ((messageType === 'video' || messageType === 'voice') && ownedMedia && ownedMedia.resourceType !== 'video') {
                    return callback?.({ error: `${messageType === 'voice' ? 'Voice' : 'Video'} message must use a valid ${messageType === 'voice' ? 'audio' : 'video'} upload` });
                }
                const conversation = await findAccessibleConversation(payload.conversationId, currentUserId);
                if (!conversation) return callback?.({ error: 'Conversation not found' });
                const message = await Message.create({
                    conversation: conversation._id,
                    sender: currentUserId,
                    message: messageText,
                    messageType,
                    mediaUrl,
                    mediaPublicId: ownedMedia?.publicId || '',
                    replyTo: payload.replyTo || null,
                    delivered: true
                });
                conversation.lastMessage = message._id;
                await conversation.save();
                await message.populate('sender', 'name username profilePicture');
                io.to(`conversation:${conversation._id}`).emit('message:new', message);
                conversation.participants
                    .filter((participant) => String(participant) !== String(currentUserId))
                    .forEach((participant) => io.to(`user:${participant}`).emit('message:notification', message));
                io.to(`user:${currentUserId}`).emit('message:delivered', { messageId: message._id });
                callback?.({ message });
            } catch (error) {
                callback?.({ error: 'Message could not be sent' });
            }
        });

        socket.on('message:seen', async (messageId) => {
            if (!mongoose.isValidObjectId(messageId)) return;
            const candidate = await Message.findOne({
                _id: messageId,
                sender: { $ne: currentUserId }
            }).select('conversation');
            if (!candidate) return;
            const conversation = await findAccessibleConversation(candidate.conversation, currentUserId);
            if (!conversation) return;
            const message = await Message.findOneAndUpdate(
                { _id: messageId, conversation: conversation._id, sender: { $ne: currentUserId } },
                { seen: true, delivered: true },
                { new: true }
            );
            if (message) {
                io.to(`conversation:${message.conversation}`).emit('message:seen', { messageId });
            }
        });

        socket.on('disconnect', async () => {
            try {
                const remainingSockets = await io.in(`user:${currentUserId}`).fetchSockets();
                if (remainingSockets.length > 0) return;

                await User.findByIdAndUpdate(currentUserId, { status: 'offline', lastSeen: new Date() });
                io.emit('presence:update', { userId: currentUserId, status: 'offline' });
            } catch (error) {
                console.error('❌ Presence update failed:', error.message);
            }
        });
    });
}

module.exports = registerSocketHandlers;
