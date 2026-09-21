const express = require('express');
const Reel = require('../models/Reel');
const Like = require('../models/Like');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();
router.use(authMiddleware);

router.get('/', async (req, res) => {
    try {
        const page = Math.max(1, Number(req.query.page) || 1);
        const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 10));
        const reels = await Reel.find().populate('user', 'name username profilePicture').populate('location', 'name city state country address').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit);
        res.json({ page, limit, reels, hasMore: reels.length === limit });
    } catch (error) { res.status(500).json({ message: 'Failed to load reels' }); }
});

router.post('/', async (req, res) => {
    try {
        const { video, caption = '', hashtags = [], locationId = null, allowRemix = true } = req.body;
        if (!video) return res.status(400).json({ message: 'Video is required' });
        const reel = await Reel.create({ user: req.user.userId, video, caption: caption.trim(), hashtags: Array.isArray(hashtags) ? hashtags : [], location: locationId, allowRemix });
        res.status(201).json(reel);
    } catch (error) { res.status(500).json({ message: 'Failed to create reel' }); }
});

router.post('/:id/view', async (req, res) => {
    const reel = await Reel.findByIdAndUpdate(req.params.id, { $inc: { views: 1 } }, { new: true }).select('views');
    if (!reel) return res.status(404).json({ message: 'Reel not found' });
    res.json(reel);
});

router.post('/:id/like', async (req, res) => {
    const reel = await Reel.findById(req.params.id);
    if (!reel) return res.status(404).json({ message: 'Reel not found' });
    const index = reel.likes.findIndex((id) => String(id) === String(req.user.userId));
    if (index >= 0) reel.likes.splice(index, 1); else reel.likes.push(req.user.userId);
    await reel.save();
    await Like.findOneAndDelete({ user: req.user.userId, reel: reel._id });
    if (index < 0) await Like.create({ user: req.user.userId, reel: reel._id });
    res.json({ liked: index < 0, likes: reel.likes.length });
});

module.exports = router;
