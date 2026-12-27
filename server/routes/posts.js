const express = require("express");
const mongoose = require("mongoose");
const Post = require("../models/Post");
const User = require("../models/User");
const authMiddleware = require("../middleware/authMiddleware");
const { canViewUserContent, visibleUserIds } = require("../utils/profileAccess");
const { deleteMedia, getOwnedMediaAsset, isSafeMediaUrl } = require("../utils/mediaStorage");
const { collectHashtags } = require("../utils/contentTags");
const resolveLocationId = require("../utils/resolveLocation");
const { createNotification, extractMentionedUsernames, findMentionedUsers, notifyMentions, removeNotifications } = require("../utils/notifications");

const router = express.Router();

// Create Post
router.post("/", authMiddleware, async (req, res) => {
  try {
    const { image, caption = "", mediaType, hashtags, location, locationId, allowComments, hideLikeCount, allowSharing, allowRemix } = req.body;
    const requestedMedia = Array.isArray(req.body.mediaItems)
      ? req.body.mediaItems
      : image ? [{ url: image, mediaType: mediaType === "reel" ? "video" : "photo" }] : [];
    if (!requestedMedia.length || requestedMedia.length > 10 || (mediaType === "reel" && requestedMedia.length > 1)) {
      return res.status(400).json({
        message: "Posts must contain between 1 and 10 media files; reels can contain one video"
      });
    }

    const media = [];
    for (const item of requestedMedia) {
      const url = item?.url;
      const itemType = item?.mediaType === "video" || item?.mediaType === "reel" ? "video" : "photo";
      if (!isSafeMediaUrl(url)) {
        return res.status(400).json({ message: "Each media item must have a valid HTTPS URL" });
      }
      const storedMedia = getOwnedMediaAsset(url, req.user.userId);
      if (storedMedia && storedMedia.resourceType !== (itemType === "video" ? "video" : "image")) {
        return res.status(400).json({ message: "The media type does not match the uploaded file" });
      }
      const filter = ["Normal", "Clarendon", "Gingham", "Noir", "Warm"].includes(item?.filter)
        ? item.filter
        : "Normal";
      const aspectRatio = ["1:1", "4:5"].includes(item?.aspectRatio) ? item.aspectRatio : "4:5";
      media.push({ url, mediaPublicId: storedMedia?.publicId || "", mediaType: itemType, filter, aspectRatio });
    }
    const mentionedUsers = await findMentionedUsers(req.user.userId, caption);
    const resolvedLocationId = await resolveLocationId(locationId, location);

    const post = await Post.create({
      user: req.user.userId,
      image: media[0].url,
      mediaPublicId: media[0].mediaPublicId,
      media,
      mediaType: mediaType === "reel" ? "reel" : "photo",
      caption,
      taggedUsers: mentionedUsers.map((mentionedUser) => mentionedUser._id),
      hashtags: collectHashtags(caption, hashtags),
      location: String(location || "").trim(),
      locationId: resolvedLocationId,
      allowComments: allowComments !== false,
      hideLikeCount: Boolean(hideLikeCount),
      allowSharing: allowSharing !== false,
      allowRemix: allowRemix !== false
    });
    await post.populate('user', 'name username profilePicture');
    try {
      await notifyMentions(req.app.get('io'), {
        actorId: req.user.userId,
        text: caption,
        post: post._id,
        context: 'your post',
        recipients: mentionedUsers
      });
    } catch (notificationError) {
      console.error('❌ Post mention notification failed:', notificationError.message);
    }

    res.status(201).json({
      message: "Post created successfully 🎉",
      post
    });
  } catch (error) {
    const statusCode = Number(error.statusCode) || 500;
    res.status(statusCode).json({ message: statusCode >= 500 ? "Failed to create post" : error.message });
  }
});

