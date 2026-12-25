const test = require('node:test');
const assert = require('node:assert/strict');
const resolveLocationId = require('../utils/resolveLocation');

test('does not create a place when no location is supplied', async () => {
    assert.equal(await resolveLocationId(null, ''), null);
});

test('rejects invalid location IDs before querying storage', async () => {
    await assert.rejects(
        resolveLocationId('not-an-object-id', ''),
        (error) => error.statusCode === 400 && error.message === 'Location is invalid'
    );
});

test('rejects place names that exceed the supported length', async () => {
    await assert.rejects(
        resolveLocationId(null, 'x'.repeat(121)),
        (error) => error.statusCode === 400 && error.message === 'Location must be 120 characters or fewer'
    );
});
