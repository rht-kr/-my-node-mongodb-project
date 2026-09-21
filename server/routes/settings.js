const express = require('express');
const User = require('../models/User');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();
router.use(authMiddleware);

router.get('/dashboard', async (req, res) => {
    try {
        const user = await User.findById(req.user.userId).select('followers following');
        const Post = require('../models/Post');
        const posts = await Post.find({ user: req.user.userId }).select('likes comments mediaType createdAt');
        const totals = posts.reduce((summary, post) => ({ likes: summary.likes + post.likes.length, comments: summary.comments + post.comments.length, views: summary.views + (post.mediaType === 'reel' ? 1 : 0) }), { likes: 0, comments: 0, views: 0 });
        res.json({ followers: user?.followers.length || 0, following: user?.following.length || 0, posts: posts.length, ...totals, reach: totals.likes + totals.comments, engagement: posts.length ? Math.round((totals.likes + totals.comments) / posts.length) : 0, series: posts.slice(-12).map((post) => ({ date: post.createdAt, likes: post.likes.length, comments: post.comments.length })) });
    } catch (error) { res.status(500).json({ message: 'Failed to load dashboard' }); }
});

router.get('/activity', async (req, res) => {
    res.json({ sections: ['Saved', 'Archive', 'Your activity', 'Notifications', 'Time management', 'Data usage', 'Content preferences', 'Account privacy', 'Close Friends', 'Blocked accounts', 'Muted accounts', 'Hidden words', 'Tags and mentions', 'Comments', 'Sharing', 'Recently deleted', 'Download your information', 'Media quality', 'Help Center', 'Report a problem', 'Account Status', 'Privacy Center', 'About YUWA'] });
});

router.get('/account-center', async (req, res) => {
    const user = await User.findById(req.user.userId).select('-password -passwordResetToken -passwordResetExpires');
    res.json({ user, sections: ['Personal details', 'Password and security', 'Connected experiences', 'Your information and permissions', 'Payments', 'Subscriptions', 'Manage accounts'] });
});

router.patch('/privacy', async (req, res) => {
    const user = await User.findByIdAndUpdate(req.user.userId, { isPrivate: Boolean(req.body.isPrivate) }, { new: true }).select('-password');
    res.json({ user });
});

module.exports = router;
