const express = require('express');
const mongoose = require('mongoose');
const Location = require('../models/Location');
const Post = require('../models/Post');
const Reel = require('../models/Reel');
const SavedLocation = require('../models/SavedLocation');
const authMiddleware = require('../middleware/authMiddleware');
const { visibleUserIds } = require('../utils/profileAccess');

const router = express.Router();
const publicFields = '-latitude -longitude';

router.get('/saved', authMiddleware, async (req, res) => {
    try {
        const saved = await SavedLocation.find({ user: req.user.userId })
            .populate('location', 'name city state country address')
            .sort({ createdAt: -1 });
        res.json(saved.filter((item) => item.location));
    } catch (error) {
        res.status(500).json({ message: 'Failed to load saved locations' });
    }
});

router.get('/search', authMiddleware, async (req, res) => {
    try {
        const query = String(req.query.q || '').trim();
        if (query.length < 2) return res.json([]);
        const places = await Location.find({ $text: { $search: query } }).select(publicFields).sort({ score: { $meta: 'textScore' } }).limit(20);
        res.json(places);
    } catch (error) {
        res.status(500).json({ message: 'Failed to search locations' });
    }
});

router.get('/nearby', authMiddleware, async (req, res) => {
    try {
        const latitude = Number(req.query.latitude);
        const longitude = Number(req.query.longitude);
        if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
            || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
            return res.status(400).json({ message: 'Valid permission-based coordinates are required' });
        }
        const places = await Location.find({ latitude: { $gte: -90, $lte: 90 }, longitude: { $gte: -180, $lte: 180 } })
            .select(publicFields)
            .limit(500)
            .lean();
        const radians = (degrees) => degrees * Math.PI / 180;
        const distance = (place) => {
            const latDelta = radians(place.latitude - latitude);
            const lonDelta = radians(place.longitude - longitude);
            const haversine = Math.sin(latDelta / 2) ** 2
                + Math.cos(radians(latitude)) * Math.cos(radians(place.latitude)) * Math.sin(lonDelta / 2) ** 2;
            return 6371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
        };
        const nearest = places
            .map((place) => ({ place, distance: distance(place) }))
            .filter((item) => item.distance <= 50)
            .sort((first, second) => first.distance - second.distance)
            .slice(0, 20)
            .map(({ place }) => place);
        return res.json(nearest);
    } catch (error) {
        res.status(500).json({ message: 'Failed to load nearby places' });
    }
});

router.post('/:id/save', authMiddleware, async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(404).json({ message: 'Location not found' });
        }
        const locationExists = await Location.exists({ _id: req.params.id });
        if (!locationExists) return res.status(404).json({ message: 'Location not found' });
        const existing = await SavedLocation.findOne({ user: req.user.userId, location: req.params.id });
        if (existing) {
            await existing.deleteOne();
            return res.json({ saved: false });
        }
        await SavedLocation.create({ user: req.user.userId, location: req.params.id });
        return res.status(201).json({ saved: true });
    } catch (error) {
        if (error.code === 11000) return res.json({ saved: true });
        return res.status(500).json({ message: 'Failed to update saved location' });
    }
});

router.get('/:id', authMiddleware, async (req, res) => {
    try {
        const location = await Location.findById(req.params.id).select(publicFields);
        if (!location) return res.status(404).json({ message: 'Location not found' });
        const visibleUsers = await visibleUserIds(req.user.userId);
        const [posts, reels] = await Promise.all([
            Post.find({ locationId: location._id, user: { $in: visibleUsers } }).populate('user', 'name username profilePicture').sort({ createdAt: -1 }).limit(30),
            Reel.find({ location: location._id, user: { $in: visibleUsers } }).populate('user', 'name username profilePicture').sort({ createdAt: -1 }).limit(30)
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
        const visibleUsers = await visibleUserIds(req.user.userId);
        const posts = await Post.find({ locationId: req.params.id, user: { $in: visibleUsers } }).populate('user', 'name username profilePicture').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit);
        res.json({ page, limit, posts, hasMore: posts.length === limit });
    } catch (error) {
        res.status(500).json({ message: 'Failed to load location posts' });
    }
});

module.exports = router;
