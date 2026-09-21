const jwt = require('jsonwebtoken');
const Conversation = require('./models/Conversation');
const Message = require('./models/Message');
const User = require('./models/User');

function registerSocketHandlers(io) {
    io.use((socket, next) => {
        try {
            const token = socket.handshake.auth?.token;
            if (!token) return next(new Error('Authentication required'));
            socket.user = jwt.verify(token, process.env.JWT_SECRET);
            next();
        } catch (error) {
            next(new Error('Invalid or expired token'));
        }
    });

    io.on('connection', (socket) => {
        const currentUserId = socket.user.userId;
        socket.join(`user:${currentUserId}`);
        User.findByIdAndUpdate(currentUserId, { status: 'online' }).catch(() => undefined);
        io.emit('presence:update', { userId: currentUserId, status: 'online' });

        socket.on('conversation:join', async (conversationId) => {
            const conversation = await Conversation.exists({ _id: conversationId, participants: currentUserId });
            if (conversation) socket.join(`conversation:${conversationId}`);
        });
        socket.on('conversation:leave', (conversationId) => socket.leave(`conversation:${conversationId}`));
        socket.on('typing:start', (conversationId) => socket.to(`conversation:${conversationId}`).emit('typing:start', { conversationId, userId: currentUserId }));
        socket.on('typing:stop', (conversationId) => socket.to(`conversation:${conversationId}`).emit('typing:stop', { conversationId, userId: currentUserId }));

        socket.on('message:send', async (payload, callback) => {
            try {
                const messageText = String(payload?.message || '').trim();
                const mediaUrl = String(payload?.mediaUrl || '').trim();
                if (!payload?.conversationId || (!messageText && !mediaUrl)) {
                    return callback?.({ error: 'Conversation and message content are required' });
                }
                const conversation = await Conversation.findOne({ _id: payload.conversationId, participants: currentUserId });
                if (!conversation) return callback?.({ error: 'Conversation not found' });
                const message = await Message.create({
                    conversation: conversation._id,
                    sender: currentUserId,
                    message: messageText,
                    messageType: payload.messageType || 'text',
                    mediaUrl,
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
            const message = await Message.findOneAndUpdate(
                { _id: messageId, sender: { $ne: currentUserId } },
                { seen: true, delivered: true },
                { new: true }
            );
            if (message) {
                io.to(`conversation:${message.conversation}`).emit('message:seen', { messageId });
            }
        });

        socket.on('disconnect', () => {
            User.findByIdAndUpdate(currentUserId, { status: 'offline', lastSeen: new Date() }).catch(() => undefined);
            io.emit('presence:update', { userId: currentUserId, status: 'offline' });
        });
    });
}

module.exports = registerSocketHandlers;
