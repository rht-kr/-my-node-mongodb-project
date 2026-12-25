const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const { AUTH_COOKIE_NAME } = require('../utils/session');

const authMiddleware = async (req, res, next) => {
    let decoded;
    try {
        const authHeader = req.headers.authorization;
        const bearerToken = authHeader?.match(/^Bearer\s+(.+)$/i)?.[1];
        const token = req.cookies?.[AUTH_COOKIE_NAME] || bearerToken;
        if (!token) {
            return res.status(401).json({
                message: 'Authorization token is required'
            });
        }
        decoded = jwt.verify(token, process.env.JWT_SECRET);
        if (!decoded.userId || (decoded.scope && decoded.scope !== 'session')) {
            return res.status(401).json({ message: 'Invalid or expired token' });
        }
    } catch (error) {
        return res.status(401).json({
            message: 'Invalid or expired token'
        });
    }

    if (!mongoose.isValidObjectId(decoded.userId)) {
        return res.status(401).json({ message: 'Invalid or expired token' });
    }

    const user = await User.findById(decoded.userId).select('+sessionVersion');
    if (!user || Number(decoded.sessionVersion || 0) !== Number(user.sessionVersion || 0)) {
        return res.status(401).json({ message: 'Invalid or expired token' });
    }

    req.user = decoded;
    return next();
};

module.exports = authMiddleware;