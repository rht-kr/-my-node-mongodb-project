const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');

const originalEnvironment = process.env.NODE_ENV;
const smtpVariables = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS'];
const originalSmtpVariables = Object.fromEntries(
    smtpVariables.map((key) => [key, process.env[key]])
);

process.env.NODE_ENV = 'development';
smtpVariables.forEach((key) => delete process.env[key]);

const User = require('../models/User');
const LoginChallenge = require('../models/LoginChallenge');
const authRoutes = require('../routes/auth');

test('returns a local reset token without SMTP and accepts it without email configuration', async (t) => {
    const user = {
        _id: 'local-user-id',
        email: 'member@example.com',
        passwordResetToken: '',
        passwordResetExpires: null,
        sessionVersion: 4,
        async save() {
            return this;
        }
    };
    const originalFindOne = User.findOne;
    const originalDeleteMany = LoginChallenge.deleteMany;

    User.findOne = (filter) => {
        let result = null;
        if (filter.email === user.email) {
            result = user;
        } else if (
            filter.passwordResetToken === user.passwordResetToken
            && user.passwordResetExpires > filter.passwordResetExpires.$gt
        ) {
            result = user;
        }

        return {
            select: async () => result,
            then: (resolve, reject) => Promise.resolve(result).then(resolve, reject)
        };
    };
    LoginChallenge.deleteMany = async () => ({ deletedCount: 0 });

    t.after(() => {
        User.findOne = originalFindOne;
        LoginChallenge.deleteMany = originalDeleteMany;
        if (originalEnvironment === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = originalEnvironment;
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
    const post = (path, body) => fetch(`http://127.0.0.1:${address.port}/api/auth/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    const recoveryResponse = await post('forgot-password', { email: user.email });
    const recoveryBody = await recoveryResponse.json();
    assert.equal(recoveryResponse.status, 202);
    assert.equal(recoveryBody.localDevelopmentReset, true);
    assert.match(recoveryBody.resetToken, /^[a-f0-9]{64}$/);
    assert.equal(
        user.passwordResetToken,
        crypto.createHash('sha256').update(recoveryBody.resetToken).digest('hex')
    );
    assert.ok(user.passwordResetExpires > new Date());

    process.env.NODE_ENV = 'staging';
    const stagingRecoveryResponse = await post('forgot-password', { email: user.email });
    assert.equal(stagingRecoveryResponse.status, 503);

    process.env.NODE_ENV = 'production';
    const productionRecoveryResponse = await post('forgot-password', { email: user.email });
    assert.equal(productionRecoveryResponse.status, 503);

    const resetResponse = await post('reset-password', {
        resetToken: recoveryBody.resetToken,
        password: 'NewStrongPass2!',
        confirmPassword: 'NewStrongPass2!'
    });
    assert.equal(resetResponse.status, 200);
    assert.equal(user.password, 'NewStrongPass2!');
    assert.equal(user.passwordResetToken, '');
    assert.equal(user.passwordResetExpires, null);
    assert.equal(user.sessionVersion, 5);
});
