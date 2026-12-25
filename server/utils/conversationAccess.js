const mongoose = require('mongoose');
const Conversation = require('../models/Conversation');
const User = require('../models/User');

function participantId(participant) {
    return String(participant?._id || participant);
}

async function getBlockedUserIds(userId) {
    const [currentUser, usersWhoBlockedCurrent] = await Promise.all([
        User.findById(userId).select('blockedUsers').lean(),
        User.find({ blockedUsers: userId }).distinct('_id')
    ]);

    return new Set([
        ...(currentUser?.blockedUsers || []),
        ...usersWhoBlockedCurrent
    ].map(String));
}

function isBlockedDirectConversation(conversation, userId, blockedUserIds) {
    if (conversation?.type !== 'direct') return false;
    const otherParticipantId = (conversation.participants || [])
        .map(participantId)
        .find((id) => id !== String(userId));
    return Boolean(otherParticipantId && blockedUserIds.has(otherParticipantId));
}

async function findAccessibleConversation(conversationId, userId) {
    if (!mongoose.isValidObjectId(conversationId)) return null;

    const conversation = await Conversation.findOne({
        _id: conversationId,
        participants: userId
    }).select('_id type participants');
    if (!conversation) return null;

    const blockedUserIds = await getBlockedUserIds(userId);
    return isBlockedDirectConversation(conversation, userId, blockedUserIds)
        ? null
        : conversation;
}

module.exports = {
    findAccessibleConversation,
    getBlockedUserIds,
    isBlockedDirectConversation
};
