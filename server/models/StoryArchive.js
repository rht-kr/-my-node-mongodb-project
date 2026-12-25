const mongoose = require('mongoose');

const storyArchiveSchema = new mongoose.Schema({
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    sourceStoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Story', required: true, unique: true },
    mediaUrl: { type: String, required: true },
    mediaPublicId: { type: String, default: '' },
    mediaType: { type: String, enum: ['photo', 'video', 'text'], default: 'photo' },
    text: { type: String, trim: true, default: '' },
    closeFriends: { type: Boolean, default: false },
    createdAt: { type: Date, required: true }
}, { timestamps: true });

storyArchiveSchema.index({ owner: 1, createdAt: -1 });
module.exports = mongoose.model('StoryArchive', storyArchiveSchema);
