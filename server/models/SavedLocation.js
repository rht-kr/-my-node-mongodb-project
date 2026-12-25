const mongoose = require('mongoose');

const savedLocationSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    location: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true }
}, { timestamps: true });

savedLocationSchema.index({ user: 1, location: 1 }, { unique: true });

module.exports = mongoose.model('SavedLocation', savedLocationSchema);
