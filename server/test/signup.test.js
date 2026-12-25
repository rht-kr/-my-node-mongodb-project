const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');

const originalEnvironment = process.env.NODE_ENV;
const originalJwtSecret = process.env.JWT_SECRET;
const smtpVariables = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS'];
const originalSmtpVariables = Object.fromEntries(
    smtpVariables.map((key) => [key, process.env[key]])
);

process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = 'test-secret-for-local-signup';
smtpVariables.forEach((key) => delete process.env[key]);

const User = require('../models/User');
const LoginActivity = require('../models/LoginActivity');
const authRoutes = require('../routes/auth');

test('auto-verifies and starts a session for local signup without SMTP', async (t) => {
    const savedUsers = [];
    const loginActivities = [];
    const originalSave = User.prototype.save;
    const originalFindOne = User.findOne;
    const originalCreateLoginActivity = LoginActivity.create;

    User.prototype.save = async function saveUser() {
        savedUsers.push(this);
        return this;
    };
    User.findOne = () => ({ select: async () => null });
    LoginActivity.create = async (activity) => {
        loginActivities.push(activity);
        return activity;
    };

    t.after(async () => {
        User.prototype.save = originalSave;
        User.findOne = originalFindOne;
        LoginActivity.create = originalCreateLoginActivity;
        if (originalEnvironment === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = originalEnvironment;
        if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = originalJwtSecret;
        smtpVariables.forEach((key) => {
            if (originalSmtpVariables[key] === undefined) delete process.env[key];
            else process.env[key] = originalSmtpVariables[key];
        });
    });

    const app = express();
    app.use(express.json());
    app.use('/api/auth', authRoutes);
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve, reject) => {
        server.once('listening', resolve);
        server.once('error', reject);
    });
    t.after(() => new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
    }));

    const address = server.address();
    const signup = (username) => fetch(`http://127.0.0.1:${address.port}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            fullName: 'Yuwa Member',
            username,
            email: `${username}@example.com`,
            password: 'SafePass1!',
            confirmPassword: 'SafePass1!'
        })
    });

    const response = await signup('local_member');
    const body = await response.json();
    assert.equal(response.status, 201);
    assert.equal(body.user.emailVerified, true);
    assert.equal(body.user.username, 'local_member');
    assert.equal(savedUsers.length, 1);
    assert.equal(savedUsers[0].emailVerificationToken, '');
    assert.equal(savedUsers[0].emailVerificationExpires, null);
    assert.equal(loginActivities.length, 1);

    const sessionCookie = response.headers.get('set-cookie');
    assert.match(sessionCookie, /yuwa_session=/);
    assert.match(sessionCookie, /HttpOnly/i);
    const sessionToken = sessionCookie.match(/yuwa_session=([^;]+)/)[1];
    const session = jwt.verify(sessionToken, process.env.JWT_SECRET);
    assert.equal(session.userId, String(savedUsers[0]._id));
    assert.equal(session.scope, 'session');

    process.env.NODE_ENV = 'staging';
    const stagingResponse = await signup('staging_member');
    assert.equal(stagingResponse.status, 503);
    assert.equal(savedUsers.length, 1);

    process.env.NODE_ENV = 'production';
    const productionResponse = await signup('production_member');
    assert.equal(productionResponse.status, 503);
    assert.equal(savedUsers.length, 1);
});
