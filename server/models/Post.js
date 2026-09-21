const mongoose = require("mongoose");

const postSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },

    image: {
      type: String,
      required: true
    },

    mediaType: {
      type: String,
      enum: ["photo", "reel"],
      default: "photo"
    },

    caption: {
      type: String,
      default: ""
    },

    hashtags: [{
      type: String,
      trim: true,
      lowercase: true
    }],

    location: {
      type: String,
      trim: true,
      default: ""
    },

    locationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Location",
      default: null,
      index: true
    },

    allowComments: {
      type: Boolean,
      default: true
    },

    hideLikeCount: {
      type: Boolean,
      default: false
    },

    allowSharing: {
      type: Boolean,
      default: true
    },

    allowRemix: {
      type: Boolean,
      default: true
    },

    likes: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
      }
    ],

    comments: [
      {
        user: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User"
        },
        text: {
          type: String,
          required: true
        },
        createdAt: {
          type: Date,
          default: Date.now
        }
      }
    ]
  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model("Post", postSchema);