router.post('/:id/like', authMiddleware, async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ message: 'Post not found' });
    if (!(await canViewUserContent(post.user, req.user.userId))) return res.status(404).json({ message: 'Post not found' });

    const alreadyLiked = post.likes.some((userId) => String(userId) === String(req.user.userId));
    if (alreadyLiked) {
      post.likes.pull(req.user.userId);
      await removeNotifications(req.app.get('io'), {
        recipient: post.user,
        actor: req.user.userId,
        type: 'like',
        post: post._id
      });
    } else {
      post.likes.addToSet(req.user.userId);
    }
    await post.save();
    if (!alreadyLiked && String(post.user) !== String(req.user.userId)) {
      try {
        await createNotification(req.app.get('io'), {
          recipient: post.user,
          actor: req.user.userId,
          type: 'like',
          text: 'Someone liked your post',
          post: post._id
        });
      } catch (notificationError) {
        console.error('❌ Post like notification failed:', notificationError.message);
      }
    }
    res.json({ liked: !alreadyLiked, likes: post.likes.length });
  } catch (error) {
    res.status(500).json({ message: 'Failed to update like' });
  }
});

router.patch('/:id', authMiddleware, async (req, res) => {
  try {
    const post = await Post.findOne({ _id: req.params.id, user: req.user.userId });
    if (!post) return res.status(404).json({ message: 'Post not found or not owned by you' });
    let newlyMentionedUsers = [];
    if (typeof req.body.caption === 'string') {
      const previousMentions = new Set(extractMentionedUsernames(post.caption));
      post.caption = req.body.caption.trim();
      const mentionedUsers = await findMentionedUsers(req.user.userId, post.caption);
      post.taggedUsers = mentionedUsers.map((mentionedUser) => mentionedUser._id);
      newlyMentionedUsers = mentionedUsers.filter((mentionedUser) => !previousMentions.has(mentionedUser.username));
    }
    if (typeof req.body.location === 'string') post.location = req.body.location.trim();
    if (Array.isArray(req.body.hashtags)) post.hashtags = req.body.hashtags;
    if (typeof req.body.locationId === 'string' || req.body.locationId === null) post.locationId = req.body.locationId;
    ['allowComments', 'hideLikeCount', 'allowSharing', 'allowRemix'].forEach((field) => {
      if (typeof req.body[field] === 'boolean') post[field] = req.body[field];
    });
    await post.save();
    try {
      await notifyMentions(req.app.get('io'), {
        actorId: req.user.userId,
        text: post.caption,
        post: post._id,
        context: 'your post',
        recipients: newlyMentionedUsers
      });
    } catch (notificationError) {
      console.error('❌ Post mention notification failed:', notificationError.message);
    }
    res.json({ post });
  } catch (error) {
    res.status(500).json({ message: 'Failed to update post' });
  }
});

router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    const deleted = await Post.findOneAndDelete({ _id: req.params.id, user: req.user.userId });
    if (!deleted) return res.status(404).json({ message: 'Post not found or not owned by you' });
    let mediaCleanupWarning = false;
    try {
      const assets = deleted.media?.length
        ? deleted.media.map((item) => item.mediaPublicId
          ? { publicId: item.mediaPublicId, resourceType: item.mediaType === 'video' ? 'video' : 'image' }
          : getOwnedMediaAsset(item.url, req.user.userId))
        : [deleted.mediaPublicId
          ? { publicId: deleted.mediaPublicId, resourceType: deleted.mediaType === 'reel' ? 'video' : 'image' }
          : getOwnedMediaAsset(deleted.image, req.user.userId)];
      const uniqueAssets = [...new Map(assets.filter(Boolean).map((asset) => [asset.publicId, asset])).values()];
      await Promise.all(uniqueAssets.map((asset) => deleteMedia(asset.publicId, asset.resourceType)));
    } catch (error) {
      mediaCleanupWarning = true;
      console.error('❌ Deleted post media cleanup failed:', error.message);
    }
    res.json({ message: 'Post deleted', mediaCleanupWarning });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete post' });
  }
});

