const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const Follow = require('../models/Follow');
const Conversation = require('../models/Conversation');
const authMiddleware = require('../middleware/authMiddleware');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const { validateProfile } = require('../utils/profileValidation');
const { canViewUserContent, visibleUserIds } = require('../utils/profileAccess');
const { clearSessionCookieOptions, AUTH_COOKIE_NAME } = require('../utils/session');
const { decryptTotpSecret, hashRecoveryCode, verifyTotp } = require('../utils/totp');
const deleteAccountData = require('../services/deleteAccount');
const multer = require('multer');
const { isMediaStorageConfigured, isSupportedImage, uploadImage, deleteImage } = require('../utils/mediaStorage');
const { escapeRegex } = require('../utils/search');
const Post = require('../models/Post');
const Reel = require('../models/Reel');
const CloseFriend = require('../models/CloseFriend');
const { createNotification, removeNotifications } = require('../utils/notifications');

const router = express.Router();
router.use(authMiddleware);
const profileUploadLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 15,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many profile image uploads. Please try again later.' }
});
const profileUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, callback) => {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
            return callback(new Error('Choose a JPEG, PNG, or WebP image'));
        }
        return callback(null, true);
    }
});

function publicProfile(user) {
    return {
        id: user._id,
        name: user.name,
        username: user.username,
        email: user.email,
        emailVerified: user.emailVerified,
        twoFactorEnabled: user.twoFactorEnabled,
        profilePicture: user.profilePicture,
        coverImage: user.coverImage,
        bio: user.bio,
        website: user.website,
        isPrivate: user.isPrivate,
        isVerified: user.isVerified,
        role: user.role || 'user',
        followersCount: user.followers?.length || 0,
        followingCount: user.following?.length || 0
    };
}

function parseProfileUpload(req, res, next) {
    profileUpload.single('image')(req, res, (error) => {
        if (!error) return next();
        const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
        return res.status(status).json({ message: error.message || 'Unable to process image upload' });
    });
}

router.get('/suggestions', async (req, res) => {
    try {
        const current = await User.findById(req.user.userId).select('following blockedUsers');
        if (!current) return res.status(404).json({ message: 'User not found' });
        const pending = await Follow.find({ follower: current._id, status: 'pending' }).select('following');
        const excludedIds = [current._id, ...current.following, ...current.blockedUsers, ...pending.map((request) => request.following)];
        const users = await User.find({ _id: { $nin: excludedIds } })
            .where('blockedUsers').ne(current._id)
            .select('name username profilePicture')
            .sort({ createdAt: -1 })
            .limit(6);
        res.json(users);
    } catch (error) {
        res.status(500).json({ message: 'Failed to load account suggestions' });
    }
});

router.get('/search', async (req, res) => {
    try {
        const query = String(req.query.q || '').trim();
        if (query.length < 2) return res.json([]);
        const matcher = new RegExp(escapeRegex(query), 'i');
        const current = await User.findById(req.user.userId).select('blockedUsers');
        if (!current) return res.status(404).json({ message: 'User not found' });
        const users = await User.find({
            _id: { $nin: [current._id, ...current.blockedUsers] },
            blockedUsers: { $ne: current._id },
            $or: [{ name: matcher }, { username: matcher }, { email: matcher }]
        }).select('name username profilePicture status lastSeen').limit(20);
        res.json(users);
    } catch (error) {
        res.status(500).json({ message: 'Failed to search users' });
    }
});

