const express = require('express');
const SavedPost = require('../models/SavedPost');
const Post = require('../models/Post');
const authMiddleware = require('../middleware/authMiddleware');
const { canViewUserContent, visibleUserIds } = require('../utils/profileAccess');

const router = express.Router();
router.use(authMiddleware);

router.get('/', async (req, res) => {
    try {
        const savedPosts = await SavedPost.find({ user: req.user.userId }).select('post');
        const allowedUsers = await visibleUserIds(req.user.userId);
        const accessiblePosts = await Post.find({
            _id: { $in: savedPosts.map((item) => item.post) },
            user: { $in: allowedUsers }
        }).select('_id');
        const saved = await SavedPost.find({
            user: req.user.userId,
            post: { $in: accessiblePosts.map((post) => post._id) }
        }).populate({ path: 'post', populate: { path: 'user', select: 'name username profilePicture' } }).sort({ createdAt: -1 });
        res.json(saved);
    } catch (error) { res.status(500).json({ message: 'Failed to load saved posts' }); }
});

router.post('/:postId', async (req, res) => {
    try {
        const post = await Post.findById(req.params.postId).select('user');
        if (!post || !(await canViewUserContent(post.user, req.user.userId))) return res.status(404).json({ message: 'Post not found' });
        const existing = await SavedPost.findOne({ user: req.user.userId, post: req.params.postId });
        if (existing) { await existing.deleteOne(); return res.json({ saved: false }); }
        const collection = String(req.body?.collection || 'All posts').trim().slice(0, 40) || 'All posts';
        await SavedPost.create({ user: req.user.userId, post: req.params.postId, collection });
        res.json({ saved: true, collection });
    } catch (error) { res.status(500).json({ message: 'Failed to update saved post' }); }
});

router.patch('/:postId/collection', async (req, res) => {
    try {
        const collection = String(req.body?.collection || '').trim().slice(0, 40);
        if (!collection) return res.status(400).json({ message: 'Collection name is required' });
        const updated = await SavedPost.findOneAndUpdate(
            { user: req.user.userId, post: req.params.postId },
            { collection },
            { new: true }
        );
        if (!updated) return res.status(404).json({ message: 'Saved post not found' });
        return res.json({ postId: String(req.params.postId), collection: updated.collection });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to move saved post to collection' });
    }
});

module.exports = router;
