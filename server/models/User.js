const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },

    username: {
      type: String,
      trim: true,
      lowercase: true,
      unique: true,
      sparse: true,
      minlength: 3,
      maxlength: 24
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },

    password: {
      type: String,
      required: true
    },

    passwordResetToken: {
      type: String,
      default: ''
    },

    passwordResetExpires: {
      type: Date,
      default: null
    },

    profilePicture: {
      type: String,
      default: ''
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
    }]
  },
  {
    timestamps: true
  }
);

// Password ko database me save karne se pehle hash karo
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) {
    return next();
  }

  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);

  next();
});

module.exports = mongoose.model('User', userSchema);