router.get('/username/:username', async (req, res) => {
    try {
        const [target, current] = await Promise.all([
            User.findOne({ username: String(req.params.username || '').toLowerCase() })
                .select('name username profilePicture coverImage bio website isPrivate isVerified followers following blockedUsers'),
            User.findById(req.user.userId).select('following blockedUsers restrictedUsers')
        ]);
        if (!target || !current) return res.status(404).json({ message: 'User not found' });
        const blocked = current.blockedUsers.some((id) => String(id) === String(target._id))
            || target.blockedUsers.some((id) => String(id) === String(current._id));
        if (blocked) return res.status(404).json({ message: 'User not found' });

        const canView = await canViewUserContent(target._id, current._id);
        const allowedAuthorIds = canView ? await visibleUserIds(current._id) : [];
        const [follow, posts, reels, taggedPosts] = await Promise.all([
            Follow.findOne({ follower: current._id, following: target._id }),
            canView
                ? Post.find({ user: target._id }).populate('user', 'name username profilePicture').sort({ createdAt: -1 }).limit(100)
                : Promise.resolve([]),
            canView
                ? Reel.find({ user: target._id }).populate('user', 'name username profilePicture').sort({ createdAt: -1 }).limit(100)
                : Promise.resolve([]),
            canView
                ? Post.find({ taggedUsers: target._id, user: { $in: allowedAuthorIds } }).populate('user', 'name username profilePicture').sort({ createdAt: -1 }).limit(100)
                : Promise.resolve([])
        ]);
        return res.json({
            user: {
                id: target._id,
                name: target.name,
                username: target.username,
                profilePicture: target.profilePicture,
                coverImage: target.coverImage,
                bio: target.bio,
                website: target.website,
                isPrivate: target.isPrivate,
                isVerified: target.isVerified,
                followersCount: target.followers.length,
                followingCount: target.following.length
            },
            canView,
            isFollowing: current.following.some((id) => String(id) === String(target._id)),
            isRestricted: (current.restrictedUsers || []).some((id) => String(id) === String(target._id)),
            isBlocked: (current.blockedUsers || []).some((id) => String(id) === String(target._id)),
            followPending: follow?.status === 'pending',
            posts,
            reels,
            taggedPosts
        });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to load profile' });
    }
});

router.patch('/profile', async (req, res) => {
    try {
        const allowed = ['name', 'username', 'bio', 'website', 'profilePicture', 'coverImage'];
        const updates = Object.fromEntries(Object.entries(req.body || {}).filter(([key]) => allowed.includes(key)));
        const current = await User.findById(req.user.userId).select('+profilePicturePublicId +coverImagePublicId');
        if (!current) return res.status(404).json({ message: 'User not found' });
        const profile = {
            name: updates.name ?? current.name,
            username: updates.username ?? current.username,
            bio: updates.bio ?? current.bio,
            website: updates.website ?? current.website,
            profilePicture: updates.profilePicture ?? current.profilePicture,
            coverImage: updates.coverImage ?? current.coverImage
        };
        const validationError = validateProfile(profile);
        if (validationError) return res.status(400).json({ message: validationError });

        current.name = profile.name.trim();
        current.username = profile.username.trim().toLowerCase();
        current.bio = profile.bio.trim();
        current.website = profile.website.trim();
        const previousProfilePictureId = current.profilePicturePublicId;
        const previousCoverImageId = current.coverImagePublicId;
        const previousProfilePicture = current.profilePicture;
        const previousCoverImage = current.coverImage;
        current.profilePicture = profile.profilePicture.trim();
        current.coverImage = profile.coverImage.trim();
        if (previousProfilePicture !== current.profilePicture) current.profilePicturePublicId = '';
        if (previousCoverImage !== current.coverImage) current.coverImagePublicId = '';
        await current.save();
        let cleanupWarning = false;
        try {
            if (previousProfilePictureId && !current.profilePicturePublicId) await deleteImage(previousProfilePictureId);
            if (previousCoverImageId && !current.coverImagePublicId) await deleteImage(previousCoverImageId);
        } catch (error) {
            cleanupWarning = true;
            console.error('❌ Replaced profile media cleanup failed:', error.message);
        }
        return res.json({ user: publicProfile(current), cleanupWarning });
    } catch (error) {
        res.status(400).json({ message: error.code === 11000 ? 'Username is already taken' : 'Failed to update profile' });
    }
});

