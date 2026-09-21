const express = require("express");
const Post = require("../models/Post");
const authMiddleware = require("../middleware/authMiddleware");
const Notification = require("../models/Notification");

const router = express.Router();

// Create Post
router.post("/", authMiddleware, async (req, res) => {
  try {
    const { image, caption, mediaType, hashtags, location, locationId, allowComments, hideLikeCount, allowSharing, allowRemix } = req.body;

    if (!image) {
      return res.status(400).json({
        message: "User and image are required"
      });
    }

    const post = await Post.create({
      user: req.user.userId,
      image,
      mediaType: mediaType === "reel" ? "reel" : "photo",
      caption,
      hashtags: Array.isArray(hashtags) ? hashtags : [],
      location: location || "",
      locationId: locationId || null,
      allowComments: allowComments !== false,
      hideLikeCount: Boolean(hideLikeCount),
      allowSharing: allowSharing !== false,
      allowRemix: allowRemix !== false
    });

    res.status(201).json({
      message: "Post created successfully 🎉",
      post
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to create post",
      error: error.message
    });
  }
});

router.patch('/:id', authMiddleware, async (req, res) => {
  try {
    const post = await Post.findOne({ _id: req.params.id, user: req.user.userId });
    if (!post) return res.status(404).json({ message: 'Post not found or not owned by you' });
    if (typeof req.body.caption === 'string') post.caption = req.body.caption.trim();
    if (typeof req.body.location === 'string') post.location = req.body.location.trim();
    if (Array.isArray(req.body.hashtags)) post.hashtags = req.body.hashtags;
    if (typeof req.body.locationId === 'string' || req.body.locationId === null) post.locationId = req.body.locationId;
    ['allowComments', 'hideLikeCount', 'allowSharing', 'allowRemix'].forEach((field) => {
      if (typeof req.body[field] === 'boolean') post[field] = req.body[field];
    });
    await post.save();
    res.json({ post });
  } catch (error) {
    res.status(500).json({ message: 'Failed to update post' });
  }
});

router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    const deleted = await Post.findOneAndDelete({ _id: req.params.id, user: req.user.userId });
    if (!deleted) return res.status(404).json({ message: 'Post not found or not owned by you' });
    res.json({ message: 'Post deleted' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete post' });
  }
});

// Get All Posts
router.get("/", async (req, res) => {
  try {
    const posts = await Post.find()
      .populate("user", "name email username profilePicture")
      .populate("comments.user", "name username profilePicture")
      .sort({ createdAt: -1 });

    res.json(posts);
  } catch (error) {
    res.status(500).json({
      message: "Failed to get posts",
      error: error.message
    });
  }
});

// Add a comment to a post
router.post("/:id/comments", authMiddleware, async (req, res) => {
  try {
    const { text } = req.body;
    if (!text?.trim()) {
      return res.status(400).json({ message: "Comment text is required" });
    }

    const post = await Post.findById(req.params.id);
    if (!post) {
      return res.status(404).json({ message: "Post not found" });
    }

    post.comments.push({ user: req.user.userId, text: text.trim() });
    await post.save();
    if (String(post.user) !== String(req.user.userId)) {
      await Notification.create({ recipient: post.user, actor: req.user.userId, type: 'comment', text: 'Someone commented on your post', post: post._id });
    }
    res.status(201).json({ comment: post.comments[post.comments.length - 1] });
  } catch (error) {
    res.status(500).json({ message: "Failed to add comment", error: error.message });
  }
});

router.delete('/:postId/comments/:commentId', authMiddleware, async (req, res) => {
  try {
    const post = await Post.findById(req.params.postId);
    if (!post) return res.status(404).json({ message: 'Post not found' });
    const comment = post.comments.id(req.params.commentId);
    if (!comment) return res.status(404).json({ message: 'Comment not found' });
    if (String(comment.user) !== String(req.user.userId) && String(post.user) !== String(req.user.userId)) {
      return res.status(403).json({ message: 'You cannot delete this comment' });
    }
    comment.deleteOne();
    await post.save();
    res.json({ message: 'Comment deleted' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete comment' });
  }
});

module.exports = router;