const express = require('express');
const mongoose = require('mongoose');
const Story = require('../models/Story');
const StoryArchive = require('../models/StoryArchive');
const StoryHighlight = require('../models/StoryHighlight');
const CloseFriend = require('../models/CloseFriend');
const User = require('../models/User');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const authMiddleware = require('../middleware/authMiddleware');
const { canViewUserContent, visibleUserIds } = require('../utils/profileAccess');
const { deleteMedia, getOwnedMediaAsset, isSafeMediaUrl } = require('../utils/mediaStorage');
const { getBlockedUserIds } = require('../utils/conversationAccess');
const archiveStory = require('../services/archiveStory');
const { createNotification, findMentionedUsers, notifyMentions } = require('../utils/notifications');
const resolveLocationId = require('../utils/resolveLocation');

const ALLOWED_STORY_EMOJIS = ['❤️', '🔥', '👏', '😂', '😮', '😢', '🎉'];

const router = express.Router();
router.use(authMiddleware);

router.get('/', async (req, res) => {
    try {
        const [visibleIds, closeFriendOwners] = await Promise.all([
            visibleUserIds(req.user.userId),
            CloseFriend.find({ friend: req.user.userId }).distinct('user')
        ]);
        const stories = await Story.find({
            expiresAt: { $gt: new Date() },
            user: { $in: visibleIds },
            $or: [
                { closeFriends: false },
                { user: { $in: [req.user.userId, ...closeFriendOwners] } }
            ]
        })
            .populate('user', 'name username profilePicture')
            .populate('location', 'name city state country address')
            .sort({ createdAt: -1 }).limit(100);
        res.json(stories);
    } catch (error) { res.status(500).json({ message: 'Failed to load stories' }); }
});

router.get('/highlights', async (req, res) => {
    try {
        const highlights = await StoryHighlight.find({ owner: req.user.userId })
            .populate('stories')
            .sort({ updatedAt: -1 });
        return res.json({ highlights });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to load story highlights' });
    }
});

router.get('/highlights/archive', async (req, res) => {
    try {
        const now = new Date();
        const expiredStories = await Story.find({
            user: req.user.userId,
            expiresAt: { $lte: now },
            archivedAt: null
        }).select('_id user mediaUrl mediaPublicId mediaType text closeFriends createdAt').limit(100);
        for (const story of expiredStories) {
            await archiveStory(story);
            await Story.updateOne({ _id: story._id, archivedAt: null }, { $set: { archivedAt: now } });
        }

        const [archived, active] = await Promise.all([
            StoryArchive.find({ owner: req.user.userId }).sort({ createdAt: -1 }).limit(200),
            Story.find({ user: req.user.userId, expiresAt: { $gt: now } })
                .select('_id mediaUrl mediaType text createdAt expiresAt')
                .sort({ createdAt: -1 })
                .limit(100)
        ]);
        const storiesBySourceId = new Map(archived.map((story) => [String(story.sourceStoryId), {
            id: String(story.sourceStoryId),
            mediaUrl: story.mediaUrl,
            mediaType: story.mediaType,
            text: story.text,
            closeFriends: story.closeFriends,
            createdAt: story.createdAt,
            archived: true
        }]));
        active.forEach((story) => storiesBySourceId.set(String(story._id), {
            id: String(story._id),
            mediaUrl: story.mediaUrl,
            mediaType: story.mediaType,
            text: story.text,
            closeFriends: story.closeFriends,
            createdAt: story.createdAt,
            expiresAt: story.expiresAt,
            archived: false
        }));
        return res.json({
            stories: [...storiesBySourceId.values()].sort((first, second) => new Date(second.createdAt) - new Date(first.createdAt))
        });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to load story archive' });
    }
});

