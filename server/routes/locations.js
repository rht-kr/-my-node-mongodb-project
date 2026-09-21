const express = require('express');
const Location = require('../models/Location');
const Post = require('../models/Post');
const Reel = require('../models/Reel');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();
const publicFields = '-latitude -longitude';

router.get('/search', authMiddleware, async (req, res) => {
    try {
        const query = String(req.query.q || '').trim();
        if (query.length < 2) return res.json([]);
        const escaped = query.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&');
        const places = await Location.find({ $text: { $search: escaped } }).select(publicFields).sort({ score: { $meta: 'textScore' } }).limit(20);
        res.json(places);
    } catch (error) {
        res.status(500).json({ message: 'Failed to search locations' });
    }
});

router.get('/nearby', authMiddleware, async (req, res) => {
    try {
        const latitude = Number(req.query.latitude);
        const longitude = Number(req.query.longitude);
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return res.status(400).json({ message: 'Permission-based coordinates are required' });
        const places = await Location.find({ city: { $ne: '' } }).select(publicFields).limit(20);
        res.json(places);
    } catch (error) {
        res.status(500).json({ message: 'Failed to load nearby places' });
    }
});

router.get('/:id', authMiddleware, async (req, res) => {
    try {
        const location = await Location.findById(req.params.id).select(publicFields);
        if (!location) return res.status(404).json({ message: 'Location not found' });
        const [posts, reels] = await Promise.all([
            Post.find({ locationId: location._id }).populate('user', 'name username profilePicture').sort({ createdAt: -1 }).limit(30),
            Reel.find({ location: location._id }).populate('user', 'name username profilePicture').sort({ createdAt: -1 }).limit(30)
        ]);
        res.json({ location, posts, reels });
    } catch (error) {
        res.status(500).json({ message: 'Failed to load location' });
    }
});

router.get('/:id/posts', authMiddleware, async (req, res) => {
    try {
        const page = Math.max(1, Number(req.query.page) || 1);
        const limit = Math.min(40, Math.max(1, Number(req.query.limit) || 20));
        const posts = await Post.find({ locationId: req.params.id }).populate('user', 'name username profilePicture').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit);
        res.json({ page, limit, posts, hasMore: posts.length === limit });
    } catch (error) {
        res.status(500).json({ message: 'Failed to load location posts' });
    }
});

module.exports = router;
