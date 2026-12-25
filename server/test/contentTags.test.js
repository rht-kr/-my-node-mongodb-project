const test = require('node:test');
const assert = require('node:assert/strict');
const { collectHashtags, normalizeHashtag } = require('../utils/contentTags');

test('normalizes hashtags and collects unique tags from captions and supplied values', () => {
    assert.equal(normalizeHashtag('#Yuwa'), 'yuwa');
    assert.equal(normalizeHashtag('not a tag'), '');
    assert.deepEqual(
        collectHashtags('A #Yuwa post about #community', ['#yuwa', 'travel']),
        ['yuwa', 'community', 'travel']
    );
});
