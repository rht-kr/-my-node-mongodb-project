const AUTH_COOKIE_NAME = 'yuwa_session';
const cookieSameSite = process.env.AUTH_COOKIE_SAME_SITE || 'lax';
const secureCookie = process.env.NODE_ENV === 'production' || cookieSameSite === 'none';

const sessionCookieOptions = {
    httpOnly: true,
    secure: secureCookie,
    sameSite: cookieSameSite,
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000
};

const clearSessionCookieOptions = { ...sessionCookieOptions };
delete clearSessionCookieOptions.maxAge;

module.exports = {
    AUTH_COOKIE_NAME,
    sessionCookieOptions,
    clearSessionCookieOptions
};
