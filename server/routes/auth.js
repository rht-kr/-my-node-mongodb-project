const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../models/User');
const LoginActivity = require('../models/LoginActivity');
const LoginChallenge = require('../models/LoginChallenge');
const authMiddleware = require('../middleware/authMiddleware');
const { validatePassword, validateSignup } = require('../utils/accountValidation');
const createAccountRequestLimiter = require('../utils/accountRequestLimiter');
const rateLimit = require('express-rate-limit');
const { createEmailTransporter, isEmailConfigured } = require('../utils/email');
const {
  createRecoveryCodes,
  decryptTotpSecret,
  encryptTotpSecret,
  generateTotpSecret,
  hashRecoveryCode,
  verifyTotp
} = require('../utils/totp');
const {
  AUTH_COOKIE_NAME,
  sessionCookieOptions,
  clearSessionCookieOptions
} = require('../utils/session');

const router = express.Router();
router.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many authentication requests. Please try again later.' }
}));
const signupLimiter = createAccountRequestLimiter();
const loginLimiter = createAccountRequestLimiter();
const passwordRecoveryLimiter = createAccountRequestLimiter();
const emailVerificationLimiter = createAccountRequestLimiter();
const twoFactorLimiter = createAccountRequestLimiter();

function publicUser(user) {
  return {
    id: user._id,
    name: user.name,
    username: user.username,
    email: user.email,
    emailVerified: user.emailVerified,
    twoFactorEnabled: user.twoFactorEnabled,
    profilePicture: user.profilePicture,
    coverImage: user.coverImage,
    bio: user.bio,
    website: user.website,
    isPrivate: user.isPrivate,
    isVerified: user.isVerified,
    role: user.role || 'user',
    followersCount: user.followers?.length || 0,
    followingCount: user.following?.length || 0
  };
}

function createSession(user) {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is not configured');
  }
  return jwt.sign({
    userId: user._id,
    email: user.email,
    scope: 'session',
    sessionVersion: user.sessionVersion || 0
  }, process.env.JWT_SECRET, { expiresIn: '7d' });
}

function createVerificationToken() {
  return crypto.randomBytes(32).toString('hex');
}

async function sendVerificationEmail(user, token) {
  const transporter = createEmailTransporter();
  await transporter.sendMail({
    from: process.env.EMAIL_FROM || process.env.SMTP_USER,
    to: user.email,
    subject: 'Verify your Yuwa email address',
    text: `Your Yuwa email verification code is ${token}. It expires in 30 minutes.`
  });
}

async function recordLoginActivity(req, userId) {
  await LoginActivity.create({
    user: userId,
    ipAddress: String(req.ip || '').slice(0, 64),
    userAgent: String(req.get('user-agent') || '').slice(0, 512)
  });
}

function safeEqual(first, second) {
  const firstBuffer = Buffer.from(String(first));
  const secondBuffer = Buffer.from(String(second));
  return firstBuffer.length === secondBuffer.length && crypto.timingSafeEqual(firstBuffer, secondBuffer);
}

function setSessionCookie(res, user) {
  res.cookie(AUTH_COOKIE_NAME, createSession(user), sessionCookieOptions);
}

