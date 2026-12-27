const express = require('express');
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('../middleware/authMiddleware');
const {
    deleteMedia,
    getMediaCategory,
    isMediaStorageConfigured,
    uploadMedia
} = require('../utils/mediaStorage');

const router = express.Router();
const imageSizeLimit = 10 * 1024 * 1024;
const audioSizeLimit = 10 * 1024 * 1024;
const videoSizeLimit = 50 * 1024 * 1024;
const mediaUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: videoSizeLimit, files: 10 },
    fileFilter: (req, file, callback) => {
        const supportedTypes = [
            'image/jpeg', 'image/png', 'image/webp',
            'video/mp4', 'video/webm', 'video/quicktime',
            'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/wav', 'audio/x-wav'
        ];
        if (!supportedTypes.includes(file.mimetype)) {
            const error = new Error('Choose a valid image, video, or audio file');
            error.statusCode = 415;
            return callback(error);
        }
        return callback(null, true);
    }
});
const mediaUploadLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 15,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many media uploads. Please try again later.' }
});

router.use(authMiddleware);

function parseMediaUpload(req, res, next) {
    mediaUpload.array('media', 10)(req, res, (error) => {
        if (!error) return next();
        if (error.code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({ message: 'Media files must be 10 MB or smaller for images and 50 MB or smaller for videos.' });
        }
        if (error.code === 'LIMIT_FILE_COUNT') {
            return res.status(400).json({ message: 'A post can contain up to 10 media files.' });
        }
        const statusCode = Number(error.statusCode) || 400;
        return res.status(statusCode).json({ message: error.message || 'Unable to process media upload' });
    });
}

router.post('/', mediaUploadLimiter, parseMediaUpload, async (req, res) => {
    const files = req.files || [];
    if (!files.length) return res.status(400).json({ message: 'Choose at least one media file' });
    const resources = files.map((file) => {
        const category = getMediaCategory(file);
        const resourceType = category === 'audio' ? 'video' : category;
        return { file, category, resourceType };
    });
    if (resources.some(({ category }) => !category)) {
        return res.status(400).json({ message: 'Upload valid image, video, or audio files' });
    }
    if (resources.some(({ file, category }) => category === 'image' && file.size > imageSizeLimit)) {
        return res.status(413).json({ message: 'Images must be 10 MB or smaller' });
    }
    if (resources.some(({ file, category }) => category === 'audio' && file.size > audioSizeLimit)) {
        return res.status(413).json({ message: 'Voice notes must be 10 MB or smaller' });
    }
    if (!isMediaStorageConfigured()) {
        return res.status(503).json({ message: 'Media uploads are not configured. Set Cloudinary credentials on the server.' });
    }

    const uploaded = [];
    try {
        for (const { file, category, resourceType } of resources) {
            const result = await uploadMedia(file.buffer, {
                folder: `yuwa/media/${req.user.userId}`,
                resourceType
            });
            uploaded.push({ url: result.secure_url, mediaType: resourceType, category, publicId: result.public_id });
        }
        const mediaItems = uploaded.map((item) => ({
            url: item.url,
            mediaType: item.category === 'video' ? 'video' : item.category === 'audio' ? 'audio' : 'photo'
        }));
        return res.status(201).json({
            url: mediaItems[0].url,
            mediaType: uploaded[0].category === 'audio' ? 'audio' : uploaded[0].mediaType,
            mediaItems
        });
    } catch (error) {
        const cleanupResults = await Promise.allSettled(
            uploaded.map((item) => deleteMedia(item.publicId, item.mediaType))
        );
        cleanupResults.forEach((result) => {
            if (result.status === 'rejected') {
                console.error('❌ Partial media upload cleanup failed:', result.reason.message);
            }
        });
        console.error('❌ Media upload failed:', error.message);
        return res.status(502).json({ message: 'Media upload failed. Please try again.' });
    }
});

module.exports = router;
