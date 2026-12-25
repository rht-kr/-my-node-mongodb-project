const nodemailer = require('nodemailer');

function isEmailConfigured() {
    return Boolean(
        process.env.SMTP_HOST
        && process.env.SMTP_PORT
        && process.env.SMTP_USER
        && process.env.SMTP_PASS
    );
}

function createEmailTransporter() {
    if (!isEmailConfigured()) {
        throw new Error('SMTP is not configured');
    }

    return nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT),
        secure: Number(process.env.SMTP_PORT) === 465,
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    });
}

module.exports = { createEmailTransporter, isEmailConfigured };
