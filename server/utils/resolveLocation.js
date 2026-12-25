const mongoose = require('mongoose');
const Location = require('../models/Location');
const { escapeRegex } = require('./search');

async function resolveLocationId(locationId, locationName) {
    if (locationId) {
        if (!mongoose.isValidObjectId(locationId)) {
            const error = new Error('Location is invalid');
            error.statusCode = 400;
            throw error;
        }
        const exists = await Location.exists({ _id: locationId });
        if (!exists) {
            const error = new Error('Location not found');
            error.statusCode = 400;
            throw error;
        }
        return locationId;
    }

    const name = String(locationName || '').trim();
    if (!name) return null;
    if (name.length > 120) {
        const error = new Error('Location must be 120 characters or fewer');
        error.statusCode = 400;
        throw error;
    }

    const matcher = new RegExp(`^${escapeRegex(name)}$`, 'i');
    let location = await Location.findOne({ name: matcher });
    if (!location) location = await Location.create({ name });
    return location._id;
}

module.exports = resolveLocationId;
