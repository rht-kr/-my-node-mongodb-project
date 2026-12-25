const { AUTH_COOKIE_NAME } = require('./session');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const clientOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

function isAllowedClientOrigin(origin) {
    if (!origin) return false;
    const isLocalDevelopmentOrigin = process.env.NODE_ENV !== 'production'
        && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    return clientOrigins.includes(origin) || isLocalDevelopmentOrigin;
}

function getRequestOrigin(req) {
    const origin = req.get('origin');
    if (origin) return origin;

    const referer = req.get('referer');
    if (!referer) return null;
    try {
        return new URL(referer).origin;
    } catch (error) {
        return null;
    }
}

function createRequestOriginProtection(isAllowedOrigin = isAllowedClientOrigin) {
    return (req, res, next) => {
        if (SAFE_METHODS.has(req.method)) return next();

        const origin = getRequestOrigin(req);
        if (origin && !isAllowedOrigin(origin)) {
            return res.status(403).json({ message: 'Request origin is not allowed' });
        }

        const hasCookieSession = Boolean(req.cookies?.[AUTH_COOKIE_NAME]);
        const hasBearerToken = /^Bearer\s+\S+$/i.test(req.get('authorization') || '');
        if (!origin && hasCookieSession && !hasBearerToken) {
            return res.status(403).json({ message: 'Request origin is required for cookie-authenticated changes' });
        }

        return next();
    };
}

module.exports = {
    createRequestOriginProtection,
    isAllowedClientOrigin
};
