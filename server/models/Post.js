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

    mediaPublicId: {
      type: String,
      default: ""
    },

    media: [{
      url: { type: String, required: true },
      mediaPublicId: { type: String, default: "" },
      mediaType: { type: String, enum: ["photo", "video"], default: "photo" },
      filter: { type: String, enum: ["Normal", "Clarendon", "Gingham", "Noir", "Warm"], default: "Normal" },
      aspectRatio: { type: String, enum: ["1:1", "4:5"], default: "4:5" }
    }],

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

    taggedUsers: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: "User"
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

    views: {
      type: Number,
      default: 0
    },

    shares: {
      type: Number,
      default: 0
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
        parentCommentId: {
          type: mongoose.Schema.Types.ObjectId,
          default: null
        },
        likes: [{
          type: mongoose.Schema.Types.ObjectId,
          ref: "User"
        }],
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

postSchema.index({ createdAt: -1 });
postSchema.index({ hashtags: 1, createdAt: -1 });
postSchema.index({ taggedUsers: 1, createdAt: -1 });

module.exports = mongoose.model("Post", postSchema);