router.post('/profile/media', profileUploadLimiter, parseProfileUpload, async (req, res) => {
    let uploadedImage;
    try {
        if (!isMediaStorageConfigured()) {
            return res.status(503).json({ message: 'Profile image uploads are not configured. Set Cloudinary credentials on the server.' });
        }
        const field = req.body?.field;
        if (!['profilePicture', 'coverImage'].includes(field)) {
            return res.status(400).json({ message: 'Choose a profile picture or cover image field' });
        }
        if (!req.file || !isSupportedImage(req.file)) {
            return res.status(400).json({ message: 'Upload a valid JPEG, PNG, or WebP image' });
        }
        const user = await User.findById(req.user.userId).select('+profilePicturePublicId +coverImagePublicId');
        if (!user) return res.status(404).json({ message: 'User not found' });

        uploadedImage = await uploadImage(req.file.buffer, {
            folder: `yuwa/profiles/${user._id}`,
            publicId: `${field}-${crypto.randomUUID()}`
        });
        const previousPublicId = field === 'profilePicture' ? user.profilePicturePublicId : user.coverImagePublicId;
        if (field === 'profilePicture') {
            user.profilePicture = uploadedImage.secure_url;
            user.profilePicturePublicId = uploadedImage.public_id;
        } else {
            user.coverImage = uploadedImage.secure_url;
            user.coverImagePublicId = uploadedImage.public_id;
        }
        await user.save();

        let cleanupWarning = false;
        if (previousPublicId) {
            try {
                await deleteImage(previousPublicId);
            } catch (error) {
                cleanupWarning = true;
                console.error('❌ Previous profile image cleanup failed:', error.message);
            }
        }
        return res.json({ user: publicProfile(user), cleanupWarning });
    } catch (error) {
        if (uploadedImage?.public_id) {
            try {
                await deleteImage(uploadedImage.public_id);
            } catch (cleanupError) {
                console.error('❌ Failed profile upload cleanup:', cleanupError.message);
            }
        }
        console.error('❌ Profile image upload failed:', error.message);
        return res.status(500).json({ message: 'Unable to upload profile image' });
    }
});

router.get('/follow-requests', async (req, res) => {
    try {
        const requests = await Follow.find({ following: req.user.userId, status: 'pending' })
            .populate('follower', 'name username profilePicture')
            .sort({ createdAt: -1 })
            .limit(50);
        res.json({ requests });
    } catch (error) {
        res.status(500).json({ message: 'Failed to load follow requests' });
    }
});

router.get('/close-friends', async (req, res) => {
    try {
        const current = await User.findById(req.user.userId).select('followers following blockedUsers');
        if (!current) return res.status(404).json({ message: 'User not found' });
        const existing = await CloseFriend.find({ user: current._id }).select('friend').lean();
        const existingIds = new Set(existing.map((item) => String(item.friend)));
        const candidateIds = [...new Set([
            ...current.followers.map(String),
            ...current.following.map(String),
            ...existingIds
        ])].filter((id) => id !== String(current._id));
        const users = await User.find({
            _id: { $in: candidateIds, $nin: current.blockedUsers },
            blockedUsers: { $ne: current._id }
        }).select('name username profilePicture');
        return res.json({
            friends: users.map((candidate) => ({
                ...candidate.toObject(),
                isCloseFriend: existingIds.has(String(candidate._id))
            }))
        });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to load close friends' });
    }
});

router.patch('/close-friends/:userId', async (req, res) => {
    try {
        const { userId } = req.params;
        if (!mongoose.isValidObjectId(userId) || String(userId) === String(req.user.userId)) {
            return res.status(400).json({ message: 'Choose a valid user for your close friends list' });
        }
        if (typeof req.body?.closeFriend !== 'boolean') {
            return res.status(400).json({ message: 'closeFriend must be a boolean' });
        }
        const [current, target] = await Promise.all([
            User.findById(req.user.userId).select('followers following blockedUsers'),
            User.findById(userId).select('blockedUsers')
        ]);
        if (!current || !target) return res.status(404).json({ message: 'User not found' });
        if (current.blockedUsers.some((id) => String(id) === String(target._id))
            || target.blockedUsers.some((id) => String(id) === String(current._id))) {
            return res.status(403).json({ message: 'You cannot add a blocked account to close friends' });
        }
        const existing = await CloseFriend.findOne({ user: current._id, friend: target._id });
        const connected = current.followers.some((id) => String(id) === String(target._id))
            || current.following.some((id) => String(id) === String(target._id));
        if (!existing && !connected) return res.status(404).json({ message: 'Choose a follower or account you follow' });

        if (req.body.closeFriend) {
            await CloseFriend.updateOne(
                { user: current._id, friend: target._id },
                { $setOnInsert: { user: current._id, friend: target._id } },
                { upsert: true }
            );
        } else {
            await CloseFriend.deleteOne({ user: current._id, friend: target._id });
        }
        return res.json({ closeFriend: req.body.closeFriend, userId: String(target._id) });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to update close friends' });
    }
});

