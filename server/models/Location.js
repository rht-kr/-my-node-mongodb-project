const mongoose = require('mongoose');

const locationSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 120 },
    city: { type: String, trim: true, default: '' },
    state: { type: String, trim: true, default: '' },
    country: { type: String, trim: true, default: '' },
    address: { type: String, trim: true, default: '' },
    latitude: { type: Number, min: -90, max: 90 },
    longitude: { type: Number, min: -180, max: 180 },
    placeId: { type: String, trim: true, default: '' }
}, { timestamps: true });

locationSchema.index({ name: 'text', city: 'text', state: 'text', address: 'text' });
locationSchema.index({ city: 1, state: 1 });

module.exports = mongoose.model('Location', locationSchema);