router.get('/highlights/user/:username', async (req, res) => {
    try {
        const owner = await User.findOne({ username: String(req.params.username || '').toLowerCase() }).select('_id');
        if (!owner || !(await canViewUserContent(owner._id, req.user.userId))) {
            return res.status(404).json({ message: 'Story highlights not found' });
        }
        const viewerIsCloseFriend = await CloseFriend.exists({ user: owner._id, friend: req.user.userId });
        const highlights = await StoryHighlight.find({ owner: owner._id })
            .populate('stories')
            .sort({ updatedAt: -1 });
        const visibleHighlights = highlights.map((highlight) => {
            const result = highlight.toObject();
            result.stories = result.stories.filter((story) => !story.closeFriends || viewerIsCloseFriend);
            return result;
        }).filter((highlight) => highlight.stories.length);
        return res.json({ highlights: visibleHighlights });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to load story highlights' });
    }
});

router.post('/highlights', async (req, res) => {
    try {
        const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
        const storyIds = Array.isArray(req.body?.storyIds) ? [...new Set(req.body.storyIds.map(String))] : [];
        const highlightId = req.body?.highlightId;
        if ((!highlightId && !title) || title.length > 30 || !storyIds.length || storyIds.length > 100) {
            return res.status(400).json({ message: 'Choose a name up to 30 characters and between 1 and 100 stories' });
        }
        if (storyIds.some((id) => !mongoose.isValidObjectId(id))) {
            return res.status(400).json({ message: 'A selected story is invalid' });
        }

        let highlight;
        let created = false;
        if (highlightId) {
            if (!mongoose.isValidObjectId(highlightId)) return res.status(400).json({ message: 'Highlight is invalid' });
            highlight = await StoryHighlight.findOne({ _id: highlightId, owner: req.user.userId });
            if (!highlight) return res.status(404).json({ message: 'Highlight not found' });
            if (title) highlight.title = title;
        } else {
            highlight = await StoryHighlight.findOne({ owner: req.user.userId, title });
            if (!highlight) {
                highlight = new StoryHighlight({ owner: req.user.userId, title, stories: [] });
                created = true;
            }
        }

        for (const storyId of storyIds) {
            let archived = await StoryArchive.findOne({ owner: req.user.userId, sourceStoryId: storyId });
            if (!archived) {
                const story = await Story.findOne({ _id: storyId, user: req.user.userId });
                if (!story) return res.status(404).json({ message: 'A selected story was not found' });
                archived = await archiveStory(story);
            }
            highlight.stories.addToSet(archived._id);
        }
        await highlight.save();
        await highlight.populate('stories');
        return res.status(created ? 201 : 200).json({ highlight });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to save story highlight' });
    }
});

router.delete('/highlights/:id/stories/:storyId', async (req, res) => {
    try {
        const highlight = await StoryHighlight.findOne({ _id: req.params.id, owner: req.user.userId });
        if (!highlight) return res.status(404).json({ message: 'Highlight not found' });
        const archived = await StoryArchive.findOne({ owner: req.user.userId, sourceStoryId: req.params.storyId });
        if (!archived) return res.status(404).json({ message: 'Story not found in your archive' });
        highlight.stories.pull(archived._id);
        await highlight.save();
        return res.json({ highlight });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to remove story from highlight' });
    }
});

router.delete('/highlights/:id', async (req, res) => {
    try {
        const deleted = await StoryHighlight.findOneAndDelete({ _id: req.params.id, owner: req.user.userId });
        if (!deleted) return res.status(404).json({ message: 'Highlight not found' });
        return res.json({ message: 'Highlight deleted' });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to delete story highlight' });
    }
});

