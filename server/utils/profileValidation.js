const usernamePattern = /^[a-z0-9_]{3,24}$/;

function isHttpUrl(value) {
    if (!value) return true;
    try {
        const url = new URL(value);
        return url.protocol === 'https:' || url.protocol === 'http:';
    } catch (error) {
        return false;
    }
}

function validateProfile(updates) {
    if (typeof updates.name !== 'string' || !updates.name.trim()) {
        return 'Display name is required';
    }
    if (updates.name.trim().length > 80) {
        return 'Display name must be 80 characters or fewer';
    }
    if (typeof updates.username !== 'string' || !usernamePattern.test(updates.username.trim().toLowerCase())) {
        return 'Username must be 3-24 characters and contain only letters, numbers, or underscores';
    }
    if (typeof updates.bio !== 'string' || updates.bio.length > 160) {
        return 'Bio must be 160 characters or fewer';
    }
    if (typeof updates.website !== 'string' || updates.website.length > 200 || !isHttpUrl(updates.website.trim())) {
        return 'Website must be a valid HTTP or HTTPS URL of 200 characters or fewer';
    }
    if (typeof updates.profilePicture !== 'string' || updates.profilePicture.length > 2048 || !isHttpUrl(updates.profilePicture.trim())) {
        return 'Profile picture must be a valid HTTP or HTTPS URL';
    }
    if (typeof updates.coverImage !== 'string' || updates.coverImage.length > 2048 || !isHttpUrl(updates.coverImage.trim())) {
        return 'Cover image must be a valid HTTP or HTTPS URL';
    }
    return null;
}

module.exports = { validateProfile };
