const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
    {
        conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true },
        sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        receiver: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        message: { type: String, trim: true, default: '' },
        messageType: { type: String, enum: ['text', 'image', 'video', 'document', 'voice', 'location'], default: 'text' },
        mediaUrl: { type: String, default: '' },
        mediaPublicId: { type: String, default: '' },
        seen: { type: Boolean, default: false },
        delivered: { type: Boolean, default: false },
        replyTo: { type: mongoose.Schema.Types.ObjectId, ref: 'Message', default: null },
        editedAt: { type: Date, default: null },
        deletedAt: { type: Date, default: null },
        reactions: [
            {
                user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
                emoji: { type: String, required: true, trim: true, maxlength: 16 },
                createdAt: { type: Date, default: Date.now }
            }
        ]
    },
    { timestamps: true }
);

messageSchema.index({ conversation: 1, createdAt: -1 });

module.exports = mongoose.model('Message', messageSchema);
