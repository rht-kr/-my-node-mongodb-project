const mongoose = require('mongoose');

const reelSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    video: { type: String, required: true },
    mediaPublicId: { type: String, default: '' },
    caption: { type: String, trim: true, default: '' },
    hashtags: [{ type: String, trim: true, lowercase: true }],
    audioTitle: { type: String, trim: true, default: 'Original Audio', maxlength: 80 },
    audioArtist: { type: String, trim: true, default: '', maxlength: 80 },
    location: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', default: null },
    likes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    savedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    comments: [{
        user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        text: { type: String, required: true, trim: true, maxlength: 500 },
        createdAt: { type: Date, default: Date.now }
    }],
    views: { type: Number, default: 0 },
    allowRemix: { type: Boolean, default: true }
}, { timestamps: true });

reelSchema.index({ createdAt: -1 });
reelSchema.index({ hashtags: 1 });
module.exports = mongoose.model('Reel', reelSchema);
