const express = require('express');
const mongoose = require('mongoose');
const Reel = require('../models/Reel');
const Like = require('../models/Like');
const authMiddleware = require('../middleware/authMiddleware');
const { canViewUserContent, visibleUserIds } = require('../utils/profileAccess');
const { deleteMedia, getOwnedMediaAsset, isSafeMediaUrl } = require('../utils/mediaStorage');
const { collectHashtags } = require('../utils/contentTags');
const { findMentionedUsers, notifyMentions } = require('../utils/notifications');
const resolveLocationId = require('../utils/resolveLocation');

const router = express.Router();
router.use(authMiddleware);

router.get('/', async (req, res) => {
    try {
        const page = Math.max(1, Number(req.query.page) || 1);
        const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 10));
        const reels = await Reel.find({ user: { $in: await visibleUserIds(req.user.userId) } }).populate('user', 'name username profilePicture').populate('location', 'name city state country address').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit);
        res.json({ page, limit, reels, hasMore: reels.length === limit });
    } catch (error) { res.status(500).json({ message: 'Failed to load reels' }); }
});

router.get('/:id', async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Reel not found' });
        const reel = await Reel.findById(req.params.id)
            .populate('user', 'name username profilePicture')
            .populate('location', 'name city state country address');
        if (!reel || !(await canViewUserContent(reel.user?._id || reel.user, req.user.userId))) {
            return res.status(404).json({ message: 'Reel not found' });
        }
        return res.json(reel);
    } catch (error) {
        return res.status(500).json({ message: 'Failed to load reel' });
    }
});

router.post('/', async (req, res) => {
    try {
        const { video, caption = '', hashtags = [], location = '', locationId = null, allowRemix = true } = req.body;
        if (!isSafeMediaUrl(video)) return res.status(400).json({ message: 'A valid HTTPS video URL is required' });
        const storedMedia = getOwnedMediaAsset(video, req.user.userId);
        if (storedMedia && storedMedia.resourceType !== 'video') {
            return res.status(400).json({ message: 'Reel media must be a video' });
        }
        const mentionedUsers = await findMentionedUsers(req.user.userId, caption);
        const resolvedLocationId = await resolveLocationId(locationId, location);
        const reel = await Reel.create({ user: req.user.userId, video, mediaPublicId: storedMedia?.publicId || '', caption: caption.trim(), hashtags: collectHashtags(caption, hashtags), location: resolvedLocationId, allowRemix });
        try {
            await notifyMentions(req.app.get('io'), {
                actorId: req.user.userId,
                text: caption,
                context: 'your reel',
                recipients: mentionedUsers
            });
        } catch (notificationError) {
            console.error('❌ Reel mention notification failed:', notificationError.message);
        }
        res.status(201).json(reel);
    } catch (error) {
        const statusCode = Number(error.statusCode) || 500;
        res.status(statusCode).json({ message: statusCode >= 500 ? 'Failed to create reel' : error.message });
    }
});

router.delete('/:id', async (req, res) => {
    try {
        const deleted = await Reel.findOneAndDelete({ _id: req.params.id, user: req.user.userId });
        if (!deleted) return res.status(404).json({ message: 'Reel not found or not owned by you' });
        let mediaCleanupWarning = false;
        try {
            const storedMedia = deleted.mediaPublicId
                ? { publicId: deleted.mediaPublicId, resourceType: 'video' }
                : getOwnedMediaAsset(deleted.video, req.user.userId);
            await deleteMedia(storedMedia?.publicId, storedMedia?.resourceType);
        } catch (error) {
            mediaCleanupWarning = true;
            console.error('❌ Deleted reel media cleanup failed:', error.message);
        }
        res.json({ message: 'Reel deleted', mediaCleanupWarning });
    } catch (error) {
        res.status(500).json({ message: 'Failed to delete reel' });
    }
});

router.post('/:id/view', async (req, res) => {
    const reel = await Reel.findById(req.params.id).select('user views');
    if (!reel) return res.status(404).json({ message: 'Reel not found' });
    if (!(await canViewUserContent(reel.user, req.user.userId))) return res.status(404).json({ message: 'Reel not found' });
    reel.views += 1;
    await reel.save();
    res.json({ views: reel.views });
});

router.post('/:id/like', async (req, res) => {
    const reel = await Reel.findById(req.params.id);
    if (!reel) return res.status(404).json({ message: 'Reel not found' });
    if (!(await canViewUserContent(reel.user, req.user.userId))) return res.status(404).json({ message: 'Reel not found' });
    const index = reel.likes.findIndex((id) => String(id) === String(req.user.userId));
    if (index >= 0) reel.likes.splice(index, 1); else reel.likes.push(req.user.userId);
    await reel.save();
    await Like.findOneAndDelete({ user: req.user.userId, reel: reel._id });
    if (index < 0) await Like.create({ user: req.user.userId, reel: reel._id });
    res.json({ liked: index < 0, likes: reel.likes.length });
});

module.exports = router;
