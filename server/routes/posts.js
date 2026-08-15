const express = require("express");
const Post = require("../models/Post");

const router = express.Router();

// Create Post
router.post("/", async (req, res) => {
  try {
    const { user, image, caption } = req.body;

    if (!user || !image) {
      return res.status(400).json({
        message: "User and image are required"
      });
    }

    const post = await Post.create({
      user,
      image,
      caption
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

// Get All Posts
router.get("/", async (req, res) => {
  try {
    const posts = await Post.find()
      .populate("user", "username email")
      .sort({ createdAt: -1 });

    res.json(posts);
  } catch (error) {
    res.status(500).json({
      message: "Failed to get posts",
      error: error.message
    });
  }
});

module.exports = router;