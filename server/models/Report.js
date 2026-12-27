const mongoose = require('mongoose');

const reportSchema = new mongoose.Schema({
    reporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    post: { type: mongoose.Schema.Types.ObjectId, ref: 'Post' },
    reportedUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reason: { type: String, required: true, trim: true, maxlength: 240 },
    status: { type: String, enum: ['open', 'reviewed', 'resolved', 'dismissed', 'closed'], default: 'open' }
}, { timestamps: true });

module.exports = mongoose.model('Report', reportSchema);