router.post('/', async (req, res) => {
    try {
        const { mediaUrl, mediaType = 'photo', text = '', location = '', locationId = null, closeFriends = false } = req.body;
        if (!mediaUrl && !text) return res.status(400).json({ message: 'Story media or text is required' });
        if (typeof closeFriends !== 'boolean') return res.status(400).json({ message: 'closeFriends must be a boolean' });
        if (mediaUrl && !isSafeMediaUrl(mediaUrl)) return res.status(400).json({ message: 'Story media must use a valid HTTPS URL' });
        if (!['photo', 'video', 'text'].includes(mediaType) || (mediaUrl && mediaType === 'text')) {
            return res.status(400).json({ message: 'Story media type is invalid' });
        }
        const storedMedia = mediaUrl ? getOwnedMediaAsset(mediaUrl, req.user.userId) : null;
        const expectedResourceType = mediaType === 'video' ? 'video' : 'image';
        if (storedMedia && storedMedia.resourceType !== expectedResourceType) {
            return res.status(400).json({ message: 'The media type does not match the uploaded file' });
        }
        const resolvedLocationId = await resolveLocationId(locationId, location);
        const mentionedUsers = await findMentionedUsers(req.user.userId, text);
        const story = await Story.create({ user: req.user.userId, mediaUrl: mediaUrl || 'text', mediaPublicId: storedMedia?.publicId || '', mediaType: mediaUrl ? mediaType : 'text', text: text.trim(), location: resolvedLocationId, closeFriends, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) });
        await story.populate('location', 'name city state country address');
        try {
            await notifyMentions(req.app.get('io'), {
                actorId: req.user.userId,
                text,
                context: 'your story',
                recipients: mentionedUsers
            });
        } catch (notificationError) {
            console.error('❌ Story mention notification failed:', notificationError.message);
        }
        res.status(201).json(story);
    } catch (error) {
        const statusCode = Number(error.statusCode) || 500;
        res.status(statusCode).json({ message: statusCode >= 500 ? 'Failed to create story' : error.message });
    }
});

router.post('/:id/view', async (req, res) => {
    try {
        const story = await Story.findOne({ _id: req.params.id, expiresAt: { $gt: new Date() } });
        if (!story) return res.status(404).json({ message: 'Story not found or expired' });
        if (!(await canViewUserContent(story.user, req.user.userId))) return res.status(404).json({ message: 'Story not found or expired' });
        if (story.closeFriends && String(story.user) !== String(req.user.userId)
            && !(await CloseFriend.exists({ user: story.user, friend: req.user.userId }))) {
            return res.status(404).json({ message: 'Story not found or expired' });
        }
        story.viewers.addToSet(req.user.userId);
        await story.save();
        res.json({ viewers: story.viewers.length });
    } catch (error) { res.status(500).json({ message: 'Failed to record story view' }); }
});

router.post('/:id/react', async (req, res) => {
    try {
        const emoji = String(req.body?.emoji || '').trim();
        if (!ALLOWED_STORY_EMOJIS.includes(emoji)) {
            return res.status(400).json({ message: 'Unsupported story reaction emoji' });
        }
        const story = await Story.findOne({ _id: req.params.id, expiresAt: { $gt: new Date() } });
        if (!story || !(await canViewUserContent(story.user, req.user.userId))) {
            return res.status(404).json({ message: 'Story not found or expired' });
        }
        if (story.closeFriends && String(story.user) !== String(req.user.userId)
            && !(await CloseFriend.exists({ user: story.user, friend: req.user.userId }))) {
            return res.status(404).json({ message: 'Story not found or expired' });
        }
        const existingIndex = story.reactions.findIndex((r) => String(r.user) === String(req.user.userId));
        let activeEmoji = emoji;
        if (existingIndex >= 0 && story.reactions[existingIndex].emoji === emoji) {
            story.reactions.splice(existingIndex, 1);
            activeEmoji = '';
        } else if (existingIndex >= 0) {
            story.reactions[existingIndex].emoji = emoji;
            story.reactions[existingIndex].createdAt = new Date();
        } else {
            story.reactions.push({ user: req.user.userId, emoji });
        }
        await story.save();

        if (activeEmoji && String(story.user) !== String(req.user.userId)) {
            try {
                await createNotification(req.app.get('io'), {
                    recipient: story.user,
                    actor: req.user.userId,
                    type: 'story',
                    text: `reacted ${activeEmoji} to your story`
                });
            } catch (notificationError) {
                console.error('❌ Story reaction notification failed:', notificationError.message);
            }
        }
        return res.json({ emoji: activeEmoji, reactionsCount: story.reactions.length, reactions: story.reactions });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to react to story' });
    }
});

