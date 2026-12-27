const express = require('express');
const mongoose = require('mongoose');
const Conversation = require('../models/Conversation');
const Group = require('../models/Group');
const Message = require('../models/Message');
const User = require('../models/User');
const authMiddleware = require('../middleware/authMiddleware');
const { deleteMedia, getOwnedMediaAsset } = require('../utils/mediaStorage');
const {
    findAccessibleConversation,
    getBlockedUserIds,
    isBlockedDirectConversation
} = require('../utils/conversationAccess');

const MESSAGE_REACTION_EMOJIS = ['❤️', '👍', '😂', '😮', '😢', '🔥', '👏'];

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

router.post('/conversations/group', async (req, res) => {
    try {
        const userId = currentUserId(req);
        const groupName = String(req.body?.groupName || '').trim();
        const description = String(req.body?.description || '').trim().slice(0, 300);
        const rawIds = Array.isArray(req.body?.participantIds) ? req.body.participantIds : [];
        if (groupName.length < 2 || groupName.length > 80) {
            return res.status(400).json({ message: 'Group name must be between 2 and 80 characters' });
        }
        const blockedUserIds = await getBlockedUserIds(userId);
        const uniqueIds = [...new Set(rawIds.map((id) => String(id).trim()))]
            .filter((id) => mongoose.isValidObjectId(id) && id !== String(userId) && !blockedUserIds.has(id));
        if (!uniqueIds.length) {
            return res.status(400).json({ message: 'Add at least one member to create a group' });
        }
        const validUsers = await User.find({ _id: { $in: uniqueIds } }).select('_id').limit(50);
        const memberIds = validUsers.map((user) => user._id);
        if (!memberIds.length) {
            return res.status(400).json({ message: 'No valid members were found' });
        }
        const participants = [userId, ...memberIds];
        const group = await Group.create({
            groupName,
            description,
            members: participants,
            admins: [userId]
        });
        const conversation = await Conversation.create({
            type: 'group',
            participants,
            group: group._id
        });
        await conversation.populate([
            { path: 'participants', select: 'name username profilePicture status lastSeen' },
            { path: 'group' }
        ]);
        const io = req.app.get('io');
        if (io) {
            participants.forEach((participantId) => {
                io.to(`user:${participantId}`).emit('conversation:new', conversation);
            });
        }
        return res.status(201).json(conversation);
    } catch (error) {
        return res.status(500).json({ message: 'Failed to create group conversation' });
    }
});

router.post('/conversations/:conversationId/members', async (req, res) => {
    try {
        const userId = currentUserId(req);
        const { memberId } = req.body || {};
        if (!mongoose.isValidObjectId(req.params.conversationId) || !mongoose.isValidObjectId(memberId)) {
            return res.status(400).json({ message: 'Valid conversation and member IDs are required' });
        }
        const conversation = await Conversation.findOne({
            _id: req.params.conversationId,
            type: 'group',
            participants: userId
        }).populate('group');
        if (!conversation || !conversation.group) {
            return res.status(404).json({ message: 'Group conversation not found' });
        }
        const isAdmin = (conversation.group.admins || []).some((id) => String(id) === String(userId));
        if (!isAdmin) {
            return res.status(403).json({ message: 'Only group admins can add members' });
        }
        const blockedUserIds = await getBlockedUserIds(userId);
        if (blockedUserIds.has(String(memberId))) {
            return res.status(403).json({ message: 'This user cannot be added to the group' });
        }
        const exists = await User.exists({ _id: memberId });
        if (!exists) return res.status(404).json({ message: 'User not found' });
        if (!conversation.participants.some((id) => String(id) === String(memberId))) {
            conversation.participants.push(memberId);
            await conversation.save();
        }
        await Group.findByIdAndUpdate(conversation.group._id, {
            $addToSet: { members: memberId }
        });
        await conversation.populate([
            { path: 'participants', select: 'name username profilePicture status lastSeen' },
            { path: 'group' }
        ]);
        const io = req.app.get('io');
        if (io) {
            conversation.participants.forEach((participant) => {
                const pid = String(participant._id || participant);
                io.to(`user:${pid}`).emit(pid === String(memberId) ? 'conversation:new' : 'conversation:updated', conversation);
            });
        }
        return res.json(conversation);
    } catch (error) {
        return res.status(500).json({ message: 'Failed to add member' });
    }
});

