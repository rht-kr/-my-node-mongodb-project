const express = require('express');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();
router.use(authMiddleware);
const currentUserId = (req) => req.user.userId;

router.get('/conversations', async (req, res) => {
    try {
        const conversations = await Conversation.find({ participants: currentUserId(req) })
            .populate('participants', 'name username profilePicture status lastSeen')
            .populate('lastMessage')
            .populate('group')
            .sort({ updatedAt: -1 });
        res.json(conversations);
    } catch (error) {
        res.status(500).json({ message: 'Failed to load conversations' });
    }
});

router.post('/conversations/direct', async (req, res) => {
    try {
        const { participantId } = req.body;
        if (!participantId || participantId === currentUserId(req)) {
            return res.status(400).json({ message: 'A different participant is required' });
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
        const conversation = await Conversation.findOne({ _id: req.params.conversationId, participants: currentUserId(req) });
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
        const { conversationId, message, messageType = 'text', mediaUrl = '', replyTo = null } = req.body;
        if (!conversationId || (!message?.trim() && !mediaUrl)) {
            return res.status(400).json({ message: 'Conversation and message content are required' });
        }
        const conversation = await Conversation.findOne({ _id: conversationId, participants: currentUserId(req) });
        if (!conversation) return res.status(404).json({ message: 'Conversation not found' });
        const created = await Message.create({
            conversation: conversationId,
            sender: currentUserId(req),
            message: message?.trim() || '',
            messageType,
            mediaUrl,
            replyTo
        });
        conversation.lastMessage = created._id;
        await conversation.save();
        await created.populate('sender', 'name username profilePicture');
        res.status(201).json(created);
    } catch (error) {
        res.status(500).json({ message: 'Failed to send message' });
    }
});

router.patch('/messages/:messageId', async (req, res) => {
    try {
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
        const message = await Message.findOneAndUpdate(
            { _id: req.params.messageId, sender: currentUserId(req), deletedAt: null },
            { message: '', deletedAt: new Date() },
            { new: true }
        );
        if (!message) return res.status(404).json({ message: 'Message not found' });
        res.json({ message: 'Message deleted' });
    } catch (error) {
        res.status(500).json({ message: 'Failed to delete message' });
    }
});

module.exports = router;
