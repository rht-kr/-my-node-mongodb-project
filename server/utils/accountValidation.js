const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const usernamePattern = /^[a-z0-9_]{3,24}$/;

function validatePassword(password) {
    if (typeof password !== 'string' || password.length < 8) {
        return 'Password must be at least 8 characters long';
    }
    if (Buffer.byteLength(password, 'utf8') > 72) {
        return 'Password must be 72 bytes or fewer';
    }
    if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
        return 'Password must include an uppercase letter, a lowercase letter, a number, and a symbol';
    }
    return null;
}

function validateSignup({ fullName, username, email, password, confirmPassword }) {
    if (![fullName, username, email, password, confirmPassword].every((value) => typeof value === 'string' && value.trim())) {
        return 'Full name, username, email, password, and password confirmation are required';
    }
    if (fullName.trim().length > 80) {
        return 'Full name must be 80 characters or fewer';
    }
    if (!usernamePattern.test(username.trim().toLowerCase())) {
        return 'Username must be 3-24 characters and contain only letters, numbers, or underscores';
    }
    if (!emailPattern.test(email.trim())) {
        return 'Please provide a valid email address';
    }
    const passwordError = validatePassword(password);
    if (passwordError) return passwordError;
    if (password !== confirmPassword) {
        return 'Passwords do not match';
    }
    return null;
}

module.exports = { validatePassword, validateSignup };
