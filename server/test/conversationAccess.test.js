const test = require('node:test');
const assert = require('node:assert/strict');
const { isBlockedDirectConversation } = require('../utils/conversationAccess');

test('blocks access to direct conversations when either participant blocked the other', () => {
    const conversation = {
        type: 'direct',
        participants: ['user-a', 'user-b']
    };

    assert.equal(isBlockedDirectConversation(conversation, 'user-a', new Set(['user-b'])), true);
    assert.equal(isBlockedDirectConversation(conversation, 'user-b', new Set(['user-a'])), true);
    assert.equal(isBlockedDirectConversation(conversation, 'user-a', new Set()), false);
});

test('does not apply direct-message blocks to group conversations', () => {
    const conversation = {
        type: 'group',
        participants: ['user-a', 'user-b', 'user-c']
    };

    assert.equal(isBlockedDirectConversation(conversation, 'user-a', new Set(['user-b'])), false);
});
