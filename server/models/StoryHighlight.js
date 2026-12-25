const mongoose = require('mongoose');

const storyHighlightSchema = new mongoose.Schema({
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 30 },
    stories: [{ type: mongoose.Schema.Types.ObjectId, ref: 'StoryArchive' }]
}, { timestamps: true });

storyHighlightSchema.index({ owner: 1, updatedAt: -1 });
module.exports = mongoose.model('StoryHighlight', storyHighlightSchema);
