const express = require('express');
const SavedPost = require('../models/SavedPost');
const Post = require('../models/Post');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();
router.use(authMiddleware);

router.get('/', async (req, res) => {
    try {
        const saved = await SavedPost.find({ user: req.user.userId }).populate({ path: 'post', populate: { path: 'user', select: 'name username profilePicture' } }).sort({ createdAt: -1 });
        res.json(saved);
    } catch (error) { res.status(500).json({ message: 'Failed to load saved posts' }); }
});

router.post('/:postId', async (req, res) => {
    try {
        if (!(await Post.exists({ _id: req.params.postId }))) return res.status(404).json({ message: 'Post not found' });
        const existing = await SavedPost.findOne({ user: req.user.userId, post: req.params.postId });
        if (existing) { await existing.deleteOne(); return res.json({ saved: false }); }
        await SavedPost.create({ user: req.user.userId, post: req.params.postId, collection: req.body.collection || 'All posts' });
        res.json({ saved: true });
    } catch (error) { res.status(500).json({ message: 'Failed to update saved post' }); }
});

module.exports = router;
