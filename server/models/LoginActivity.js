const mongoose = require('mongoose');

const loginActivitySchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    ipAddress: { type: String, trim: true, maxlength: 64, default: '' },
    userAgent: { type: String, trim: true, maxlength: 512, default: '' }
}, {
    timestamps: { createdAt: true, updatedAt: false }
});

loginActivitySchema.index({ user: 1, createdAt: -1 });
loginActivitySchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

module.exports = mongoose.model('LoginActivity', loginActivitySchema);
