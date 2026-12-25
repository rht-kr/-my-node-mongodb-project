const crypto = require('crypto');

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function encodeBase32(buffer) {
    let bits = 0;
    let value = 0;
    let output = '';

    for (const byte of buffer) {
        value = (value << 8) | byte;
        bits += 8;
        while (bits >= 5) {
            output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }

    if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
    return output;
}

function decodeBase32(value) {
    let bits = 0;
    let buffer = 0;
    const bytes = [];

    for (const character of value.toUpperCase().replace(/=+$/g, '').replace(/\s/g, '')) {
        const digit = BASE32_ALPHABET.indexOf(character);
        if (digit < 0) throw new Error('Invalid base32 secret');
        buffer = (buffer << 5) | digit;
        bits += 5;
        if (bits >= 8) {
            bytes.push((buffer >>> (bits - 8)) & 255);
            bits -= 8;
        }
    }

    return Buffer.from(bytes);
}

function generateTotpSecret() {
    return encodeBase32(crypto.randomBytes(20));
}

function generateTotp(secret, timestamp = Date.now()) {
    const counter = BigInt(Math.floor(timestamp / 30000));
    const message = Buffer.alloc(8);
    message.writeBigUInt64BE(counter);
    const digest = crypto.createHmac('sha1', decodeBase32(secret)).update(message).digest();
    const offset = digest[digest.length - 1] & 15;
    const value = (digest.readUInt32BE(offset) & 0x7fffffff) % 1000000;
    return String(value).padStart(6, '0');
}

function verifyTotp(secret, token, timestamp = Date.now(), window = 1) {
    if (!/^\d{6}$/.test(String(token))) return false;
    const supplied = Buffer.from(String(token));

    for (let offset = -window; offset <= window; offset += 1) {
        const expected = Buffer.from(generateTotp(secret, timestamp + (offset * 30000)));
        if (crypto.timingSafeEqual(supplied, expected)) return true;
    }

    return false;
}

function encryptTotpSecret(secret) {
    if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not configured');
    const key = crypto.createHash('sha256').update(`yuwa-totp:${process.env.JWT_SECRET}`).digest();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('hex')).join('.');
}

function decryptTotpSecret(value) {
    if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not configured');
    const [ivHex, tagHex, encryptedHex] = String(value).split('.');
    if (!ivHex || !tagHex || !encryptedHex) throw new Error('Invalid encrypted TOTP secret');
    const key = crypto.createHash('sha256').update(`yuwa-totp:${process.env.JWT_SECRET}`).digest();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    return Buffer.concat([
        decipher.update(Buffer.from(encryptedHex, 'hex')),
        decipher.final()
    ]).toString('utf8');
}

function hashRecoveryCode(code) {
    return crypto.createHash('sha256').update(String(code).trim().toUpperCase()).digest('hex');
}

function createRecoveryCodes(count = 8) {
    return Array.from({ length: count }, () => crypto.randomBytes(8).toString('hex').toUpperCase());
}

module.exports = {
    createRecoveryCodes,
    decryptTotpSecret,
    encryptTotpSecret,
    generateTotp,
    generateTotpSecret,
    hashRecoveryCode,
    verifyTotp
};
