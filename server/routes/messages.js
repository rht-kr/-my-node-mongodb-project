const express = require('express');
const mongoose = require('mongoose');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const User = require('../models/User');
const authMiddleware = require('../middleware/authMiddleware');
const { deleteMedia, getOwnedMediaAsset } = require('../utils/mediaStorage');
const {
    findAccessibleConversation,
    getBlockedUserIds,
    isBlockedDirectConversation
} = require('../utils/conversationAccess');

const router = express.Router();
router.use(authMiddleware);
const currentUserId = (req) => req.user.userId;

router.get('/conversations', async (req, res) => {
    try {
        const userId = currentUserId(req);
        const conversations = await Conversation.find({ participants: userId })
            .populate('participants', 'name username profilePicture status lastSeen')
            .populate('lastMessage')
            .populate('group')
            .sort({ updatedAt: -1 });
        const blockedUserIds = await getBlockedUserIds(userId);
        res.json(conversations.filter((conversation) => (
            !isBlockedDirectConversation(conversation, userId, blockedUserIds)
        )));
    } catch (error) {
        res.status(500).json({ message: 'Failed to load conversations' });
    }
});

router.post('/conversations/direct', async (req, res) => {
    try {
        const { participantId } = req.body;
        if (!mongoose.isValidObjectId(participantId) || String(participantId) === String(currentUserId(req))) {
            return res.status(400).json({ message: 'A different participant is required' });
        }
        const participantExists = await User.exists({ _id: participantId });
        if (!participantExists) return res.status(404).json({ message: 'User not found' });
        const blockedUserIds = await getBlockedUserIds(currentUserId(req));
        if (blockedUserIds.has(String(participantId))) {
            return res.status(403).json({ message: 'This conversation is unavailable' });
        }
        let conversation = await Conversation.findOne({
            type: 'direct',
            participants: { $all: [currentUserId(req), participantId], $size: 2 }
        });
        if (!conversation) {
            conversation = await Conversation.create({ type: 'direct', participants: [currentUserId(req), participantId] });
        }
        await conversation.populate('participants', 'name username profilePicture status lastSeen');
        res.status(201).json(conversation);
    } catch (error) {
        res.status(500).json({ message: 'Failed to create conversation' });
    }
});

router.get('/conversations/:conversationId/messages', async (req, res) => {
    try {
        const conversation = await findAccessibleConversation(req.params.conversationId, currentUserId(req));
        if (!conversation) return res.status(404).json({ message: 'Conversation not found' });
        const messages = await Message.find({ conversation: conversation._id, deletedAt: null })
            .populate('sender', 'name username profilePicture')
            .populate('replyTo')
            .sort({ createdAt: 1 })
            .limit(200);
        res.json(messages);
    } catch (error) {
        res.status(500).json({ message: 'Failed to load messages' });
    }
});

router.post('/messages', async (req, res) => {
    try {
        const { conversationId, message, messageType = 'text', mediaUrl = '', replyTo = null } = req.body || {};
        const trimmedMessage = String(message || '').trim();
        const trimmedMediaUrl = String(mediaUrl || '').trim();
        if (!conversationId || (!trimmedMessage && !trimmedMediaUrl)) {
            return res.status(400).json({ message: 'Conversation and message content are required' });
        }
        if (!['text', 'image', 'video', 'document', 'voice', 'location'].includes(messageType)) {
            return res.status(400).json({ message: 'Message type is invalid' });
        }
        const ownedMedia = trimmedMediaUrl ? getOwnedMediaAsset(trimmedMediaUrl, currentUserId(req)) : null;
        if (messageType === 'image' && ownedMedia && ownedMedia.resourceType !== 'image') {
            return res.status(400).json({ message: 'Image message must use an image upload' });
        }
        if (messageType === 'video' && ownedMedia && ownedMedia.resourceType !== 'video') {
            return res.status(400).json({ message: 'Video message must use a video upload' });
        }
        if (replyTo && !mongoose.isValidObjectId(replyTo)) {
            return res.status(400).json({ message: 'Reply message ID is invalid' });
        }
        const conversation = await findAccessibleConversation(conversationId, currentUserId(req));
        if (!conversation) return res.status(404).json({ message: 'Conversation not found' });
        const created = await Message.create({
            conversation: conversation._id,
            sender: currentUserId(req),
            message: trimmedMessage,
            messageType,
            mediaUrl: trimmedMediaUrl,
            mediaPublicId: ownedMedia?.publicId || '',
            replyTo: replyTo || null,
            delivered: true
        });
        conversation.lastMessage = created._id;
        await conversation.save();
        await created.populate('sender', 'name username profilePicture');

        const io = req.app.get('io');
        if (io) {
            io.to(`conversation:${conversation._id}`).emit('message:new', created);
            conversation.participants
                .filter((participant) => String(participant) !== String(currentUserId(req)))
                .forEach((participant) => io.to(`user:${participant}`).emit('message:notification', created));
            io.to(`user:${currentUserId(req)}`).emit('message:delivered', { messageId: created._id });
        }
        res.status(201).json(created);
    } catch (error) {
        res.status(500).json({ message: 'Failed to send message' });
    }
});

router.patch('/messages/:messageId', async (req, res) => {
    try {
        const existing = await Message.findOne({
            _id: req.params.messageId,
            sender: currentUserId(req),
            deletedAt: null
        }).select('conversation');
        if (!existing) return res.status(404).json({ message: 'Message not found' });
        const conversation = await findAccessibleConversation(existing.conversation, currentUserId(req));
        if (!conversation) return res.status(404).json({ message: 'Conversation not found' });
        const message = await Message.findOneAndUpdate(
            { _id: req.params.messageId, sender: currentUserId(req), deletedAt: null },
            { message: String(req.body.message || '').trim(), editedAt: new Date() },
            { new: true }
        );
        if (!message) return res.status(404).json({ message: 'Message not found' });
        res.json(message);
    } catch (error) {
        res.status(500).json({ message: 'Failed to edit message' });
    }
});

router.delete('/messages/:messageId', async (req, res) => {
    try {
        const existing = await Message.findOne({
            _id: req.params.messageId,
            sender: currentUserId(req),
            deletedAt: null
        }).select('conversation mediaUrl');
        if (!existing) return res.status(404).json({ message: 'Message not found' });
        const conversation = await findAccessibleConversation(existing.conversation, currentUserId(req));
        if (!conversation) return res.status(404).json({ message: 'Conversation not found' });
        const message = await Message.findOneAndUpdate(
            { _id: req.params.messageId, sender: currentUserId(req), deletedAt: null },
            { message: '', mediaUrl: '', mediaPublicId: '', deletedAt: new Date() },
            { new: true }
        );
        if (!message) return res.status(404).json({ message: 'Message not found' });
        const asset = getOwnedMediaAsset(existing.mediaUrl || '', currentUserId(req));
        let mediaCleanupWarning = false;
        if (asset) {
            try {
                await deleteMedia(asset.publicId, asset.resourceType);
            } catch (error) {
                mediaCleanupWarning = true;
                console.error('❌ Message media cleanup failed:', error.message);
            }
        }
        res.json({ message: 'Message deleted', mediaCleanupWarning });
    } catch (error) {
        res.status(500).json({ message: 'Failed to delete message' });
    }
});

module.exports = router;