router.post('/:id/reply', async (req, res) => {
    try {
        const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
        if (!text || text.length > 300) {
            return res.status(400).json({ message: 'Reply text is required (1–300 characters)' });
        }
        const story = await Story.findOne({ _id: req.params.id, expiresAt: { $gt: new Date() } });
        if (!story || !(await canViewUserContent(story.user, req.user.userId))) {
            return res.status(404).json({ message: 'Story not found or expired' });
        }
        if (story.closeFriends && String(story.user) !== String(req.user.userId)
            && !(await CloseFriend.exists({ user: story.user, friend: req.user.userId }))) {
            return res.status(404).json({ message: 'Story not found or expired' });
        }

        story.replies.push({ user: req.user.userId, text });
        await story.save();

        const isSelf = String(story.user) === String(req.user.userId);
        if (!isSelf) {
            const blockedUserIds = await getBlockedUserIds(req.user.userId);
            if (!blockedUserIds.has(String(story.user))) {
                let conversation = await Conversation.findOne({
                    type: 'direct',
                    participants: { $all: [req.user.userId, story.user], $size: 2 }
                });
                if (!conversation) {
                    conversation = await Conversation.create({ type: 'direct', participants: [req.user.userId, story.user] });
                }
                const dm = await Message.create({
                    conversation: conversation._id,
                    sender: req.user.userId,
                    message: `Replied to your story: ${text}`,
                    messageType: 'text',
                    delivered: true
                });
                conversation.lastMessage = dm._id;
                await conversation.save();
                await dm.populate('sender', 'name username profilePicture');
                const io = req.app.get('io');
                if (io) {
                    io.to(`conversation:${conversation._id}`).emit('message:new', dm);
                    io.to(`user:${story.user}`).emit('message:notification', dm);
                }
            }
            try {
                await createNotification(req.app.get('io'), {
                    recipient: story.user,
                    actor: req.user.userId,
                    type: 'story',
                    text: `replied to your story: "${text.slice(0, 120)}"`
                });
            } catch (notificationError) {
                console.error('❌ Story reply notification failed:', notificationError.message);
            }
        }
        return res.status(201).json({ reply: story.replies[story.replies.length - 1], repliesCount: story.replies.length });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to reply to story' });
    }
});

router.delete('/:id', async (req, res) => {
    try {
        const deleted = await Story.findOneAndDelete({ _id: req.params.id, user: req.user.userId });
        if (!deleted) return res.status(404).json({ message: 'Story not found' });
        let mediaCleanupWarning = false;
        try {
            const archived = await StoryArchive.findOne({ owner: req.user.userId, sourceStoryId: deleted._id });
            const isHighlighted = archived
                ? await StoryHighlight.exists({ owner: req.user.userId, stories: archived._id })
                : false;
            if (!isHighlighted) {
                const storedMedia = deleted.mediaPublicId
                    ? { publicId: deleted.mediaPublicId, resourceType: deleted.mediaType === 'video' ? 'video' : 'image' }
                    : getOwnedMediaAsset(deleted.mediaUrl, req.user.userId);
                await deleteMedia(storedMedia?.publicId, storedMedia?.resourceType);
                if (archived) await StoryArchive.deleteOne({ _id: archived._id });
            }
        } catch (error) {
            mediaCleanupWarning = true;
            console.error('❌ Deleted story media cleanup failed:', error.message);
        }
        res.json({ message: 'Story deleted', mediaCleanupWarning });
    } catch (error) {
        res.status(500).json({ message: 'Failed to delete story' });
    }
});

module.exports = router;
