const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80
    },

    username: {
      type: String,
      trim: true,
      lowercase: true,
      unique: true,
      sparse: true,
      minlength: 3,
      maxlength: 24,
      match: /^[a-z0-9_]+$/
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },

    emailVerified: {
      type: Boolean,
      default: true
    },

    emailVerificationToken: {
      type: String,
      default: '',
      select: false
    },

    emailVerificationExpires: {
      type: Date,
      default: null,
      select: false
    },

    password: {
      type: String,
      required: true,
      minlength: 8,
      select: false
    },

    passwordResetToken: {
      type: String,
      default: '',
      select: false
    },

    passwordResetExpires: {
      type: Date,
      default: null,
      select: false
    },

    twoFactorEnabled: {
      type: Boolean,
      default: false
    },

    sessionVersion: {
      type: Number,
      default: 0,
      select: false
    },

    totpSecret: {
      type: String,
      default: '',
      select: false
    },

    recoveryCodes: {
      type: [String],
      default: [],
      select: false
    },

    profilePicture: {
      type: String,
      default: ''
    },

    profilePicturePublicId: {
      type: String,
      default: '',
      select: false
    },

    coverImage: {
      type: String,
      default: ''
    },

    coverImagePublicId: {
      type: String,
      default: '',
      select: false
    },

    bio: {
      type: String,
      default: '',
      maxlength: 160
    },

    website: {
      type: String,
      default: '',
      maxlength: 200
    },

    isVerified: {
      type: Boolean,
      default: false
    },

    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user'
    },

    profileLocation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Location',
      default: null
    },

    isPrivate: {
      type: Boolean,
      default: false
    },

    status: {
      type: String,
      enum: ['online', 'offline', 'away'],
      default: 'offline'
    },

    lastSeen: {
      type: Date,
      default: Date.now
    },

    followers: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }],

    following: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }],

    blockedUsers: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }],

    restrictedUsers: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }],

    recentSearches: [{
      query: { type: String, trim: true, maxlength: 80 },
      createdAt: { type: Date, default: Date.now }
    }]
  },
  {
    timestamps: true
  }
);

// Password ko database me save karne se pehle hash karo
userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

module.exports = mongoose.model('User', userSchema);
