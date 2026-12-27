const express = require('express');
const mongoose = require('mongoose');
const authMiddleware = require('../middleware/authMiddleware');
const User = require('../models/User');
const Post = require('../models/Post');
const Reel = require('../models/Reel');
const Report = require('../models/Report');
const { deleteMedia, getOwnedMediaAsset } = require('../utils/mediaStorage');

const router = express.Router();
router.use(authMiddleware);

async function requireAdmin(req, res, next) {
    try {
        const user = await User.findById(req.user.userId).select('role').lean();
        if (!user || user.role !== 'admin') {
            return res.status(403).json({ message: 'Admin access required' });
        }
        return next();
    } catch (error) {
        return res.status(500).json({ message: 'Authorization check failed' });
    }
}

router.use(requireAdmin);

const ALLOWED_REPORT_STATUSES = ['open', 'reviewed', 'resolved', 'dismissed', 'closed'];

router.get('/stats', async (req, res) => {
    try {
        const [users, posts, reels, openReports, totalReports, verifiedUsers] = await Promise.all([
            User.countDocuments(),
            Post.countDocuments(),
            Reel.countDocuments(),
            Report.countDocuments({ status: 'open' }),
            Report.countDocuments(),
            User.countDocuments({ isVerified: true })
        ]);
        return res.json({ users, posts, reels, openReports, totalReports, verifiedUsers });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to load admin stats' });
    }
});

router.get('/reports', async (req, res) => {
    try {
        const status = String(req.query.status || '').trim();
        const filter = {};
        if (status && status !== 'all') {
            if (!ALLOWED_REPORT_STATUSES.includes(status)) {
                return res.status(400).json({ message: 'Invalid report status filter' });
            }
            filter.status = status;
        }
        const reports = await Report.find(filter)
            .populate('reporter', 'name username profilePicture')
            .populate('reportedUser', 'name username profilePicture isVerified')
            .populate('post', 'caption image media user createdAt')
            .sort({ createdAt: -1 })
            .limit(100);
        return res.json({ reports });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to load reports' });
    }
});

router.patch('/reports/:id', async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({ message: 'Invalid report ID' });
        }
        const status = String(req.body?.status || '').trim();
        if (!ALLOWED_REPORT_STATUSES.includes(status)) {
            return res.status(400).json({ message: 'Invalid report status' });
        }
        const report = await Report.findByIdAndUpdate(
            req.params.id,
            { status },
            { new: true }
        )
            .populate('reporter', 'name username profilePicture')
            .populate('reportedUser', 'name username profilePicture isVerified')
            .populate('post', 'caption image media user createdAt');
        if (!report) return res.status(404).json({ message: 'Report not found' });
        return res.json({ report });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to update report' });
    }
});

router.delete('/posts/:id', async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({ message: 'Invalid post ID' });
        }
        const post = await Post.findById(req.params.id);
        if (!post) return res.status(404).json({ message: 'Post not found' });
        const ownerId = String(post.user);
        const mediaUrls = [
            post.image,
            ...(Array.isArray(post.media) ? post.media.map((item) => item.url) : [])
        ].filter(Boolean);
        await post.deleteOne();
        await Report.updateMany({ post: req.params.id, status: 'open' }, { status: 'resolved' });
        const uniqueUrls = [...new Set(mediaUrls)];
        await Promise.allSettled(uniqueUrls.map((url) => {
            const asset = getOwnedMediaAsset(url, ownerId);
            return asset ? deleteMedia(asset.publicId, asset.resourceType) : Promise.resolve();
        }));
        return res.json({ message: 'Post removed by moderation', postId: String(req.params.id) });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to remove post' });
    }
});

router.patch('/users/:id/verify', async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({ message: 'Invalid user ID' });
        }
        const user = await User.findById(req.params.id).select('name username isVerified');
        if (!user) return res.status(404).json({ message: 'User not found' });
        user.isVerified = typeof req.body?.isVerified === 'boolean' ? req.body.isVerified : !user.isVerified;
        await user.save();
        return res.json({ user: { id: user._id, name: user.name, username: user.username, isVerified: user.isVerified } });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to update verification badge' });
    }
});

module.exports = router;
module.exports.requireAdmin = requireAdmin;
module.exports.ALLOWED_REPORT_STATUSES = ALLOWED_REPORT_STATUSES;
