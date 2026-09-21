const express = require('express');
const User = require('../models/User');
const Post = require('../models/Post');
const Reel = require('../models/Reel');
const Location = require('../models/Location');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();
router.use(authMiddleware);

router.get('/', async (req, res) => {
    try {
        const query = String(req.query.q || '').trim();
        if (query.length < 2) return res.json({ users: [], posts: [], reels: [], locations: [] });
        const matcher = new RegExp(query.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&'), 'i');
        const [users, posts, reels, locations] = await Promise.all([
            User.find({ $or: [{ name: matcher }, { username: matcher }] }).select('name username profilePicture status').limit(10),
            Post.find({ $or: [{ caption: matcher }, { hashtags: matcher }] }).populate('user', 'name username profilePicture').sort({ createdAt: -1 }).limit(20),
            Reel.find({ $or: [{ caption: matcher }, { hashtags: matcher }] }).populate('user', 'name username profilePicture').sort({ createdAt: -1 }).limit(20),
            Location.find({ $or: [{ name: matcher }, { city: matcher }, { state: matcher }] }).select('-latitude -longitude').limit(10)
        ]);
        res.json({ users, posts, reels, locations });
    } catch (error) { res.status(500).json({ message: 'Search failed' }); }
});

module.exports = router;