// Get All Posts (supports ?feed=forYou|following|trending, ?page=, ?limit=)
router.get("/", authMiddleware, async (req, res) => {
  try {
    const paginationRequested = req.query.page !== undefined || req.query.limit !== undefined;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
    const feed = ["following", "trending"].includes(req.query.feed) ? req.query.feed : "forYou";
    let allowedUserIds = await visibleUserIds(req.user.userId);

    if (feed === "following") {
      const me = await User.findById(req.user.userId).select("following");
      const followingSet = new Set([String(req.user.userId), ...(me?.following || []).map(String)]);
      allowedUserIds = allowedUserIds.filter((id) => followingSet.has(String(id)));
    }

    if (feed === "trending") {
      const allPosts = await Post.find({ user: { $in: allowedUserIds } })
        .populate("user", "name username profilePicture")
        .populate("comments.user", "name username profilePicture")
        .sort({ createdAt: -1, _id: -1 })
        .limit(200);
      const ranked = allPosts.sort((a, b) => {
        const ageA = Math.max(1, (Date.now() - new Date(a.createdAt).getTime()) / 3600000);
        const ageB = Math.max(1, (Date.now() - new Date(b.createdAt).getTime()) / 3600000);
        const scoreA = ((a.likes?.length || 0) * 4 + (a.comments?.length || 0) * 5 + (a.shares || 0) * 6 + (a.views || 0) * 0.25) / Math.pow(ageA + 2, 0.6);
        const scoreB = ((b.likes?.length || 0) * 4 + (b.comments?.length || 0) * 5 + (b.shares || 0) * 6 + (b.views || 0) * 0.25) / Math.pow(ageB + 2, 0.6);
        return scoreB - scoreA;
      });
      if (paginationRequested) {
        const start = (page - 1) * limit;
        const slice = ranked.slice(start, start + limit);
        return res.json({ posts: slice, page, limit, hasMore: start + limit < ranked.length, feed });
      }
      return res.json(ranked);
    }

    let query = Post.find({ user: { $in: allowedUserIds } })
      .populate("user", "name username profilePicture")
      .populate("comments.user", "name username profilePicture")
      .sort({ createdAt: -1, _id: -1 });
    if (paginationRequested) query = query.skip((page - 1) * limit).limit(limit + 1);
    const results = await query;
    if (paginationRequested) {
      const hasMore = results.length > limit;
      return res.json({ posts: results.slice(0, limit), page, limit, hasMore, feed });
    }

    return res.json(results);
  } catch (error) {
    res.status(500).json({
      message: "Failed to get posts",
      error: error.message
    });
  }
});

// Increment post view count
router.post("/:id/view", authMiddleware, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: "Post not found" });
    }
    const existing = await Post.findById(req.params.id).select("user views");
    if (!existing || !(await canViewUserContent(existing.user, req.user.userId))) {
      return res.status(404).json({ message: "Post not found" });
    }
    const updated = await Post.findByIdAndUpdate(
      existing._id,
      { $inc: { views: 1 } },
      { new: true, select: "views" }
    );
    return res.json({ views: updated?.views || 0 });
  } catch (error) {
    return res.status(500).json({ message: "Failed to record post view" });
  }
});

// Increment post share count
router.post("/:id/share", authMiddleware, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: "Post not found" });
    }
    const existing = await Post.findById(req.params.id).select("user allowSharing shares");
    if (!existing || !(await canViewUserContent(existing.user, req.user.userId))) {
      return res.status(404).json({ message: "Post not found" });
    }
    if (existing.allowSharing === false) {
      return res.status(403).json({ message: "Sharing is disabled for this post" });
    }
    const updated = await Post.findByIdAndUpdate(
      existing._id,
      { $inc: { shares: 1 } },
      { new: true, select: "shares" }
    );
    return res.json({ shares: updated?.shares || 0 });
  } catch (error) {
    return res.status(500).json({ message: "Failed to record share" });
  }
});

router.get("/:postId", authMiddleware, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.postId)) {
      return res.status(404).json({ message: "Post not found" });
    }
    const post = await Post.findById(req.params.postId)
      .populate("user", "name username profilePicture")
      .populate("comments.user", "name username profilePicture");
    if (!post || !(await canViewUserContent(post.user?._id || post.user, req.user.userId))) {
      return res.status(404).json({ message: "Post not found" });
    }
    return res.json(post);
  } catch (error) {
    return res.status(500).json({ message: "Failed to load post" });
  }
});

