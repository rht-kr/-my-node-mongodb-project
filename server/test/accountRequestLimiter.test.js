const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const createAccountRequestLimiter = require('../utils/accountRequestLimiter');

test('limits repeated requests per action without blocking a different action', async (t) => {
    const app = express();
    app.post('/signup', createAccountRequestLimiter(), (_req, res) => res.sendStatus(204));
    app.post('/login', createAccountRequestLimiter(), (_req, res) => res.sendStatus(204));

    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve, reject) => {
        server.once('listening', resolve);
        server.once('error', reject);
    });
    t.after(() => new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
    }));

    const address = server.address();
    const post = (path) => fetch(`http://127.0.0.1:${address.port}${path}`, { method: 'POST' });

    for (let attempt = 0; attempt < 10; attempt += 1) {
        assert.equal((await post('/signup')).status, 204);
    }
    assert.equal((await post('/signup')).status, 429);
    assert.equal((await post('/login')).status, 204);
});
