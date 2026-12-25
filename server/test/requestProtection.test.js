const test = require('node:test');
const assert = require('node:assert/strict');
const { createRequestOriginProtection } = require('../utils/requestProtection');

function runMiddleware(middleware, { method = 'POST', headers = {}, cookies = {} } = {}) {
    let nextCalled = false;
    let response;
    const req = {
        method,
        cookies,
        get(name) {
            return headers[name.toLowerCase()];
        }
    };
    const res = {
        status(statusCode) {
            response = { statusCode };
            return this;
        },
        json(body) {
            response.body = body;
            return this;
        }
    };
    middleware(req, res, () => { nextCalled = true; });
    return { nextCalled, response };
}

test('allows state-changing requests from configured client origins', () => {
    const middleware = createRequestOriginProtection((origin) => origin === 'https://yuwa.example');
    const result = runMiddleware(middleware, {
        headers: { origin: 'https://yuwa.example' },
        cookies: { yuwa_session: 'session' }
    });

    assert.equal(result.nextCalled, true);
    assert.equal(result.response, undefined);
});

test('rejects state-changing requests from untrusted origins', () => {
    const middleware = createRequestOriginProtection(() => false);
    const result = runMiddleware(middleware, {
        headers: { origin: 'https://attacker.example' }
    });

    assert.equal(result.nextCalled, false);
    assert.equal(result.response.statusCode, 403);
});

test('uses the Referer origin when Origin is absent', () => {
    const middleware = createRequestOriginProtection((origin) => origin === 'https://yuwa.example');
    const result = runMiddleware(middleware, {
        headers: { referer: 'https://yuwa.example/settings' }
    });

    assert.equal(result.nextCalled, true);
});

test('requires an origin for cookie-authenticated state changes', () => {
    const middleware = createRequestOriginProtection(() => true);
    const result = runMiddleware(middleware, {
        cookies: { yuwa_session: 'session' }
    });

    assert.equal(result.nextCalled, false);
    assert.equal(result.response.statusCode, 403);
});

test('allows originless bearer clients and originless login requests', () => {
    const middleware = createRequestOriginProtection();
    const bearerResult = runMiddleware(middleware, {
        headers: { authorization: 'Bearer native-session' }
    });
    const loginResult = runMiddleware(middleware);

    assert.equal(bearerResult.nextCalled, true);
    assert.equal(loginResult.nextCalled, true);
});

test('does not apply origin checks to safe methods', () => {
    const middleware = createRequestOriginProtection(() => false);
    const result = runMiddleware(middleware, {
        method: 'GET',
        headers: { origin: 'https://attacker.example' },
        cookies: { yuwa_session: 'session' }
    });

    assert.equal(result.nextCalled, true);
});
