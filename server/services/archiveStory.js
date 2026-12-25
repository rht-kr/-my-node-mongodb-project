const StoryArchive = require('../models/StoryArchive');
const { getOwnedMediaAsset } = require('../utils/mediaStorage');

function archiveStory(story) {
    const owner = story.user || story.owner;
    const sourceStoryId = story.sourceStoryId || story._id;
    const storedMedia = story.mediaPublicId
        ? null
        : getOwnedMediaAsset(story.mediaUrl, owner);

    return StoryArchive.findOneAndUpdate(
        { sourceStoryId },
        {
            $setOnInsert: {
                owner,
                sourceStoryId,
                mediaUrl: story.mediaUrl,
                mediaPublicId: story.mediaPublicId || storedMedia?.publicId || '',
                mediaType: story.mediaType,
                text: story.text || '',
                closeFriends: Boolean(story.closeFriends),
                createdAt: story.createdAt || new Date()
            }
        },
        { new: true, upsert: true, setDefaultsOnInsert: true }
    );
}

module.exports = archiveStory;
