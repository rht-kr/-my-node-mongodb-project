const rateLimit = require('express-rate-limit');

function createAccountRequestLimiter() {
    return rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 10,
        standardHeaders: true,
        legacyHeaders: false,
        skip: (req) => {
            const origin = String(req.get('origin') || '');
            const localOrigin = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);
            const configuredOrigins = String(process.env.CLIENT_ORIGIN || '')
                .split(',')
                .map((item) => item.trim())
                .filter(Boolean);
            return process.env.YUWA_LOCAL_DEV === 'true'
                && origin
                && (localOrigin || configuredOrigins.includes(origin));
        },
        message: { message: 'Too many account requests. Please try again later.' }
    });
}

module.exports = createAccountRequestLimiter;