router.post('/:userId/follow/accept', async (req, res) => {
    try {
        const request = await Follow.findOne({
            follower: req.params.userId,
            following: req.user.userId,
            status: 'pending'
        });
        if (!request) return res.status(404).json({ message: 'Follow request not found' });
        const [requester, recipient] = await Promise.all([
            User.findById(req.params.userId),
            User.findById(req.user.userId)
        ]);
        if (!requester || !recipient) return res.status(404).json({ message: 'User not found' });

        request.status = 'accepted';
        requester.following.addToSet(recipient._id);
        recipient.followers.addToSet(requester._id);
        await Promise.all([request.save(), requester.save(), recipient.save()]);
        try {
            await removeNotifications(req.app.get('io'), {
                recipient: recipient._id,
                actor: requester._id,
                type: 'follow_request'
            });
            await createNotification(req.app.get('io'), {
                recipient: requester._id,
                actor: recipient._id,
                type: 'follow_accept',
                text: `${recipient.name} accepted your follow request`
            });
        } catch (notificationError) {
            console.error('❌ Follow acceptance notification failed:', notificationError.message);
        }
        return res.json({ accepted: true });
    } catch (error) {
        res.status(500).json({ message: 'Failed to accept follow request' });
    }
});

router.post('/:userId/follow/decline', async (req, res) => {
    try {
        const deleted = await Follow.findOneAndDelete({
            follower: req.params.userId,
            following: req.user.userId,
            status: 'pending'
        });
        if (!deleted) return res.status(404).json({ message: 'Follow request not found' });
        try {
            await removeNotifications(req.app.get('io'), {
                recipient: req.user.userId,
                actor: req.params.userId,
                type: 'follow_request'
            });
        } catch (notificationError) {
            console.error('❌ Follow request notification cleanup failed:', notificationError.message);
        }
        return res.json({ declined: true });
    } catch (error) {
        res.status(500).json({ message: 'Failed to decline follow request' });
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
        const blocked = current.blockedUsers.some((id) => String(id) === String(target._id))
            || target.blockedUsers.some((id) => String(id) === String(current._id));
        if (blocked) return res.status(403).json({ message: 'You cannot follow this account' });

        const alreadyFollowing = current.following.some((id) => String(id) === String(target._id));
        if (alreadyFollowing) {
            current.following.pull(target._id);
            target.followers.pull(current._id);
            await Promise.all([
                current.save(),
                target.save(),
                Follow.deleteOne({ follower: current._id, following: target._id })
            ]);
            return res.json({ following: false, pending: false, followers: target.followers.length });
        }

        const existingRequest = await Follow.findOne({ follower: current._id, following: target._id, status: 'pending' });
        if (existingRequest) {
            await existingRequest.deleteOne();
            try {
                await removeNotifications(req.app.get('io'), {
                    recipient: target._id,
                    actor: current._id,
                    type: 'follow_request'
                });
            } catch (notificationError) {
                console.error('❌ Follow request notification cleanup failed:', notificationError.message);
            }
            return res.json({ following: false, pending: false, cancelled: true, followers: target.followers.length });
        }

        if (target.isPrivate) {
            await Follow.create({ follower: current._id, following: target._id, status: 'pending' });
            try {
                await createNotification(req.app.get('io'), {
                    recipient: target._id,
                    actor: current._id,
                    type: 'follow_request',
                    text: `${current.name} requested to follow you`
                });
            } catch (notificationError) {
                console.error('❌ Follow request notification failed:', notificationError.message);
            }
            return res.json({ following: false, pending: true, followers: target.followers.length });
        } else {
            current.following.addToSet(target._id);
            target.followers.addToSet(current._id);
            await Promise.all([
                current.save(),
                target.save(),
                Follow.create({ follower: current._id, following: target._id, status: 'accepted' })
            ]);
        }
        try {
            await createNotification(req.app.get('io'), { recipient: target._id, actor: current._id, type: 'follow', text: `${current.name} started following you` });
        } catch (notificationError) {
            console.error('❌ Follow notification failed:', notificationError.message);
        }
        return res.json({ following: true, pending: false, followers: target.followers.length });
    } catch (error) {
        res.status(500).json({ message: 'Failed to update follow status' });
    }
});

router.get('/blocked', async (req, res) => {
    try {
        const current = await User.findById(req.user.userId)
            .select('blockedUsers')
            .populate('blockedUsers', 'name username profilePicture');
        if (!current) return res.status(404).json({ message: 'User not found' });
        return res.json({ users: current.blockedUsers || [] });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to load blocked accounts' });
    }
});

router.get('/restricted', async (req, res) => {
    try {
        const current = await User.findById(req.user.userId)
            .select('restrictedUsers')
            .populate('restrictedUsers', 'name username profilePicture');
        if (!current) return res.status(404).json({ message: 'User not found' });
        return res.json({ users: current.restrictedUsers || [] });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to load restricted accounts' });
    }
});