function isLocalDevelopment(req) {
  const hostname = String(req.hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  const developmentMode = !process.env.NODE_ENV || process.env.NODE_ENV === 'development';
  return developmentMode && ['localhost', '127.0.0.1', '::1'].includes(hostname);
}

// REQUEST PASSWORD RESET
router.post('/forgot-password', passwordRecoveryLimiter, async (req, res) => {
  try {
    const normalizedEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!normalizedEmail) {
      return res.status(400).json({ message: 'Email is required' });
    }
    const emailConfigured = isEmailConfigured();
    const localDevelopmentReset = isLocalDevelopment(req) && !emailConfigured;
    if (!emailConfigured && !localDevelopmentReset) {
      return res.status(503).json({ message: 'Password recovery is not configured. Contact support.' });
    }

    const user = await User.findOne({ email: normalizedEmail });
    let resetToken;
    if (user) {
      resetToken = crypto.randomBytes(32).toString('hex');
      user.passwordResetToken = crypto.createHash('sha256').update(resetToken).digest('hex');
      user.passwordResetExpires = new Date(Date.now() + (15 * 60 * 1000));
      await user.save();

      if (!localDevelopmentReset) {
        try {
          await createEmailTransporter().sendMail({
            from: process.env.EMAIL_FROM || process.env.SMTP_USER,
            to: user.email,
            subject: 'Your Yuwa password reset code',
            text: `Your Yuwa password reset code is ${resetToken}. It expires in 15 minutes.`
          });
        } catch (error) {
          user.passwordResetToken = '';
          user.passwordResetExpires = null;
          await user.save();
          console.error('❌ Password reset email delivery failed:', error.message);
          return res.status(503).json({ message: 'Password recovery email could not be sent. Please try again later.' });
        }
      }
    }

    const response = {
      message: localDevelopmentReset
        ? 'If an account exists for this email, a local reset code is available.'
        : 'If an account exists for this email, a reset code has been sent.'
    };
    if (localDevelopmentReset && user) {
      response.resetToken = resetToken;
      response.localDevelopmentReset = true;
    }
    return res.status(202).json(response);
  } catch (error) {
    console.error('❌ Forgot password error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// RESET PASSWORD
router.post('/reset-password', passwordRecoveryLimiter, async (req, res) => {
  try {
    const { resetToken, password, confirmPassword } = req.body || {};
    if (!resetToken || !password || !confirmPassword) {
      return res.status(400).json({ message: 'Reset code and both password fields are required' });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ message: 'Passwords do not match' });
    }
    const passwordError = validatePassword(password);
    if (passwordError) return res.status(400).json({ message: passwordError });

    const tokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
    const user = await User.findOne({
      passwordResetToken: tokenHash,
      passwordResetExpires: { $gt: new Date() }
    }).select('+sessionVersion');
    if (!user) {
      return res.status(400).json({ message: 'Reset code is invalid or expired' });
    }

    user.password = password;
    user.passwordResetToken = '';
    user.passwordResetExpires = null;
    user.sessionVersion += 1;
    await user.save();
    await LoginChallenge.deleteMany({ user: user._id });
    req.app.get('io')?.in(`user:${user._id}`).disconnectSockets(true);
    res.json({ message: 'Password updated. You can now log in.' });
  } catch (error) {
    console.error('❌ Reset password error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

router.post('/verify-email', emailVerificationLimiter, async (req, res) => {
  try {
    const token = String(req.body?.token || '').trim();
    if (!/^[a-f0-9]{64}$/i.test(token)) return res.status(400).json({ message: 'A valid email verification code is required' });
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const user = await User.findOne({
      emailVerificationToken: tokenHash,
      emailVerificationExpires: { $gt: new Date() },
      emailVerified: false
    });
    if (!user) return res.status(400).json({ message: 'Verification code is invalid or expired' });

    user.emailVerified = true;
    user.emailVerificationToken = '';
    user.emailVerificationExpires = null;
    await user.save();
    await recordLoginActivity(req, user._id);
    setSessionCookie(res, user);
    return res.json({ message: 'Email verified successfully', user: publicUser(user) });
  } catch (error) {
    console.error('❌ Email verification error:', error);
    return res.status(500).json({ message: 'Unable to verify email right now' });
  }
});

router.post('/resend-verification', emailVerificationLimiter, async (req, res) => {
  try {
    const normalizedEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!normalizedEmail) return res.status(400).json({ message: 'Email is required' });
    if (!isEmailConfigured()) {
      return res.status(503).json({ message: 'Email verification is not configured. Contact support.' });
    }

    const user = await User.findOne({ email: normalizedEmail });
    if (user && !user.emailVerified) {
      const token = createVerificationToken();
      user.emailVerificationToken = crypto.createHash('sha256').update(token).digest('hex');
      user.emailVerificationExpires = new Date(Date.now() + (30 * 60 * 1000));
      await user.save();
      await sendVerificationEmail(user, token);
    }
    return res.status(202).json({ message: 'If your account needs verification, a new code has been sent.' });
  } catch (error) {
    console.error('❌ Verification email error:', error);
    return res.status(503).json({ message: 'Verification email could not be sent. Please try again later.' });
  }
});

// =========================
// SIGNUP
// =========================
router.post('/signup', signupLimiter, async (req, res) => {
  try {
    const { fullName, name, username, email, password, confirmPassword } = req.body || {};
    const normalizedName = typeof fullName === 'string' ? fullName : name;
    const validationError = validateSignup({
      fullName: normalizedName,
      username,
      email,
      password,
      confirmPassword
    });
    if (validationError) return res.status(400).json({ message: validationError });
    if (!process.env.JWT_SECRET) {
      return res.status(500).json({ message: 'JWT configuration error' });
    }
    const emailConfigured = isEmailConfigured();
    const autoVerifySignup = isLocalDevelopment(req) && !emailConfigured;
    if (!emailConfigured && !autoVerifySignup) {
      return res.status(503).json({ message: 'Signup requires email verification. Configure SMTP before creating accounts.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedUsername = username.trim().toLowerCase();
    const existingUser = await User.findOne({
      $or: [{ email: normalizedEmail }, { username: normalizedUsername }]
    }).select('email username');
    if (existingUser?.email === normalizedEmail) {
      return res.status(409).json({ message: 'An account with this email already exists' });
    }
    if (existingUser?.username === normalizedUsername) {
      return res.status(409).json({ message: 'This username is already taken' });
    }

    const user = new User({
      name: normalizedName.trim(),
      username: normalizedUsername,
      email: normalizedEmail,
      password,
      emailVerified: autoVerifySignup
    });
    let verificationToken;
    if (!autoVerifySignup) {
      verificationToken = createVerificationToken();
      user.emailVerificationToken = crypto.createHash('sha256').update(verificationToken).digest('hex');
      user.emailVerificationExpires = new Date(Date.now() + (30 * 60 * 1000));
    }
    await user.save();

    if (autoVerifySignup) {
      await recordLoginActivity(req, user._id);
      setSessionCookie(res, user);
      return res.status(201).json({
        message: 'Account created successfully',
        user: publicUser(user)
      });
    }

    try {
      await sendVerificationEmail(user, verificationToken);
    } catch (error) {
      console.error('❌ Verification email delivery failed:', error.message);
      return res.status(503).json({
        message: 'Account created, but the verification email could not be sent. Request a new code to continue.',
        verificationRequired: true,
        email: user.email
      });
    }
    return res.status(202).json({
      message: 'Check your email for a verification code to finish creating your account.',
      verificationRequired: true,
      email: user.email
    });
  } catch (error) {
    console.error('❌ Signup error:', error);
    if (error.code === 11000) {
      const field = error.keyPattern?.username ? 'username' : 'email';
      return res.status(409).json({
        message: field === 'username' ? 'This username is already taken' : 'An account with this email already exists'
      });
    }
    res.status(500).json({
      message: 'Server error'
    });
  }
});

// =========================
// LOGIN
// =========================
router.post('/login', loginLimiter, async (req, res) => {
  try {
    const { identifier, username, email, password } = req.body || {};
    const loginIdentifier = String(identifier || username || email || '').trim().toLowerCase();
    if (!loginIdentifier || typeof password !== 'string' || !password) {
      return res.status(400).json({ message: 'Username or email and password are required' });
    }
    if (!process.env.JWT_SECRET) {
      return res.status(500).json({ message: 'JWT configuration error' });
    }

    const user = await User.findOne({
      $or: [{ email: loginIdentifier }, { username: loginIdentifier }]
    }).select('+password +sessionVersion');

    if (!user) {
      return res.status(401).json({
        message: 'Invalid email or password'
      });
    }

    const isPasswordCorrect = await bcrypt.compare(
      password,
      user.password
    );

    if (!isPasswordCorrect) {
      return res.status(401).json({
        message: 'Invalid email or password'
      });
    }

    if (user.emailVerified === false) {
      return res.status(403).json({
        message: 'Verify your email address before signing in',
        verificationRequired: true,
        email: user.email
      });
    }

    if (user.twoFactorEnabled) {
      const challengeId = crypto.randomUUID();
      const expiresAt = new Date(Date.now() + (5 * 60 * 1000));
      const challengeToken = jwt.sign(
        { userId: user._id, scope: '2fa_challenge', jti: challengeId, sessionVersion: user.sessionVersion || 0 },
        process.env.JWT_SECRET,
        { expiresIn: '5m' }
      );
      await LoginChallenge.create({ user: user._id, jti: challengeId, expiresAt });
      return res.status(202).json({ message: 'Two-factor verification is required', twoFactorRequired: true, challengeToken });
    }

    await recordLoginActivity(req, user._id);
    setSessionCookie(res, user);
    return res.json({
      message: 'Login successful',
      user: publicUser(user)
    });
  } catch (error) {
    console.error('❌ Login error:', error);
    res.status(500).json({
      message: 'Server error'
    });
  }
});

router.post('/login/verify-2fa', loginLimiter, async (req, res) => {
  try {
    const challengeToken = String(req.body?.challengeToken || '');
    const code = String(req.body?.code || '').trim();
    const recoveryCode = String(req.body?.recoveryCode || '').trim();
    if (!challengeToken || (!code && !recoveryCode)) {
      return res.status(400).json({ message: 'Challenge token and authenticator or recovery code are required' });
    }

    const challenge = jwt.verify(challengeToken, process.env.JWT_SECRET);
    if (challenge.scope !== '2fa_challenge' || !challenge.userId) {
      return res.status(401).json({ message: 'Invalid or expired two-factor challenge' });
    }

    const user = await User.findById(challenge.userId).select('+totpSecret +recoveryCodes +sessionVersion');
    if (!challenge.jti || !user || !user.twoFactorEnabled || user.emailVerified === false
      || Number(challenge.sessionVersion || 0) !== Number(user.sessionVersion || 0)) {
      return res.status(401).json({ message: 'Invalid or expired two-factor challenge' });
    }

    let verified = false;
    let recoveryHash = '';
    if (recoveryCode) {
      recoveryHash = hashRecoveryCode(recoveryCode);
      const index = user.recoveryCodes.findIndex((storedHash) => safeEqual(storedHash, recoveryHash));
      verified = index >= 0;
    } else if (user.totpSecret) {
      verified = verifyTotp(decryptTotpSecret(user.totpSecret), code);
    }
    if (!verified) return res.status(401).json({ message: 'Invalid two-factor code' });

    const challengeUse = await LoginChallenge.findOneAndUpdate({
      jti: challenge.jti,
      user: user._id,
      expiresAt: { $gt: new Date() },
      usedAt: null
    }, { usedAt: new Date() }, { new: true });
    if (!challengeUse) return res.status(401).json({ message: 'Invalid or expired two-factor challenge' });

    if (recoveryHash) {
      const recoveryUse = await User.updateOne(
        { _id: user._id, recoveryCodes: recoveryHash },
        { $pull: { recoveryCodes: recoveryHash } }
      );
      if (recoveryUse.modifiedCount !== 1) {
        return res.status(401).json({ message: 'Invalid two-factor code' });
      }
    }

    await recordLoginActivity(req, user._id);
    setSessionCookie(res, user);
    return res.json({ message: 'Login successful', user: publicUser(user) });
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Invalid or expired two-factor challenge' });
    }
    console.error('❌ Two-factor login error:', error);
    return res.status(500).json({ message: 'Unable to verify two-factor code right now' });
  }
});

router.post('/2fa/setup', twoFactorLimiter, authMiddleware, async (req, res) => {
  try {
    const password = req.body?.password;
    if (typeof password !== 'string' || !password) {
      return res.status(400).json({ message: 'Current password is required to set up two-factor authentication' });
    }
    const user = await User.findById(req.user.userId).select('+password +totpSecret');
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (!(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ message: 'Current password is incorrect' });
    }
    if (user.twoFactorEnabled) return res.status(409).json({ message: 'Two-factor authentication is already enabled' });
    const secret = generateTotpSecret();
    user.totpSecret = encryptTotpSecret(secret);
    await user.save();
    const label = encodeURIComponent(`YUWA:${user.email}`);
    const issuer = encodeURIComponent('YUWA');
    return res.json({
      secret,
      otpauthUrl: `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`
    });
  } catch (error) {
    console.error('❌ Two-factor setup error:', error);
    return res.status(500).json({ message: 'Unable to start two-factor setup' });
  }
});

router.post('/2fa/enable', twoFactorLimiter, authMiddleware, async (req, res) => {
  try {
    const code = String(req.body?.code || '').trim();
    const user = await User.findById(req.user.userId).select('+totpSecret +recoveryCodes');
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (user.twoFactorEnabled || !user.totpSecret) {
      return res.status(409).json({ message: 'Start a new two-factor setup before enabling it' });
    }
    if (!verifyTotp(decryptTotpSecret(user.totpSecret), code)) {
      return res.status(400).json({ message: 'The authenticator code is invalid' });
    }

    const recoveryCodes = createRecoveryCodes();
    user.twoFactorEnabled = true;
    user.recoveryCodes = recoveryCodes.map(hashRecoveryCode);
    await user.save();
    return res.json({ message: 'Two-factor authentication enabled', recoveryCodes });
  } catch (error) {
    console.error('❌ Two-factor enable error:', error);
    return res.status(500).json({ message: 'Unable to enable two-factor authentication' });
  }
});

router.post('/2fa/disable', twoFactorLimiter, authMiddleware, async (req, res) => {
  try {
    const { password, code } = req.body || {};
    if (typeof password !== 'string' || !password || !code) {
      return res.status(400).json({ message: 'Password and authenticator code are required' });
    }
    const user = await User.findById(req.user.userId).select('+password +totpSecret +recoveryCodes');
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (!user.twoFactorEnabled || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ message: 'Password or authenticator code is invalid' });
    }
    const codeText = String(code).trim();
    const validTotp = verifyTotp(decryptTotpSecret(user.totpSecret), codeText);
    const recoveryHash = hashRecoveryCode(codeText);
    const validRecovery = user.recoveryCodes.some((storedHash) => safeEqual(storedHash, recoveryHash));
    if (!validTotp && !validRecovery) {
      return res.status(401).json({ message: 'Password or authenticator code is invalid' });
    }

    user.twoFactorEnabled = false;
    user.totpSecret = '';
    user.recoveryCodes = [];
    await user.save();
    return res.json({ message: 'Two-factor authentication disabled' });
  } catch (error) {
    console.error('❌ Two-factor disable error:', error);
    return res.status(500).json({ message: 'Unable to disable two-factor authentication' });
  }
});

router.get('/login-activity', authMiddleware, async (req, res) => {
  try {
    const activity = await LoginActivity.find({ user: req.user.userId })
      .sort({ createdAt: -1 })
      .limit(20)
      .select('ipAddress userAgent createdAt');
    return res.json({ activity });
  } catch (error) {
    console.error('❌ Login activity error:', error);
    return res.status(500).json({ message: 'Unable to load login activity' });
  }
});

router.post('/logout', async (req, res) => {
  try {
    const token = req.cookies?.[AUTH_COOKIE_NAME]
      || req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
    let decoded;
    if (token) {
      try {
        decoded = jwt.verify(token, process.env.JWT_SECRET);
      } catch (error) {
        if (!['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(error.name)) throw error;
      }
    }
    if ((decoded?.scope === undefined || decoded.scope === 'session') && decoded?.userId) {
      const sessionVersion = Number(decoded.sessionVersion || 0);
      await User.updateOne(
        {
          _id: decoded.userId,
          $or: [
            { sessionVersion },
            ...(sessionVersion === 0 ? [{ sessionVersion: { $exists: false } }] : [])
          ]
        },
        { $inc: { sessionVersion: 1 } }
      );
      req.app.get('io')?.in(`user:${decoded.userId}`).disconnectSockets(true);
    }
    res.clearCookie(AUTH_COOKIE_NAME, clearSessionCookieOptions);
    return res.json({ message: 'Logged out successfully' });
  } catch (error) {
    console.error('❌ Logout error:', error);
    res.clearCookie(AUTH_COOKIE_NAME, clearSessionCookieOptions);
    return res.status(503).json({ message: 'Unable to revoke this session. Please try again.' });
  }
});

// =========================
// GET CURRENT USER
// Protected Route
// =========================
router.get('/me', authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId)
      .select('-password -passwordResetToken -passwordResetExpires');

    if (!user) {
      return res.status(404).json({
        message: 'User not found'
      });
    }

    res.json({ message: 'Profile fetched successfully', user: publicUser(user) });

  } catch (error) {
    console.error('❌ Profile error:', error.message);

    res.status(500).json({
      message: 'Server error'
    });
  }
});

module.exports = router;