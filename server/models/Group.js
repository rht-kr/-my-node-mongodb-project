const mongoose = require('mongoose');

const groupSchema = new mongoose.Schema(
    {
        groupName: { type: String, required: true, trim: true, maxlength: 80 },
        groupImage: { type: String, default: '' },
        description: { type: String, default: '', maxlength: 300 },
        members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
        admins: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }]
    },
    { timestamps: true }
);

module.exports = mongoose.model('Group', groupSchema);