router.post('/:userId/restrict', async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.userId)) {
            return res.status(400).json({ message: 'Invalid user ID' });
        }
        if (String(req.user.userId) === String(req.params.userId)) {
            return res.status(400).json({ message: 'You cannot restrict yourself' });
        }
        const [current, targetExists] = await Promise.all([
            User.findById(req.user.userId).select('restrictedUsers'),
            User.exists({ _id: req.params.userId })
        ]);
        if (!current || !targetExists) return res.status(404).json({ message: 'User not found' });
        const alreadyRestricted = (current.restrictedUsers || []).some((id) => String(id) === String(req.params.userId));
        if (alreadyRestricted) {
            current.restrictedUsers.pull(req.params.userId);
        } else {
            current.restrictedUsers.addToSet(req.params.userId);
        }
        await current.save();
        return res.json({ restricted: !alreadyRestricted, userId: String(req.params.userId) });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to update restrict status' });
    }
});

router.post('/:userId/block', async (req, res) => {
    try {
        if (String(req.user.userId) === String(req.params.userId)) {
            return res.status(400).json({ message: 'You cannot block yourself' });
        }
        const current = await User.findById(req.user.userId);
        if (!current) return res.status(404).json({ message: 'User not found' });
        const target = await User.findById(req.params.userId);
        if (!target) return res.status(404).json({ message: 'User not found' });
        const isBlocked = current.blockedUsers.some((id) => String(id) === String(req.params.userId));
        if (isBlocked) {
            current.blockedUsers.pull(req.params.userId);
        } else {
            current.blockedUsers.addToSet(target._id);
            current.following.pull(target._id);
            target.followers.pull(current._id);
            target.following.pull(current._id);
            current.followers.pull(target._id);
            await Follow.deleteMany({
                $or: [
                    { follower: current._id, following: target._id },
                    { follower: target._id, following: current._id }
                ]
            });
            await removeNotifications(req.app.get('io'), {
                $or: [
                    { recipient: current._id, actor: target._id, type: 'follow_request' },
                    { recipient: target._id, actor: current._id, type: 'follow_request' }
                ]
            });
        }
        await Promise.all([current.save(), target.save()]);
        if (!isBlocked) {
            const conversation = await Conversation.findOne({
                type: 'direct',
                participants: { $all: [current._id, target._id], $size: 2 }
            }).select('_id');
            if (conversation) {
                const room = `conversation:${conversation._id}`;
                const io = req.app.get('io');
                io?.to(room).emit('conversation:unavailable', {
                    conversationId: String(conversation._id)
                });
                await io?.in(room).socketsLeave(room);
            }
        }
        res.json({ blocked: !isBlocked });
    } catch (error) {
        res.status(500).json({ message: 'Failed to update block status' });
    }
});

router.delete('/account', async (req, res) => {
    try {
        const { password, twoFactorCode } = req.body || {};
        if (typeof password !== 'string' || !password) {
            return res.status(400).json({ message: 'Current password is required to delete your account' });
        }
        const user = await User.findById(req.user.userId).select('+password +totpSecret +recoveryCodes +profilePicturePublicId +coverImagePublicId');
        if (!user || !(await bcrypt.compare(password, user.password))) {
            return res.status(401).json({ message: 'Current password is incorrect' });
        }
        if (user.twoFactorEnabled) {
            const code = String(twoFactorCode || '').trim();
            const validTotp = user.totpSecret && verifyTotp(decryptTotpSecret(user.totpSecret), code);
            const recoveryHash = hashRecoveryCode(code);
            const validRecovery = user.recoveryCodes.some((storedHash) => {
                const saved = Buffer.from(String(storedHash));
                const supplied = Buffer.from(recoveryHash);
                return saved.length === supplied.length && crypto.timingSafeEqual(saved, supplied);
            });
            if (!validTotp && !validRecovery) {
                return res.status(401).json({ message: 'A valid authenticator or recovery code is required' });
            }
        }

        const { cleanupWarning } = await deleteAccountData(user);
        res.clearCookie(AUTH_COOKIE_NAME, clearSessionCookieOptions);
        return res.json({
            message: 'Account and associated Yuwa data deleted',
            mediaCleanupWarning: cleanupWarning
        });
    } catch (error) {
        console.error('❌ Account deletion error:', error);
        res.status(500).json({ message: 'Failed to delete account' });
    }
});

module.exports = router;