router.delete('/conversations/:conversationId/members/:memberId', async (req, res) => {
    try {
        const userId = currentUserId(req);
        const targetId = String(req.params.memberId);
        if (!mongoose.isValidObjectId(req.params.conversationId) || !mongoose.isValidObjectId(targetId)) {
            return res.status(400).json({ message: 'Invalid conversation or member ID' });
        }
        const conversation = await Conversation.findOne({
            _id: req.params.conversationId,
            type: 'group',
            participants: userId
        }).populate('group');
        if (!conversation || !conversation.group) {
            return res.status(404).json({ message: 'Group conversation not found' });
        }
        const isAdmin = (conversation.group.admins || []).some((id) => String(id) === String(userId));
        if (!isAdmin && targetId !== String(userId)) {
            return res.status(403).json({ message: 'Only group admins can remove other members' });
        }
        conversation.participants = conversation.participants.filter((id) => String(id) !== targetId);
        await conversation.save();
        const group = await Group.findById(conversation.group._id);
        if (group) {
            group.members = group.members.filter((id) => String(id) !== targetId);
            group.admins = group.admins.filter((id) => String(id) !== targetId);
            if (!group.admins.length && group.members.length) {
                group.admins = [group.members[0]];
            }
            await group.save();
        }
        await conversation.populate([
            { path: 'participants', select: 'name username profilePicture status lastSeen' },
            { path: 'group' }
        ]);
        const io = req.app.get('io');
        if (io) {
            io.to(`user:${targetId}`).emit('conversation:unavailable', { conversationId: conversation._id });
            conversation.participants.forEach((participant) => {
                io.to(`user:${participant._id || participant}`).emit('conversation:updated', conversation);
            });
        }
        return res.json(conversation);
    } catch (error) {
        return res.status(500).json({ message: 'Failed to remove member' });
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
        if ((messageType === 'video' || messageType === 'voice') && ownedMedia && ownedMedia.resourceType !== 'video') {
            return res.status(400).json({ message: `${messageType === 'voice' ? 'Voice' : 'Video'} message must use a valid ${messageType === 'voice' ? 'audio' : 'video'} upload` });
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

router.patch('/conversations/:conversationId/mute', async (req, res) => {
    try {
        const userId = String(currentUserId(req));
        const conversation = await findAccessibleConversation(req.params.conversationId, userId);
        if (!conversation) return res.status(404).json({ message: 'Conversation not found' });
        const doc = await Conversation.findById(conversation._id).select('mutedBy');
        if (!doc) return res.status(404).json({ message: 'Conversation not found' });
        const alreadyMuted = (doc.mutedBy || []).some((id) => String(id) === userId);
        if (alreadyMuted) doc.mutedBy.pull(userId);
        else doc.mutedBy.addToSet(userId);
        await doc.save();
        return res.json({ muted: !alreadyMuted, conversationId: String(doc._id) });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to update mute setting' });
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
        const nextText = String(req.body.message || '').trim();
        if (!nextText) return res.status(400).json({ message: 'Message text cannot be empty' });
        const message = await Message.findOneAndUpdate(
            { _id: req.params.messageId, sender: currentUserId(req), deletedAt: null },
            { message: nextText, editedAt: new Date() },
            { new: true }
        );
        if (!message) return res.status(404).json({ message: 'Message not found' });
        const io = req.app.get('io');
        if (io) {
            io.to(`conversation:${conversation._id}`).emit('message:edited', {
                messageId: message._id,
                conversationId: conversation._id,
                message: message.message,
                editedAt: message.editedAt
            });
        }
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

router.post('/messages/:messageId/react', async (req, res) => {
    try {
        const userId = String(currentUserId(req));
        const emoji = String(req.body?.emoji || '').trim();
        if (!MESSAGE_REACTION_EMOJIS.includes(emoji)) {
            return res.status(400).json({ message: 'Choose a supported reaction emoji' });
        }
        if (!mongoose.isValidObjectId(req.params.messageId)) {
            return res.status(400).json({ message: 'Invalid message ID' });
        }
        const message = await Message.findOne({ _id: req.params.messageId, deletedAt: null });
        if (!message) return res.status(404).json({ message: 'Message not found' });
        const conversation = await findAccessibleConversation(message.conversation, userId);
        if (!conversation) return res.status(404).json({ message: 'Conversation not found' });
        const existingIndex = (message.reactions || []).findIndex((item) => String(item.user) === userId);
        if (existingIndex >= 0 && message.reactions[existingIndex].emoji === emoji) {
            message.reactions.splice(existingIndex, 1);
        } else if (existingIndex >= 0) {
            message.reactions[existingIndex].emoji = emoji;
            message.reactions[existingIndex].createdAt = new Date();
        } else {
            message.reactions.push({ user: userId, emoji });
        }
        await message.save();
        const io = req.app.get('io');
        if (io) {
            io.to(`conversation:${conversation._id}`).emit('message:reaction', {
                messageId: message._id,
                conversationId: conversation._id,
                reactions: message.reactions
            });
        }
        return res.json({ messageId: message._id, reactions: message.reactions });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to update reaction' });
    }
});

module.exports = router;
