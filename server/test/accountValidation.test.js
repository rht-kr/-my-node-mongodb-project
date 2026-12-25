const test = require('node:test');
const assert = require('node:assert/strict');
const { validatePassword, validateSignup } = require('../utils/accountValidation');

const validSignup = {
    fullName: 'Yuwa Member',
    username: 'yuwa_member',
    email: 'member@example.com',
    password: 'StrongPass1!',
    confirmPassword: 'StrongPass1!'
};

test('accepts a complete signup with a strong password', () => {
    assert.equal(validateSignup(validSignup), null);
});

test('requires a valid username and email', () => {
    assert.match(validateSignup({ ...validSignup, username: 'x' }), /Username/);
    assert.match(validateSignup({ ...validSignup, email: 'not-an-email' }), /valid email/);
});

test('rejects weak passwords and mismatched confirmations', () => {
    assert.match(validatePassword('short'), /at least 8 characters/);
    assert.match(validatePassword('alllowercase1!'), /uppercase/);
    assert.match(validateSignup({ ...validSignup, confirmPassword: 'Different1!' }), /do not match/);
});

test('rejects passwords that exceed bcrypt input capacity', () => {
    assert.match(validatePassword(`Aa1!${'é'.repeat(35)}`), /72 bytes or fewer/);
});
