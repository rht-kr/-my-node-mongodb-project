const mongoose = require('mongoose');

const storySchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    mediaUrl: { type: String, required: true },
    mediaPublicId: { type: String, default: '' },
    mediaType: { type: String, enum: ['photo', 'video', 'text'], default: 'photo' },
    text: { type: String, trim: true, default: '' },
    location: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', default: null },
    closeFriends: { type: Boolean, default: false },
    viewers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    expiresAt: { type: Date, required: true, index: true },
    archivedAt: { type: Date, default: null }
}, { timestamps: true });

storySchema.index({ user: 1, expiresAt: -1 });
module.exports = mongoose.model('Story', storySchema);
