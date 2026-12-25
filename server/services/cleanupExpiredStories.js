const Story = require('../models/Story');
const archiveStory = require('./archiveStory');

async function cleanupExpiredStories() {
    const now = new Date();
    const expiredStories = await Story.find({
        expiresAt: { $lte: now },
        archivedAt: null
    })
        .select('_id user mediaUrl mediaPublicId mediaType text closeFriends createdAt')
        .limit(100);

    for (const story of expiredStories) {
        try {
            await archiveStory(story);
            await Story.updateOne({ _id: story._id, archivedAt: null }, { $set: { archivedAt: now } });
        } catch (error) {
            console.error('❌ Expired story archive failed:', error.message);
        }
    }
}

module.exports = cleanupExpiredStories;
