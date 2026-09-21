const express = require('express');
const User = require('../models/User');
const Notification = require('../models/Notification');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();
router.use(authMiddleware);

router.get('/search', async (req, res) => {
    try {
        const query = String(req.query.q || '').trim();
        if (query.length < 2) return res.json([]);
        const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const matcher = new RegExp(escaped, 'i');
        const users = await User.find({
            _id: { $ne: req.user.userId },
            $or: [{ name: matcher }, { username: matcher }, { email: matcher }]
        }).select('name username profilePicture status lastSeen').limit(20);
        res.json(users);
    } catch (error) {
        res.status(500).json({ message: 'Failed to search users' });
    }
});

router.patch('/profile', async (req, res) => {
    try {
        const allowed = ['name', 'username', 'bio', 'profilePicture', 'status'];
        const updates = Object.fromEntries(Object.entries(req.body).filter(([key]) => allowed.includes(key)));
        const user = await User.findByIdAndUpdate(req.user.userId, updates, { new: true, runValidators: true }).select('-password');
        res.json({ user });
    } catch (error) {
        res.status(400).json({ message: error.code === 11000 ? 'Username is already taken' : 'Failed to update profile' });
    }
});

router.post('/:userId/follow', async (req, res) => {
    try {
        if (String(req.user.userId) === String(req.params.userId)) {
            return res.status(400).json({ message: 'You cannot follow yourself' });
        }
        const target = await User.findById(req.params.userId);
        const current = await User.findById(req.user.userId);
        if (!target || !current) return res.status(404).json({ message: 'User not found' });

        const alreadyFollowing = current.following.some((id) => String(id) === String(target._id));
        if (alreadyFollowing) {
            current.following.pull(target._id);
            target.followers.pull(current._id);
        } else {
            current.following.addToSet(target._id);
            target.followers.addToSet(current._id);
        }
        await Promise.all([current.save(), target.save()]);
        if (!alreadyFollowing) {
            await Notification.create({ recipient: target._id, actor: current._id, type: 'follow', text: `${current.name} started following you` });
        }
        res.json({ following: !alreadyFollowing, followers: target.followers.length });
    } catch (error) {
        res.status(500).json({ message: 'Failed to update follow status' });
    }
});

router.post('/:userId/block', async (req, res) => {
    try {
        if (String(req.user.userId) === String(req.params.userId)) {
            return res.status(400).json({ message: 'You cannot block yourself' });
        }
        const current = await User.findById(req.user.userId);
        if (!current) return res.status(404).json({ message: 'User not found' });
        const isBlocked = current.blockedUsers.some((id) => String(id) === String(req.params.userId));
        if (isBlocked) current.blockedUsers.pull(req.params.userId);
        else current.blockedUsers.addToSet(req.params.userId);
        await current.save();
        res.json({ blocked: !isBlocked });
    } catch (error) {
        res.status(500).json({ message: 'Failed to update block status' });
    }
});

router.delete('/account', async (req, res) => {
    try {
        await User.findByIdAndDelete(req.user.userId);
        res.json({ message: 'Account deleted' });
    } catch (error) {
        res.status(500).json({ message: 'Failed to delete account' });
    }
});

module.exports = router;
