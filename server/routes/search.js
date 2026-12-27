const express = require('express');
const User = require('../models/User');
const Post = require('../models/Post');
const Reel = require('../models/Reel');
const Location = require('../models/Location');
const authMiddleware = require('../middleware/authMiddleware');
const { visibleUserIds } = require('../utils/profileAccess');
const { escapeRegex } = require('../utils/search');
const { normalizeHashtag } = require('../utils/contentTags');

const router = express.Router();
router.use(authMiddleware);

router.get('/recent', async (req, res) => {
    try {
        const user = await User.findById(req.user.userId).select('recentSearches').lean();
        if (!user) return res.status(404).json({ message: 'User not found' });
        const recent = [...(user.recentSearches || [])]
            .sort((first, second) => new Date(second.createdAt) - new Date(first.createdAt))
            .slice(0, 12);
        return res.json({ recent });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to load recent searches' });
    }
});

router.post('/recent', async (req, res) => {
    try {
        const query = String(req.body?.query || '').trim().slice(0, 80);
        if (query.length < 2) {
            return res.status(400).json({ message: 'Search query must be at least 2 characters' });
        }
        const user = await User.findById(req.user.userId).select('recentSearches');
        if (!user) return res.status(404).json({ message: 'User not found' });
        const lower = query.toLowerCase();
        const filtered = (user.recentSearches || []).filter((item) => String(item.query || '').toLowerCase() !== lower);
        user.recentSearches = [{ query, createdAt: new Date() }, ...filtered].slice(0, 12);
        await user.save();
        return res.status(201).json({ recent: user.recentSearches });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to save recent search' });
    }
});

router.delete('/recent', async (req, res) => {
    try {
        const query = String(req.query.q || '').trim().toLowerCase();
        const user = await User.findById(req.user.userId).select('recentSearches');
        if (!user) return res.status(404).json({ message: 'User not found' });
        if (query) {
            user.recentSearches = (user.recentSearches || []).filter((item) => String(item.query || '').toLowerCase() !== query);
        } else {
            user.recentSearches = [];
        }
        await user.save();
        return res.json({ recent: user.recentSearches });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to update recent searches' });
    }
});

router.get('/trending', async (req, res) => {
    try {
        const current = await User.findById(req.user.userId).select('blockedUsers').lean();
        if (!current) return res.status(404).json({ message: 'User not found' });
        const publicUsers = await User.find({
            isPrivate: { $ne: true },
            _id: { $nin: current.blockedUsers || [] },
            blockedUsers: { $ne: current._id }
        }).select('_id').limit(1000).lean();
        const userIds = publicUsers.map((candidate) => candidate._id);
        const [postTags, reelTags] = await Promise.all([
            Post.aggregate([
                { $match: { user: { $in: userIds }, hashtags: { $exists: true, $ne: [] } } },
                { $unwind: '$hashtags' },
                { $group: { _id: { $toLower: '$hashtags' }, count: { $sum: 1 } } },
                { $sort: { count: -1 } },
                { $limit: 15 }
            ]),
            Reel.aggregate([
                { $match: { user: { $in: userIds }, hashtags: { $exists: true, $ne: [] } } },
                { $unwind: '$hashtags' },
                { $group: { _id: { $toLower: '$hashtags' }, count: { $sum: 1 } } },
                { $sort: { count: -1 } },
                { $limit: 15 }
            ])
        ]);
        const counts = new Map();
        [...postTags, ...reelTags].forEach((entry) => {
            const cleanTag = normalizeHashtag(entry._id);
            if (!cleanTag) return;
            counts.set(cleanTag, (counts.get(cleanTag) || 0) + entry.count);
        });
        const hashtags = [...counts.entries()]
            .sort((first, second) => second[1] - first[1])
            .slice(0, 10)
            .map(([tag, count]) => ({ tag, count }));
        return res.json({ hashtags });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to load trending hashtags' });
    }
});

