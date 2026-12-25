const Notification = require('../models/Notification');
const User = require('../models/User');
const { canViewUserContent } = require('./profileAccess');

const mentionPattern = /@([a-z0-9_]{3,24})/gi;

function extractMentionedUsernames(text) {
    return [...new Set(
        Array.from(String(text || '').matchAll(mentionPattern), (match) => match[1].toLowerCase())
    )];
}

async function createNotification(io, data) {
    if (String(data.recipient) === String(data.actor)) return null;
    const notification = await Notification.create(data);
    await notification.populate([
        { path: 'actor', select: 'name username profilePicture' },
        { path: 'post', select: 'image media caption user' }
    ]);
    const payload = notification.toObject();
    if (payload.post && !(await canViewUserContent(payload.post.user, data.recipient))) {
        payload.post = null;
    }
    if (['follow', 'follow_accept'].includes(notification.type) && notification.actor) {
        const recipient = await User.findById(data.recipient).select('following');
        payload.followBack = !recipient?.following.some((userId) => String(userId) === String(notification.actor._id));
    }
    io?.to(`user:${data.recipient}`).emit('notification:new', payload);
    return notification;
}

async function findMentionedUsers(actorId, text) {
    const usernames = extractMentionedUsernames(text);
    if (!usernames.length) return [];

    const actor = await User.findById(actorId).select('blockedUsers');
    if (!actor) return [];
    return User.find({
        username: { $in: usernames },
        _id: { $ne: actorId, $nin: actor.blockedUsers },
        blockedUsers: { $ne: actorId }
    }).select('_id username');
}

async function notifyMentions(io, { actorId, text, post, commentId, context, recipients }) {
    const targets = recipients || await findMentionedUsers(actorId, text);
    return Promise.all(targets.map((recipient) => createNotification(io, {
        recipient: recipient._id,
        actor: actorId,
        type: 'mention',
        text: `mentioned you in ${context}`,
        post,
        commentId
    })));
}

async function removeNotifications(io, filter) {
    const notifications = await Notification.find(filter).select('_id recipient');
    if (!notifications.length) return;
    await Notification.deleteMany({ _id: { $in: notifications.map((item) => item._id) } });
    notifications.forEach((item) => {
        io?.to(`user:${item.recipient}`).emit('notification:removed', {
            notificationId: String(item._id)
        });
    });
}

module.exports = {
    createNotification,
    extractMentionedUsernames,
    findMentionedUsers,
    notifyMentions,
    removeNotifications
};
