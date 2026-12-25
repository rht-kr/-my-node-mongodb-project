const mongoose = require('mongoose');
const User = require('../models/User');
const Post = require('../models/Post');
const Reel = require('../models/Reel');
const Story = require('../models/Story');
const StoryArchive = require('../models/StoryArchive');
const StoryHighlight = require('../models/StoryHighlight');
const SavedPost = require('../models/SavedPost');
const SavedLocation = require('../models/SavedLocation');
const Like = require('../models/Like');
const Comment = require('../models/Comment');
const Notification = require('../models/Notification');
const Follow = require('../models/Follow');
const CloseFriend = require('../models/CloseFriend');
const Report = require('../models/Report');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const Group = require('../models/Group');
const LoginActivity = require('../models/LoginActivity');
const LoginChallenge = require('../models/LoginChallenge');
const { deleteImage, deleteMedia, getOwnedMediaAsset } = require('../utils/mediaStorage');

async function deleteAccountData(user) {
    const userId = user._id;
    const session = await mongoose.startSession();
    let contentMediaAssets = [];
    try {
        await session.withTransaction(async () => {
            const posts = await Post.find({ user: userId }).select('_id image mediaPublicId mediaType media').session(session);
            const reels = await Reel.find({ user: userId }).select('_id video mediaPublicId').session(session);
            const stories = await Story.find({ user: userId }).select('mediaUrl mediaPublicId mediaType').session(session);
            const archivedStories = await StoryArchive.find({ owner: userId }).select('mediaUrl mediaPublicId mediaType').session(session);
            const sentMessages = await Message.find({ sender: userId, mediaUrl: { $ne: '' } }).select('mediaUrl mediaType').session(session);
            contentMediaAssets = [
                ...posts.flatMap((post) => post.media?.length
                    ? post.media.map((item) => item.mediaPublicId
                        ? { publicId: item.mediaPublicId, resourceType: item.mediaType === 'video' ? 'video' : 'image' }
                        : getOwnedMediaAsset(item.url, userId)).filter(Boolean)
                    : [post.mediaPublicId
                        ? { publicId: post.mediaPublicId, resourceType: post.mediaType === 'reel' ? 'video' : 'image' }
                        : getOwnedMediaAsset(post.image, userId)].filter(Boolean)),
                ...reels.map((reel) => reel.mediaPublicId
                    ? { publicId: reel.mediaPublicId, resourceType: 'video' }
                    : getOwnedMediaAsset(reel.video, userId)).filter(Boolean),
                ...stories.map((story) => story.mediaPublicId
                    ? { publicId: story.mediaPublicId, resourceType: story.mediaType === 'video' ? 'video' : 'image' }
                    : getOwnedMediaAsset(story.mediaUrl, userId)).filter(Boolean),
                ...archivedStories.map((story) => story.mediaPublicId
                    ? { publicId: story.mediaPublicId, resourceType: story.mediaType === 'video' ? 'video' : 'image' }
                    : getOwnedMediaAsset(story.mediaUrl, userId)).filter(Boolean),
                ...sentMessages.map((message) => getOwnedMediaAsset(message.mediaUrl, userId)).filter(Boolean)
            ];
            const conversations = await Conversation.find({ participants: userId }).select('_id type').session(session);
            const postIds = posts.map((post) => post._id);
            const reelIds = reels.map((reel) => reel._id);
            const directConversationIds = conversations.filter((item) => item.type === 'direct').map((item) => item._id);
            const groupConversationIds = conversations.filter((item) => item.type === 'group').map((item) => item._id);

            await Post.deleteMany({ user: userId }, { session });
            await Reel.deleteMany({ user: userId }, { session });
            await Story.deleteMany({ user: userId }, { session });
            await StoryArchive.deleteMany({ owner: userId }, { session });
            await StoryHighlight.deleteMany({ owner: userId }, { session });
            await SavedPost.deleteMany({ $or: [{ user: userId }, { post: { $in: postIds } }] }, { session });
            await SavedLocation.deleteMany({ user: userId }, { session });
            await Like.deleteMany({ $or: [{ user: userId }, { post: { $in: postIds } }, { reel: { $in: reelIds } }] }, { session });
            await Comment.deleteMany({ $or: [{ user: userId }, { post: { $in: postIds } }, { reel: { $in: reelIds } }] }, { session });
            await Post.updateMany({}, { $pull: { likes: userId, comments: { user: userId } } }, { session });
            await Post.updateMany(
                { 'comments.likes': userId },
                { $pull: { 'comments.$[].likes': userId } },
                { session }
            );
            await Reel.updateMany({}, { $pull: { likes: userId } }, { session });
            await Story.updateMany({}, { $pull: { viewers: userId } }, { session });
            await Follow.deleteMany({ $or: [{ follower: userId }, { following: userId }] }, { session });
            await CloseFriend.deleteMany({ $or: [{ user: userId }, { friend: userId }] }, { session });
            await Notification.deleteMany({ $or: [{ recipient: userId }, { actor: userId }] }, { session });
            await Report.deleteMany({ reporter: userId }, { session });
            await Report.updateMany({ reportedUser: userId }, { $unset: { reportedUser: '' } }, { session });
            await User.updateMany({}, { $pull: { followers: userId, following: userId, blockedUsers: userId } }, { session });
            await Group.updateMany({}, { $pull: { members: userId, admins: userId } }, { session });
            await LoginActivity.deleteMany({ user: userId }, { session });
            await LoginChallenge.deleteMany({ user: userId }, { session });

            if (directConversationIds.length) {
                await Message.deleteMany({ conversation: { $in: directConversationIds } }, { session });
                await Conversation.deleteMany({ _id: { $in: directConversationIds } }, { session });
            }

            if (groupConversationIds.length) {
                await Message.deleteMany({ conversation: { $in: groupConversationIds }, sender: userId }, { session });
                await Conversation.updateMany(
                    { _id: { $in: groupConversationIds } },
                    { $pull: { participants: userId, mutedBy: userId }, $set: { lastMessage: null } },
                    { session }
                );
                for (const conversationId of groupConversationIds) {
                    const latestMessage = await Message.findOne({
                        conversation: conversationId,
                        deletedAt: null
                    }).sort({ createdAt: -1 }).select('_id').session(session);
                    if (latestMessage) {
                        await Conversation.updateOne({ _id: conversationId }, { lastMessage: latestMessage._id }, { session });
                    }
                }
            }

            await User.deleteOne({ _id: userId }, { session });
        });
    } finally {
        await session.endSession();
    }

    const profileMediaIds = [user.profilePicturePublicId, user.coverImagePublicId].filter(Boolean);
    const uniqueContentMedia = [...new Map(contentMediaAssets.map((asset) => [asset.publicId, asset])).values()];
    const cleanupOperations = [
        ...profileMediaIds.map((publicId) => deleteImage(publicId)),
        ...uniqueContentMedia.map((asset) => deleteMedia(asset.publicId, asset.resourceType))
    ];
    const results = await Promise.allSettled(cleanupOperations);
    const cleanupWarning = results.some((result) => result.status === 'rejected');
    results.forEach((result) => {
        if (result.status === 'rejected') {
            console.error('❌ Account media cleanup failed:', result.reason.message);
        }
    });
    return { cleanupWarning };
}

module.exports = deleteAccountData;