router.get('/explore', async (req, res) => {
    try {
        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const limit = Math.min(30, Math.max(1, Number.parseInt(req.query.limit, 10) || 18));
        const current = await User.findById(req.user.userId).select('following blockedUsers');
        if (!current) return res.status(404).json({ message: 'User not found' });
        const excludedIds = [current._id, ...current.following, ...current.blockedUsers];
        const [discoverableUsers, suggestions] = await Promise.all([
            User.find({
                _id: { $nin: excludedIds },
                isPrivate: { $ne: true },
                blockedUsers: { $ne: current._id }
            }).select('_id').limit(1000),
            User.find({
                _id: { $nin: excludedIds },
                blockedUsers: { $ne: current._id }
            }).select('name username profilePicture isPrivate').sort({ createdAt: -1 }).limit(8)
        ]);
        const userIds = discoverableUsers.map((candidate) => candidate._id);
        const [posts, reels] = await Promise.all([
            Post.find({ user: { $in: userIds } })
                .populate('user', 'name username profilePicture')
                .sort({ createdAt: -1 })
                .limit(80),
            Reel.find({ user: { $in: userIds } })
                .populate('user', 'name username profilePicture')
                .sort({ createdAt: -1 })
                .limit(40)
        ]);
        const now = Date.now();
        const score = (engagement, createdAt) => {
            const ageHours = Math.max(0, (now - new Date(createdAt).getTime()) / 3600000);
            return engagement / (ageHours + 2);
        };
        const items = [
            ...posts.map((post) => ({
                type: 'post',
                item: post,
                score: score(post.likes.length * 3 + post.comments.length * 2, post.createdAt)
            })),
            ...reels.map((reel) => ({
                type: 'reel',
                item: reel,
                score: score(reel.likes.length * 3 + reel.views * 0.2, reel.createdAt)
            }))
        ].sort((first, second) => second.score - first.score);
        const offset = (page - 1) * limit;
        return res.json({
            items: items.slice(offset, offset + limit),
            suggestions: page === 1 ? suggestions : [],
            page,
            limit,
            hasMore: items.length > offset + limit
        });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to load Explore' });
    }
});

router.get('/hashtags/:tag', async (req, res) => {
    try {
        const tag = normalizeHashtag(req.params.tag);
        if (!tag) return res.status(400).json({ message: 'Hashtag is invalid' });
        const current = await User.findById(req.user.userId).select('blockedUsers');
        if (!current) return res.status(404).json({ message: 'User not found' });
        const publicUsers = await User.find({
            isPrivate: { $ne: true },
            _id: { $nin: current.blockedUsers },
            blockedUsers: { $ne: current._id }
        }).select('_id').limit(1000);
        const userIds = publicUsers.map((candidate) => candidate._id);
        const [posts, reels] = await Promise.all([
            Post.find({ hashtags: { $in: [tag, `#${tag}`] }, user: { $in: userIds } })
                .populate('user', 'name username profilePicture')
                .sort({ createdAt: -1 })
                .limit(100),
            Reel.find({ hashtags: { $in: [tag, `#${tag}`] }, user: { $in: userIds } })
                .populate('user', 'name username profilePicture')
                .sort({ createdAt: -1 })
                .limit(100)
        ]);
        return res.json({ tag, posts, reels });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to load hashtag feed' });
    }
});

router.get('/', async (req, res) => {
    try {
        const query = String(req.query.q || '').trim();
        if (query.length < 2) return res.json({ users: [], posts: [], reels: [], locations: [] });
        const matcher = new RegExp(escapeRegex(query), 'i');
        const hashtag = query.startsWith('#') ? normalizeHashtag(query) : '';
        const contentMatchers = [{ caption: matcher }, { hashtags: matcher }];
        if (hashtag) contentMatchers.push({ hashtags: { $in: [hashtag, `#${hashtag}`] } });
        const current = await User.findById(req.user.userId).select('blockedUsers');
        if (!current) return res.status(404).json({ message: 'User not found' });
        const allowedUserIds = await visibleUserIds(req.user.userId);
        const [users, posts, reels, locations] = await Promise.all([
            User.find({
                _id: { $nin: [current._id, ...current.blockedUsers] },
                blockedUsers: { $ne: current._id },
                $or: [{ name: matcher }, { username: matcher }]
            }).select('name username profilePicture status').limit(10),
            Post.find({ user: { $in: allowedUserIds }, $or: contentMatchers }).populate('user', 'name username profilePicture').sort({ createdAt: -1 }).limit(20),
            Reel.find({ user: { $in: allowedUserIds }, $or: contentMatchers }).populate('user', 'name username profilePicture').sort({ createdAt: -1 }).limit(20),
            Location.find({ $or: [{ name: matcher }, { city: matcher }, { state: matcher }] }).select('-latitude -longitude').limit(10)
        ]);
        res.json({ users, posts, reels, locations });
    } catch (error) { res.status(500).json({ message: 'Search failed' }); }
});

module.exports = router;
