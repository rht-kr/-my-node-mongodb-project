const test = require('node:test');
const assert = require('node:assert/strict');
const {
    decryptTotpSecret,
    encryptTotpSecret,
    generateTotp,
    generateTotpSecret,
    verifyTotp
} = require('../utils/totp');
const { validateProfile } = require('../utils/profileValidation');
const {
    getMediaResourceType,
    getOwnedMediaAsset,
    isSafeMediaUrl,
    isSupportedImage
} = require('../utils/mediaStorage');
const { escapeRegex } = require('../utils/search');
const jwt = require('jsonwebtoken');
const authMiddleware = require('../middleware/authMiddleware');

test('verifies RFC 6238 TOTP values and rejects invalid codes', () => {
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    assert.equal(generateTotp(secret, 59000), '287082');
    assert.equal(verifyTotp(secret, '287082', 59000), true);
    assert.equal(verifyTotp(secret, '287083', 59000), false);
    assert.equal(verifyTotp(secret, '1234567', 59000), false);
});

test('generates strong authenticator secrets and encrypts them at rest', (t) => {
    const previousSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-secret-for-totp-encryption';
    t.after(() => {
        if (previousSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = previousSecret;
    });

    const secret = generateTotpSecret();
    assert.match(secret, /^[A-Z2-7]{32}$/);
    const encrypted = encryptTotpSecret(secret);
    assert.notEqual(encrypted, secret);
    assert.equal(decryptTotpSecret(encrypted), secret);
});

test('validates profile fields and rejects unsafe media URLs', () => {
    const profile = {
        name: 'Yuwa Member',
        username: 'yuwa_member',
        bio: 'A short bio',
        website: 'https://example.com',
        profilePicture: 'https://cdn.example.com/profile.jpg',
        coverImage: ''
    };
    assert.equal(validateProfile(profile), null);
    assert.match(validateProfile({ ...profile, website: 'javascript:alert(1)' }), /HTTP or HTTPS/);
    assert.match(validateProfile({ ...profile, username: 'not valid' }), /Username/);
});

test('accepts only matching JPEG, PNG, and WebP upload signatures', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const webp = Buffer.from('RIFF0000WEBP');
    assert.equal(isSupportedImage({ mimetype: 'image/png', buffer: png, size: png.length }), true);
    assert.equal(isSupportedImage({ mimetype: 'image/jpeg', buffer: png, size: png.length }), false);
    assert.equal(isSupportedImage({ mimetype: 'image/webp', buffer: webp, size: webp.length }), true);
});

test('accepts only matching supported video signatures and HTTPS media URLs', () => {
    const mp4 = Buffer.from('0000ftypisom');
    const quickTime = Buffer.from('0000ftypqt  ');
    const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x00]);
    assert.equal(getMediaResourceType({ mimetype: 'video/mp4', buffer: mp4, size: mp4.length }), 'video');
    assert.equal(getMediaResourceType({ mimetype: 'video/quicktime', buffer: quickTime, size: quickTime.length }), 'video');
    assert.equal(getMediaResourceType({ mimetype: 'video/webm', buffer: webm, size: webm.length }), 'video');
    assert.equal(getMediaResourceType({ mimetype: 'video/mp4', buffer: webm, size: webm.length }), null);
    assert.equal(isSafeMediaUrl('https://cdn.example.com/media.jpg'), true);
    assert.equal(isSafeMediaUrl('http://cdn.example.com/media.jpg'), false);
    assert.equal(isSafeMediaUrl('data:image/jpeg;base64,abc'), false);
    assert.equal(isSafeMediaUrl(`https://cdn.example.com/${'a'.repeat(2040)}`), false);
});

test('extracts Cloudinary cleanup IDs only from the owner media folder', (t) => {
    const previousCloudName = process.env.CLOUDINARY_CLOUD_NAME;
    process.env.CLOUDINARY_CLOUD_NAME = 'yuwa-cloud';
    t.after(() => {
        if (previousCloudName === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
        else process.env.CLOUDINARY_CLOUD_NAME = previousCloudName;
    });

    const url = 'https://res.cloudinary.com/yuwa-cloud/image/upload/v123/yuwa/media/user-123/post.jpg';
    assert.deepEqual(getOwnedMediaAsset(url, 'user-123'), {
        publicId: 'yuwa/media/user-123/post',
        resourceType: 'image'
    });
    assert.equal(getOwnedMediaAsset(url, 'another-user'), null);
    assert.equal(getOwnedMediaAsset('https://cdn.example.com/post.jpg', 'user-123'), null);
});

test('escapes regex metacharacters in user-provided search text', () => {
    for (const query of ['C++', '[abc', 'a.b']) {
        const matcher = new RegExp(`^${escapeRegex(query)}$`, 'i');
        assert.equal(matcher.test(query), true);
        assert.equal(matcher.test(`${query}x`), false);
    }
});

test('rejects two-factor challenge tokens as authenticated sessions', async (t) => {
    const previousSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-secret-for-session-scope';
    t.after(() => {
        if (previousSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = previousSecret;
    });

    const token = jwt.sign({ userId: 'user-id', scope: '2fa_challenge' }, process.env.JWT_SECRET);
    const response = {
        statusCode: 0,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
    let passedToNext = false;
    await authMiddleware({ headers: { authorization: `Bearer ${token}` }, cookies: {} }, response, () => {
        passedToNext = true;
    });

    assert.equal(response.statusCode, 401);
    assert.equal(passedToNext, false);
});
