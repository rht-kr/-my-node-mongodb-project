const cloudinary = require('cloudinary').v2;

function isMediaStorageConfigured() {
    return Boolean(
        process.env.CLOUDINARY_CLOUD_NAME
        && process.env.CLOUDINARY_API_KEY
        && process.env.CLOUDINARY_API_SECRET
    );
}

function configureMediaStorage() {
    if (!isMediaStorageConfigured()) {
        throw new Error('Cloudinary is not configured');
    }
    cloudinary.config({
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET,
        secure: true
    });
}

function isSupportedImage(file) {
    if (!file || file.size === 0) return false;
    const bytes = file.buffer;
    const isJpeg = file.mimetype === 'image/jpeg'
        && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const isPng = file.mimetype === 'image/png'
        && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isWebp = file.mimetype === 'image/webp'
        && bytes.toString('ascii', 0, 4) === 'RIFF'
        && bytes.toString('ascii', 8, 12) === 'WEBP';
    return isJpeg || isPng || isWebp;
}

function getMediaResourceType(file) {
    if (isSupportedImage(file)) return 'image';
    if (!file || !file.buffer || file.size === 0) return null;

    const bytes = file.buffer;
    const isMp4 = file.mimetype === 'video/mp4'
        && bytes.length >= 12 && bytes.toString('ascii', 4, 8) === 'ftyp';
    const isQuickTime = file.mimetype === 'video/quicktime'
        && bytes.length >= 12 && bytes.toString('ascii', 4, 8) === 'ftyp'
        && bytes.toString('ascii', 8, 12) === 'qt  ';
    const isWebm = file.mimetype === 'video/webm'
        && bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    return isMp4 || isQuickTime || isWebm ? 'video' : null;
}

function isSupportedAudio(file) {
    if (!file || !file.buffer || file.size === 0) return false;
    const bytes = file.buffer;
    const isWebm = file.mimetype === 'audio/webm'
        && bytes.length >= 4 && bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    const isOgg = file.mimetype === 'audio/ogg'
        && bytes.length >= 4 && bytes.toString('ascii', 0, 4) === 'OggS';
    const isMpeg = file.mimetype === 'audio/mpeg'
        && bytes.length >= 3
        && (bytes.toString('ascii', 0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0));
    const isMp4Audio = (file.mimetype === 'audio/mp4' || file.mimetype === 'audio/x-m4a')
        && bytes.length >= 12 && bytes.toString('ascii', 4, 8) === 'ftyp';
    const isWav = (file.mimetype === 'audio/wav' || file.mimetype === 'audio/x-wav')
        && bytes.length >= 12
        && bytes.toString('ascii', 0, 4) === 'RIFF'
        && bytes.toString('ascii', 8, 12) === 'WAVE';
    return isWebm || isOgg || isMpeg || isMp4Audio || isWav;
}

function getMediaCategory(file) {
    const resourceType = getMediaResourceType(file);
    if (resourceType) return resourceType;
    if (isSupportedAudio(file)) return 'audio';
    return null;
}

function isSafeMediaUrl(value) {
    if (typeof value !== 'string' || value.length > 2048 || value.trim() !== value) return false;
    try {
        return new URL(value).protocol === 'https:';
    } catch {
        return false;
    }
}

function getOwnedMediaAsset(url, userId) {
    if (!isSafeMediaUrl(url) || !userId || !process.env.CLOUDINARY_CLOUD_NAME) return null;
    try {
        const parsed = new URL(url);
        const segments = parsed.pathname.split('/').filter(Boolean);
        if (parsed.hostname !== 'res.cloudinary.com'
            || segments[0] !== process.env.CLOUDINARY_CLOUD_NAME
            || !['image', 'video'].includes(segments[1])
            || segments[2] !== 'upload') {
            return null;
        }

        const versionIndex = segments.findIndex((segment, index) => index > 2 && /^v\d+$/.test(segment));
        if (versionIndex < 0) return null;
        const encodedPublicId = segments.slice(versionIndex + 1).join('/');
        const publicId = decodeURIComponent(encodedPublicId).replace(/\.[^/.]+$/, '');
        if (!publicId.startsWith(`yuwa/media/${userId}/`) || publicId.includes('..')) return null;
        return { publicId, resourceType: segments[1] };
    } catch {
        return null;
    }
}

function uploadImage(buffer, options) {
    configureMediaStorage();
    return new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream({
            folder: options.folder,
            public_id: options.publicId,
            resource_type: 'image',
            overwrite: false,
            transformation: [{ quality: 'auto', fetch_format: 'auto' }]
        }, (error, result) => {
            if (error) return reject(error);
            if (!result?.secure_url || !result.public_id) {
                return reject(new Error('Cloudinary did not return an image URL'));
            }
            return resolve(result);
        });
        stream.end(buffer);
    });
}

function uploadMedia(buffer, options) {
    configureMediaStorage();
    return new Promise((resolve, reject) => {
        const uploadOptions = {
            folder: options.folder,
            resource_type: options.resourceType,
            overwrite: false
        };
        if (options.resourceType === 'image') {
            uploadOptions.transformation = [{ quality: 'auto', fetch_format: 'auto' }];
        }

        const stream = cloudinary.uploader.upload_stream(uploadOptions, (error, result) => {
            if (error) return reject(error);
            if (!result?.secure_url || !result.public_id) {
                return reject(new Error('Cloudinary did not return a media URL'));
            }
            return resolve(result);
        });
        stream.end(buffer);
    });
}

async function deleteImage(publicId) {
    if (!publicId) return;
    configureMediaStorage();
    const result = await cloudinary.uploader.destroy(publicId, { invalidate: true, resource_type: 'image' });
    if (result.result !== 'ok' && result.result !== 'not found') {
        throw new Error('Cloudinary image cleanup failed');
    }
}

async function deleteMedia(publicId, resourceType) {
    if (!publicId) return;
    if (!['image', 'video'].includes(resourceType)) {
        throw new Error('Unsupported media resource type');
    }
    configureMediaStorage();
    const result = await cloudinary.uploader.destroy(publicId, { invalidate: true, resource_type: resourceType });
    if (result.result !== 'ok' && result.result !== 'not found') {
        throw new Error('Cloudinary media cleanup failed');
    }
}

module.exports = {
    deleteMedia,
    deleteImage,
    getMediaCategory,
    getOwnedMediaAsset,
    getMediaResourceType,
    isMediaStorageConfigured,
    isSafeMediaUrl,
    isSupportedAudio,
    isSupportedImage,
    uploadImage,
    uploadMedia
};