// Add a comment to a post
router.post("/:id/comments", authMiddleware, async (req, res) => {
  try {
    const { text, parentCommentId = null } = req.body || {};
    if (typeof text !== "string" || !text.trim() || text.trim().length > 500) {
      return res.status(400).json({ message: "Comment text is required" });
    }
    if (parentCommentId && !mongoose.isValidObjectId(parentCommentId)) {
      return res.status(400).json({ message: "Parent comment ID is invalid" });
    }

    const post = await Post.findById(req.params.id);
    if (!post) {
      return res.status(404).json({ message: "Post not found" });
    }
    if (!(await canViewUserContent(post.user, req.user.userId))) {
      return res.status(404).json({ message: "Post not found" });
    }
    if (post.allowComments === false) return res.status(403).json({ message: "Comments are disabled for this post" });
    if (parentCommentId && !post.comments.id(parentCommentId)) {
      return res.status(404).json({ message: "Parent comment not found" });
    }

    const mentionedUsers = await findMentionedUsers(req.user.userId, text);
    post.comments.push({ user: req.user.userId, text: text.trim(), parentCommentId: parentCommentId || null });
    await post.save();
    const comment = post.comments[post.comments.length - 1];
    try {
      if (String(post.user) !== String(req.user.userId)) {
        await createNotification(req.app.get('io'), {
          recipient: post.user,
          actor: req.user.userId,
          type: 'comment',
          text: 'commented on your post',
          post: post._id,
          commentId: comment._id
        });
      }
      await notifyMentions(req.app.get('io'), {
        actorId: req.user.userId,
        text,
        post: post._id,
        commentId: comment._id,
        context: 'a comment',
        recipients: mentionedUsers
      });
    } catch (notificationError) {
      console.error('❌ Comment notification failed:', notificationError.message);
    }
    res.status(201).json({ comment });
  } catch (error) {
    res.status(500).json({ message: "Failed to add comment", error: error.message });
  }
});

router.post('/:id/comments/:commentId/like', authMiddleware, async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post || !(await canViewUserContent(post.user, req.user.userId))) {
      return res.status(404).json({ message: 'Post not found' });
    }
    const comment = post.comments.id(req.params.commentId);
    if (!comment) return res.status(404).json({ message: 'Comment not found' });
    const alreadyLiked = comment.likes.some((userId) => String(userId) === String(req.user.userId));
    if (alreadyLiked) comment.likes.pull(req.user.userId);
    else comment.likes.addToSet(req.user.userId);
    await post.save();
    if (alreadyLiked) {
      await removeNotifications(req.app.get('io'), {
        recipient: comment.user,
        actor: req.user.userId,
        type: 'comment_like',
        post: post._id,
        commentId: comment._id
      });
    } else if (String(comment.user) !== String(req.user.userId)) {
      try {
        await createNotification(req.app.get('io'), {
          recipient: comment.user,
          actor: req.user.userId,
          type: 'comment_like',
          text: 'liked your comment',
          post: post._id,
          commentId: comment._id
        });
      } catch (notificationError) {
        console.error('❌ Comment like notification failed:', notificationError.message);
      }
    }
    return res.json({ liked: !alreadyLiked, likes: comment.likes.length });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to update comment like' });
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
    const commentsToDelete = new Set([String(comment._id)]);
    let foundNestedComments = true;
    while (foundNestedComments) {
      foundNestedComments = false;
      post.comments.forEach((item) => {
        if (item.parentCommentId && commentsToDelete.has(String(item.parentCommentId))
          && !commentsToDelete.has(String(item._id))) {
          commentsToDelete.add(String(item._id));
          foundNestedComments = true;
        }
      });
    }
    commentsToDelete.forEach((id) => post.comments.id(id)?.deleteOne());
    await post.save();
    res.json({ message: 'Comment deleted', deletedCommentIds: [...commentsToDelete] });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete comment' });
  }
});

module.exports = router;
