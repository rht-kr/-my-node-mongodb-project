const mongoose = require('mongoose');

const reelSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    video: { type: String, required: true },
    mediaPublicId: { type: String, default: '' },
    caption: { type: String, trim: true, default: '' },
    hashtags: [{ type: String, trim: true, lowercase: true }],
    location: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', default: null },
    likes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    views: { type: Number, default: 0 },
    allowRemix: { type: Boolean, default: true }
}, { timestamps: true });

reelSchema.index({ createdAt: -1 });
reelSchema.index({ hashtags: 1 });
module.exports = mongoose.model('Reel', reelSchema);
