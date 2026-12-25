const User = require('../models/User');

async function visibleUserIds(viewerId) {
    const viewer = await User.findById(viewerId).select('blockedUsers');
    if (!viewer) return [];
    const users = await User.find({
        $and: [
            { $or: [{ isPrivate: { $ne: true } }, { _id: viewerId }, { followers: viewerId }] },
            { _id: { $nin: viewer.blockedUsers } },
            { blockedUsers: { $ne: viewerId } }
        ]
    }).select('_id');
    return users.map((user) => user._id);
}

async function canViewUserContent(userId, viewerId) {
    const [user, viewer] = await Promise.all([
        User.findById(userId).select('isPrivate followers blockedUsers'),
        User.findById(viewerId).select('blockedUsers')
    ]);
    if (!user || !viewer) return false;
    if (user.blockedUsers.some((id) => String(id) === String(viewerId))
        || viewer.blockedUsers.some((id) => String(id) === String(userId))) return false;
    return user.isPrivate !== true
        || String(user._id) === String(viewerId)
        || user.followers.some((followerId) => String(followerId) === String(viewerId));
}

module.exports = { canViewUserContent, visibleUserIds };
