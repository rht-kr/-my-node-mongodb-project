const express = require('express');
const Story = require('../models/Story');
const Location = require('../models/Location');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();
router.use(authMiddleware);

router.get('/', async (req, res) => {
    try {
        const stories = await Story.find({ expiresAt: { $gt: new Date() }, closeFriends: false })
            .populate('user', 'name username profilePicture')
            .populate('location', 'name city state country address')
            .sort({ createdAt: -1 }).limit(100);
        res.json(stories);
    } catch (error) { res.status(500).json({ message: 'Failed to load stories' }); }
});

router.post('/', async (req, res) => {
    try {
        const { mediaUrl, mediaType = 'photo', text = '', locationId = null, closeFriends = false } = req.body;
        if (!mediaUrl && !text) return res.status(400).json({ message: 'Story media or text is required' });
        if (locationId && !(await Location.exists({ _id: locationId }))) return res.status(400).json({ message: 'Location not found' });
        const story = await Story.create({ user: req.user.userId, mediaUrl: mediaUrl || 'text', mediaType, text: text.trim(), location: locationId, closeFriends, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) });
        await story.populate('location', 'name city state country address');
        res.status(201).json(story);
    } catch (error) { res.status(500).json({ message: 'Failed to create story' }); }
});

router.post('/:id/view', async (req, res) => {
    try {
        const story = await Story.findOneAndUpdate({ _id: req.params.id, expiresAt: { $gt: new Date() } }, { $addToSet: { viewers: req.user.userId } }, { new: true });
        if (!story) return res.status(404).json({ message: 'Story not found or expired' });
        res.json({ viewers: story.viewers.length });
    } catch (error) { res.status(500).json({ message: 'Failed to record story view' }); }
});

router.delete('/:id', async (req, res) => {
    const deleted = await Story.findOneAndDelete({ _id: req.params.id, user: req.user.userId });
    if (!deleted) return res.status(404).json({ message: 'Story not found' });
    res.json({ message: 'Story deleted' });
});

module.exports = router;
