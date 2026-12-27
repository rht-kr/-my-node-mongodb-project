import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import API_URL, { apiFetch } from "./api";
import Login from "./components/Login";
import Signup from "./components/Signup";
import ProfileEditor from "./components/ProfileEditor";
import ChatWorkspace from "./components/ChatWorkspace";
import AIChat from "./components/AIChat";
import Heart3D from "./components/Heart3D";
import StoryCubeTransition from "./components/StoryCubeTransition";
import TiltCard from "./components/TiltCard";
import MediaCarousel from "./components/MediaCarousel";
import RichText from "./components/RichText";
import CommentThread from "./components/CommentThread";
import StoryHighlights from "./components/StoryHighlights";
import NotificationDrawer from "./components/NotificationDrawer";
import SkeletonCard from "./components/SkeletonCard";
import { AccountCenterView, AdminView, DashboardView, ExploreView, HashtagFeedView, LocationView, PublicProfileView, ReelsView, SavedPlacesView, SettingsView } from "./components/FeatureViews";
import "./App.css";

const Scene3D = lazy(() => import("./components/Scene3D"));

function mapPost(post, currentUserId) {
  const author = post.user || {};
  return {
    id: String(post._id),
    userId: String(author._id || post.user),
    author: author.name || author.username || "Yuwa member",
    handle: author.username || "member",
    avatar: (author.name || author.username || "YU").slice(0, 2).toUpperCase(),
    time: post.createdAt ? new Date(post.createdAt).toLocaleString() : "",
    image: post.image,
    media: (post.media || []).map((item) => ({
      url: item.url,
      mediaType: item.mediaType || "photo",
      filter: item.filter || "Normal",
      aspectRatio: item.aspectRatio || "4:5"
    })),
    mediaType: post.mediaType || "photo",
    caption: post.caption || "",
    hashtags: post.hashtags || [],
    taggedUsers: (post.taggedUsers || []).map((taggedUser) => String(taggedUser._id || taggedUser)),
    views: post.views || 0,
    shares: post.shares || 0,
    allowSharing: post.allowSharing !== false,
    hideLikeCount: Boolean(post.hideLikeCount),
    likes: post.likes?.length || 0,
    liked: post.likes?.some((like) => String(like._id || like) === String(currentUserId)) || false,
    comments: post.comments?.length || 0
  };
}

function mapComment(comment, currentUserId) {
  const author = comment.user || {};
  const likes = comment.likes || [];
  return {
    id: String(comment._id),
    parentCommentId: comment.parentCommentId ? String(comment.parentCommentId) : "",
    userId: String(author._id || comment.user || ""),
    author: author.name || author.username || "Yuwa member",
    username: author.username || "member",
    avatar: (author.name || author.username || "YU").slice(0, 2).toUpperCase(),
    text: comment.text,
    time: comment.createdAt ? new Date(comment.createdAt).toLocaleString() : "",
    likes: likes.length,
    liked: likes.some((like) => String(like._id || like) === String(currentUserId))
  };
}

function mergeNotifications(...lists) {
  const unique = new Map();
  lists.flat().forEach((item) => {
    if (item?._id) unique.set(String(item._id), item);
  });
  return [...unique.values()]
    .sort((first, second) => new Date(second.createdAt) - new Date(first.createdAt))
    .slice(0, 50);
}

function emptyPostDraft() {
  return {
    image: "",
    mediaItems: [],
    caption: "",
    hashtags: "",
    location: "",
    locationId: "",
    mediaType: "photo",
    mode: "post",
    fileName: "",
    aspectRatio: "4:5",
    filter: "Normal",
    closeFriends: false,
    allowComments: true,
    hideLikeCount: false,
    allowSharing: true,
    allowRemix: true,
    audioTitle: "",
    audioArtist: ""
  };
}

async function cropImageFile(file, aspectRatio) {
  const objectUrl = URL.createObjectURL(file);
  const image = new Image();
  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error(`Unable to read ${file.name}.`));
      image.src = objectUrl;
    });
    const targetRatio = aspectRatio === "1:1" ? 1 : 4 / 5;
    let sourceWidth = image.naturalWidth;
    let sourceHeight = image.naturalHeight;
    let sourceX = 0;
    let sourceY = 0;
    if (sourceWidth / sourceHeight > targetRatio) {
      const croppedWidth = sourceHeight * targetRatio;
      sourceX = (sourceWidth - croppedWidth) / 2;
      sourceWidth = croppedWidth;
    } else {
      const croppedHeight = sourceWidth / targetRatio;
      sourceY = (sourceHeight - croppedHeight) / 2;
      sourceHeight = croppedHeight;
    }

    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 2048 / Math.max(sourceWidth, sourceHeight));
    canvas.width = Math.max(1, Math.round(sourceWidth * scale));
    canvas.height = Math.max(1, Math.round(sourceHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image cropping is unavailable in this browser.");
    context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);
    const outputType = ["image/jpeg", "image/png", "image/webp"].includes(file.type) ? file.type : "image/jpeg";
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, outputType, 0.92));
    if (!blob) throw new Error(`Unable to crop ${file.name}.`);
    const extension = blob.type === "image/png" ? ".png" : blob.type === "image/webp" ? ".webp" : ".jpg";
    const baseName = file.name.replace(/\.[^.]+$/, "");
    return new File([blob], `${baseName}${extension}`, { type: blob.type, lastModified: file.lastModified });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function mapStory(story, currentUser) {
  const author = story.user || currentUser;
  return {
    id: String(story._id),
    ownerId: String(author._id || author.id),
    name: author.name || author.username || "Yuwa member",
    handle: author.username || "member",
    avatar: (author.name || author.username || "YU").slice(0, 2).toUpperCase(),
    image: story.mediaUrl,
    mediaType: story.mediaType,
    closeFriends: Boolean(story.closeFriends),
    text: story.text,
    time: story.createdAt ? new Date(story.createdAt).toLocaleString() : "",
    expiresAt: new Date(story.expiresAt).getTime()
  };
}

function App() {
  const [page, setPage] = useState("login");
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [posts, setPosts] = useState([]);
  const [postsLoading, setPostsLoading] = useState(true);
  const [hasMorePosts, setHasMorePosts] = useState(true);
  const [postsError, setPostsError] = useState("");
  const [feedMode, setFeedMode] = useState("forYou");
  const [reels, setReels] = useState([]);
  const [reelRefresh, setReelRefresh] = useState(0);
  const [commentsByPost, setCommentsByPost] = useState({});
  const [openComments, setOpenComments] = useState({});
  const [commentDrafts, setCommentDrafts] = useState({});
  const [commentReplyTo, setCommentReplyTo] = useState({});
  const [stories, setStories] = useState([]);
  const [activeTab, setActiveTab] = useState("home");
  const [composerOpen, setComposerOpen] = useState(false);
  const [newPost, setNewPost] = useState(emptyPostDraft);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [notice, setNotice] = useState("");
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [notificationItems, setNotificationItems] = useState([]);
  const [notificationCount, setNotificationCount] = useState(0);
  const notificationItemsRef = useRef([]);
  const notificationSocketRef = useRef(null);
  const postSentinelRef = useRef(null);
  const postPageRef = useRef(0);
  const hasMorePostsRef = useRef(true);
  const postsLoadingRef = useRef(false);
  const postRequestVersionRef = useRef(0);
  const [storyViewer, setStoryViewer] = useState(null);
  const [storyReplyText, setStoryReplyText] = useState("");
  const [storyReplyBusy, setStoryReplyBusy] = useState(false);
  const [storyDirection, setStoryDirection] = useState(1);
  const [heartBurst, setHeartBurst] = useState({ postId: "", trigger: 0 });
  const storySwipeStartX = useRef(null);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem("yuwa-theme") === "dark");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedHashtag, setSelectedHashtag] = useState("");
  const [profileUsername, setProfileUsername] = useState("");
  const [selectedReelId, setSelectedReelId] = useState("");
  const [savedPosts, setSavedPosts] = useState([]);
  const [savedCollectionFilter, setSavedCollectionFilter] = useState("All");
  const [seenStoryIds, setSeenStoryIds] = useState(() => new Set());
  const [suggestions, setSuggestions] = useState([]);
  const [locationId, setLocationId] = useState(null);
  const [profileEditorOpen, setProfileEditorOpen] = useState(false);
  const [sharedPostId, setSharedPostId] = useState(() => new URLSearchParams(window.location.search).get("post") || "");

  useEffect(() => {
    let active = true;
    apiFetch("/api/auth/me")
      .then(async (response) => {
        if (response.status === 401) return null;
        if (!response.ok) throw new Error("Unable to restore your Yuwa session.");
        return response.json();
      })
      .then((data) => {
        if (active && data?.user) setUser(data.user);
      })
      .catch((error) => {
        if (active) setNotice(error.message || "Unable to connect to Yuwa.");
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => { active = false; };
  }, []);

  const currentUserId = String(user?.id || "");
  useEffect(() => {
    if (!user?.id || !sharedPostId) return undefined;
    let active = true;
    setActiveTab("home");
    setSearchQuery("");
    apiFetch(`/api/posts/${encodeURIComponent(sharedPostId)}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "This post is unavailable.");
        if (!active) return;
        const post = mapPost(data, user.id);
        setPosts((current) => [post, ...current.filter((item) => item.id !== post.id)]);
      })
      .catch((error) => {
        if (active) {
          setNotice(error.message || "This post is unavailable.");
          setSharedPostId("");
        }
      });
    return () => { active = false; };
  }, [user?.id, sharedPostId]);

  useEffect(() => {
    if (!sharedPostId || activeTab !== "home" || !posts.some((post) => post.id === sharedPostId)) return;
    document.getElementById(`post-${sharedPostId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    setSharedPostId("");
  }, [activeTab, posts, sharedPostId]);

  const loadMorePosts = useCallback(async (reset = false) => {
    if (!currentUserId || postsLoadingRef.current || (!reset && !hasMorePostsRef.current)) return;
    const pageNumber = reset ? 1 : postPageRef.current + 1;
    const requestVersion = postRequestVersionRef.current;
    postsLoadingRef.current = true;
    setPostsLoading(true);
    setPostsError("");
    try {
      const response = await apiFetch(`/api/posts?feed=${encodeURIComponent(feedMode)}&page=${pageNumber}&limit=10`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to load posts.");
      if (requestVersion !== postRequestVersionRef.current) return;
      const apiPosts = Array.isArray(data) ? data : data.posts || [];
      const mappedPosts = apiPosts.map((post) => mapPost(post, currentUserId));
      const commentUpdates = Object.fromEntries(apiPosts.map((post) => [
        String(post._id),
        (post.comments || []).map((comment) => mapComment(comment, currentUserId))
      ]));
      setPosts((current) => {
        if (reset) return mappedPosts;
        const existingIds = new Set(current.map((post) => post.id));
        return [...current, ...mappedPosts.filter((post) => !existingIds.has(post.id))];
      });
      setCommentsByPost((current) => reset ? commentUpdates : { ...current, ...commentUpdates });
      postPageRef.current = pageNumber;
      const more = typeof data.hasMore === "boolean" ? data.hasMore : apiPosts.length === 10;
      hasMorePostsRef.current = more;
      setHasMorePosts(more);
    } catch (error) {
      if (requestVersion === postRequestVersionRef.current) {
        setPostsError(error.message || "Unable to load posts.");
        setNotice(error.message || "Unable to load posts.");
      }
    } finally {
      if (requestVersion === postRequestVersionRef.current) {
        postsLoadingRef.current = false;
        setPostsLoading(false);
      }
    }
  }, [currentUserId, feedMode]);

  useEffect(() => {
    postRequestVersionRef.current += 1;
    postPageRef.current = 0;
    hasMorePostsRef.current = true;
    postsLoadingRef.current = false;
    setPosts([]);
    setCommentsByPost({});
    setHasMorePosts(true);
    if (currentUserId) {
      void loadMorePosts(true);
    } else {
      setPostsLoading(false);
    }
  }, [currentUserId, loadMorePosts]);

  useEffect(() => {
    if (activeTab !== "home" || !hasMorePosts || !postSentinelRef.current || !("IntersectionObserver" in window)) return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void loadMorePosts();
    }, { rootMargin: "700px 0px" });
    observer.observe(postSentinelRef.current);
    return () => observer.disconnect();
  }, [activeTab, hasMorePosts, loadMorePosts]);

  useEffect(() => {
    if (!user) return;
    apiFetch("/api/reels?limit=30")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Unable to load reels.");
        setReels(data.reels || []);
      })
      .catch((error) => setNotice(error.message));

    apiFetch("/api/stories")
      .then((response) => {
        if (!response.ok) throw new Error("Unable to load stories.");
        return response.json();
      })
      .then((apiStories) => setStories(apiStories.map((story) => mapStory(story, user))))
      .catch((error) => setNotice(error.message));

    apiFetch("/api/saved")
      .then((response) => {
        if (!response.ok) throw new Error("Unable to load saved posts.");
        return response.json();
      })
      .then((saved) => setSavedPosts(saved.map((item) => ({ ...mapPost(item.post, user.id), savedCollection: item.collection || "All posts" }))))
      .catch((error) => setNotice(error.message));

    apiFetch("/api/users/suggestions")
      .then((response) => {
        if (!response.ok) throw new Error("Unable to load account suggestions.");
        return response.json();
      })
      .then(setSuggestions)
      .catch((error) => setNotice(error.message));

    apiFetch("/api/notifications")
      .then((response) => {
        if (!response.ok) throw new Error("Unable to load notifications.");
        return response.json();
      })
      .then((items) => {
        const merged = mergeNotifications(items, notificationItemsRef.current);
        notificationItemsRef.current = merged;
        setNotificationItems(merged);
        setNotificationCount(merged.filter((item) => !item.read).length);
      })
      .catch((error) => setNotice(error.message));
  }, [user]);

  useEffect(() => {
    notificationItemsRef.current = notificationItems;
  }, [notificationItems]);

  useEffect(() => {
    if (!currentUserId) return undefined;
    const socket = io(API_URL, { withCredentials: true, reconnection: true });
    notificationSocketRef.current = socket;
    socket.on("notification:new", (notification) => {
      if (!notificationItemsRef.current.some((item) => item._id === notification._id)) {
        notificationItemsRef.current = [notification, ...notificationItemsRef.current].slice(0, 50);
        setNotificationItems(notificationItemsRef.current);
        if (!notification.read) setNotificationCount((count) => count + 1);
      }
    });
    socket.on("notification:removed", ({ notificationId }) => {
      const removed = notificationItemsRef.current.find((item) => item._id === notificationId);
      notificationItemsRef.current = notificationItemsRef.current.filter((item) => item._id !== notificationId);
      setNotificationItems(notificationItemsRef.current);
      if (removed && !removed.read) setNotificationCount((count) => Math.max(0, count - 1));
    });
    return () => {
      socket.disconnect();
      notificationSocketRef.current = null;
    };
  }, [currentUserId]);

  const enterApp = (loggedInUser) => {
    setUser(loggedInUser);
    setNotice("");
  };

  const navigateMobile = (tab) => {
    setActiveTab(tab);
    setMobileMoreOpen(false);
  };

  const toggleLike = async (post) => {
    try {
      const response = await apiFetch(`/api/posts/${post.id}/like`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to update like.");
      const updateLike = (currentPosts) => currentPosts.map((item) => item.id === post.id
        ? { ...item, liked: data.liked, likes: data.likes }
        : item);
      setPosts(updateLike);
      setSavedPosts(updateLike);
    } catch (error) {
      setNotice(error.message || "Unable to update like.");
    }
  };

  const handleDoubleTapLike = (post) => {
    if (!post.liked) void toggleLike(post);
    setHeartBurst((current) => ({ postId: post.id, trigger: current.trigger + 1 }));
  };

  const deletePost = async (post) => {
    if (!window.confirm("Delete this post permanently?")) return;
    const response = await apiFetch(`/api/posts/${post.id}`, { method: "DELETE" });
    const data = await response.json();
    if (!response.ok) {
      setNotice(data.message || "Unable to delete this post.");
      return;
    }
    setPosts((currentPosts) => currentPosts.filter((currentPost) => currentPost.id !== post.id));
    setSavedPosts((currentSaved) => currentSaved.filter((saved) => saved.id !== post.id));
    setNotice(data.mediaCleanupWarning ? "Post deleted, but media cleanup needs attention." : "Post deleted.");
  };

  const deleteComment = async (post, comment) => {
    if (!window.confirm("Delete this comment?")) return;
    try {
      const response = await apiFetch(`/api/posts/${post.id}/comments/${comment.id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to delete this comment.");
      const deletedIds = new Set(data.deletedCommentIds || [comment.id]);
      setCommentsByPost((current) => ({ ...current, [post.id]: (current[post.id] || []).filter((item) => !deletedIds.has(item.id)) }));
      setPosts((current) => current.map((item) => item.id === post.id
        ? { ...item, comments: Math.max(0, item.comments - deletedIds.size) }
        : item));
      setCommentReplyTo((current) => deletedIds.has(current[post.id]) ? { ...current, [post.id]: "" } : current);
    } catch (error) {
      setNotice(error.message || "Unable to delete this comment.");
    }
  };

  const deleteAccount = async () => {
    if (!window.confirm("Delete your Yuwa account permanently?")) return;
    const password = window.prompt("Enter your current password to confirm account deletion.");
    if (!password) return;
    const twoFactorCode = user.twoFactorEnabled
      ? window.prompt("Enter an authenticator or recovery code.")
      : "";
    if (user.twoFactorEnabled && !twoFactorCode) return;
    try {
      const response = await apiFetch("/api/users/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, twoFactorCode })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to delete your account.");
      setUser(null);
      setPosts([]);
      setStories([]);
      setSavedPosts([]);
      setNotice(data.mediaCleanupWarning ? "Account deleted; profile media cleanup needs attention." : "");
    } catch (error) {
      setNotice(error.message || "Unable to delete your account.");
    }
  };

  const submitComment = async (event, post) => {
    event.preventDefault();
    const text = (commentDrafts[post.id] || "").trim();
    if (!text) return;

    try {
      const parentCommentId = commentReplyTo[post.id] || null;
      const response = await apiFetch(`/api/posts/${post.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, parentCommentId })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to post your comment.");
      const comment = mapComment({ ...data.comment, user: { _id: user.id, name: user.name, username: user.username } }, user.id);
      setCommentsByPost((current) => ({ ...current, [post.id]: [...(current[post.id] || []), comment] }));
      setPosts((current) => current.map((item) => item.id === post.id ? { ...item, comments: item.comments + 1 } : item));
      setCommentDrafts((current) => ({ ...current, [post.id]: "" }));
      setCommentReplyTo((current) => ({ ...current, [post.id]: "" }));
    } catch (error) {
      setNotice(error.message || "Unable to post your comment.");
    }
  };

  const toggleCommentLike = async (post, comment) => {
    try {
      const response = await apiFetch(`/api/posts/${post.id}/comments/${comment.id}/like`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to update comment like.");
      setCommentsByPost((current) => ({
        ...current,
        [post.id]: (current[post.id] || []).map((item) => item.id === comment.id
          ? { ...item, liked: data.liked, likes: data.likes }
          : item)
      }));
    } catch (error) {
      setNotice(error.message || "Unable to update comment like.");
    }
  };

  const publishPost = async (event) => {
    event.preventDefault();
    if (uploadingMedia) {
      setNotice("Wait for the media upload to finish before publishing.");
      return;
    }
    const mediaItems = newPost.mediaItems.length
      ? newPost.mediaItems
      : newPost.image.trim()
        ? [{ url: newPost.image.trim(), mediaType: newPost.mediaType === "reel" ? "video" : "photo", aspectRatio: newPost.aspectRatio, filter: newPost.filter }]
        : [];
    if (!mediaItems.length && (newPost.mode !== "story" || !newPost.caption.trim())) {
      setNotice(newPost.mode === "story" ? "Add story text or media before sharing." : "Add an image or video before publishing.");
      return;
    }

    if (newPost.mode === "story") {
      try {
        const response = await apiFetch("/api/stories", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mediaUrl: mediaItems[0]?.url || "",
            mediaType: mediaItems[0]?.mediaType === "video" ? "video" : "photo",
            text: newPost.caption,
            location: newPost.location,
            locationId: newPost.locationId || null,
            closeFriends: newPost.closeFriends
          })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Your story could not be published.");
        setStories((current) => [mapStory(data, user), ...current]);
        setNewPost(emptyPostDraft());
        setComposerOpen(false);
        setNotice("Your story is live.");
      } catch (error) {
        setNotice(error.message || "Unable to publish your story.");
      }
      return;
    }

    if (newPost.mediaType === "reel") {
      try {
        const response = await apiFetch("/api/reels", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            video: mediaItems[0]?.url,
            caption: newPost.caption,
            hashtags: newPost.hashtags.split(/[\s,]+/).filter(Boolean),
            location: newPost.location,
            locationId: newPost.locationId || null,
            allowRemix: newPost.allowRemix,
            audioTitle: newPost.audioTitle || "Original Audio",
            audioArtist: newPost.audioArtist || ""
          })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Your reel could not be published.");
        setReels((current) => [data, ...current]);
        setReelRefresh((current) => current + 1);
        setNewPost(emptyPostDraft());
        setComposerOpen(false);
        setActiveTab("reels");
        setNotice("Your reel is live.");
      } catch (error) {
        setNotice(error.message || "Unable to publish your reel.");
      }
      return;
    }

    try {
      const postMediaItems = mediaItems.map((item) => ({
        ...item,
        aspectRatio: newPost.aspectRatio,
        filter: item.mediaType === "photo" ? newPost.filter : "Normal"
      }));
      const response = await apiFetch("/api/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          image: postMediaItems[0]?.url,
          mediaItems: postMediaItems,
          caption: newPost.caption,
          mediaType: "photo",
          hashtags: newPost.hashtags.split(/[\s,]+/).filter(Boolean),
          location: newPost.location,
          locationId: newPost.locationId || null,
          allowComments: newPost.allowComments,
          hideLikeCount: newPost.hideLikeCount,
          allowSharing: newPost.allowSharing,
          allowRemix: newPost.allowRemix
        })
      });
      const data = await response.json();
      if (!response.ok) {
        setNotice(data.message || "Your post could not be published.");
        return;
      }
      const createdPost = mapPost(data.post, user.id);
      setPosts((currentPosts) => [createdPost, ...currentPosts]);
    } catch (error) {
      setNotice("Unable to connect to Yuwa. Your post was not published.");
      return;
    }

    setNewPost(emptyPostDraft());
    setComposerOpen(false);
    setNotice("Your post is live.");
  };

  const useCurrentArea = () => {
    if (!navigator.geolocation) {
      setNotice("Location is unavailable in this browser. Enter a place name instead.");
      return;
    }
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        const response = await apiFetch(`/api/locations/nearby?latitude=${encodeURIComponent(coords.latitude)}&longitude=${encodeURIComponent(coords.longitude)}`);
        const places = await response.json();
        if (!response.ok) throw new Error(places.message || "Unable to find nearby places.");
        if (!places.length) {
          setNotice("No saved places are nearby yet. Enter the place name to tag it.");
          return;
        }
        const nearest = places[0];
        setNewPost((current) => ({ ...current, location: nearest.name, locationId: nearest._id }));
        setNotice(`Added nearby place: ${nearest.name}`);
      } catch (error) {
        setNotice(error.message || "Unable to find nearby places.");
      }
    }, () => setNotice("Location permission was denied. You can enter a place manually."), { maximumAge: 60000, timeout: 10000 });
  };

  const selectMedia = async (event) => {
    const input = event.currentTarget;
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    const maximumFiles = newPost.mediaType === "reel" || newPost.mode === "story" ? 1 : 10;
    if (files.length > maximumFiles) {
      setNotice(maximumFiles === 1 ? "Choose one file for a reel or story." : "A post can contain up to 10 media files.");
      input.value = "";
      return;
    }
    const imageTypes = ["image/jpeg", "image/png", "image/webp"];
    const videoTypes = ["video/mp4", "video/webm", "video/quicktime"];
    for (const file of files) {
      const isVideo = videoTypes.includes(file.type);
      if ((!imageTypes.includes(file.type) && !isVideo) || (newPost.mediaType === "reel" && !isVideo)) {
        setNotice("Choose JPEG, PNG, or WebP images and MP4, WebM, or QuickTime videos. Reels must be videos.");
        input.value = "";
        return;
      }
      const sizeLimit = isVideo ? 50 * 1024 * 1024 : 10 * 1024 * 1024;
      if (file.size === 0 || file.size > sizeLimit) {
        setNotice(isVideo ? `${file.name} is larger than 50 MB.` : `${file.name} is larger than 10 MB.`);
        input.value = "";
        return;
      }
    }

    const formData = new FormData();
    setUploadingMedia(true);
    setNewPost((current) => ({ ...current, image: "", mediaItems: [], fileName: `${files.length} file${files.length === 1 ? "" : "s"}` }));
    setNotice("Preparing and uploading media...");
    try {
      for (const file of files) {
        const preparedFile = imageTypes.includes(file.type) && newPost.mediaType !== "reel"
          ? await cropImageFile(file, newPost.aspectRatio)
          : file;
        formData.append("media", preparedFile);
      }
      const response = await apiFetch("/api/media", { method: "POST", body: formData });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to upload media.");
      const uploadedMedia = (data.mediaItems || [{ url: data.url, mediaType: data.mediaType === "video" ? "video" : "photo" }])
        .map((item) => ({
          url: item.url,
          mediaType: item.mediaType === "video" ? "video" : "photo",
          aspectRatio: newPost.aspectRatio,
          filter: item.mediaType === "video" ? "Normal" : newPost.filter
        }));
      setNewPost((current) => ({ ...current, image: uploadedMedia[0]?.url || "", mediaItems: uploadedMedia, fileName: `${uploadedMedia.length} file${uploadedMedia.length === 1 ? "" : "s"}` }));
      setNotice("Media uploaded. Finish your post.");
    } catch (error) {
      setNewPost((current) => ({ ...current, image: "", mediaItems: [], fileName: "" }));
      setNotice(error.message || "Unable to upload media.");
    } finally {
      setUploadingMedia(false);
      input.value = "";
    }
  };

  const ownStory = stories.find((story) => story.ownerId === String(user?.id));
  const storyQueue = [
    ownStory,
    ...stories.filter((story) => story.ownerId !== String(user?.id))
  ].filter(Boolean);

  const viewStory = async (story, direction = 1) => {
    setStoryDirection(direction);
    setStoryViewer(story);
    if (story.ownerId === String(user.id)) return;
    try {
      const response = await apiFetch(`/api/stories/${story.id}/view`, { method: "POST" });
      if (!response.ok) throw new Error("Unable to record story view.");
    } catch (error) {
      setNotice(error.message || "Unable to record story view.");
    }
  };

  const navigateStory = (direction) => {
    if (!storyViewer) return;
    const currentIndex = storyQueue.findIndex((story) => story.id === storyViewer.id);
    const nextStory = storyQueue[currentIndex + direction];
    if (!nextStory) {
      setStoryViewer(null);
      return;
    }
    viewStory(nextStory, direction);
  };

  const handleStoryPointerDown = (event) => {
    storySwipeStartX.current = event.clientX;
  };

  const handleStoryPointerUp = (event) => {
    if (storySwipeStartX.current === null) return;
    const swipeDistance = event.clientX - storySwipeStartX.current;
    storySwipeStartX.current = null;
    if (Math.abs(swipeDistance) >= 55) navigateStory(swipeDistance < 0 ? 1 : -1);
  };

  const reactToStory = async (story, emoji) => {
    try {
      const response = await apiFetch(`/api/stories/${encodeURIComponent(story.id)}/react`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emoji })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to react to story.");
      setNotice(data.emoji ? `Reacted ${data.emoji} to ${story.name}'s story.` : "Reaction removed.");
    } catch (error) {
      setNotice(error.message || "Unable to react to story.");
    }
  };

  const replyToStory = async (event, story) => {
    event.preventDefault();
    const text = storyReplyText.trim();
    if (!text || storyReplyBusy) return;
    setStoryReplyBusy(true);
    try {
      const response = await apiFetch(`/api/stories/${encodeURIComponent(story.id)}/reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to send story reply.");
      setStoryReplyText("");
      setNotice(`Replied to ${story.name}'s story.`);
    } catch (error) {
      setNotice(error.message || "Unable to send story reply.");
    } finally {
      setStoryReplyBusy(false);
    }
  };

  const deleteStory = async (story) => {
    if (story.ownerId !== String(user.id) || !window.confirm("Delete this story?")) return;
    try {
      const response = await apiFetch(`/api/stories/${story.id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to delete story.");
      setStories((current) => current.filter((item) => item.id !== story.id));
      setStoryViewer(null);
      setNotice(data.mediaCleanupWarning ? "Story deleted, but media cleanup needs attention." : "Story deleted.");
    } catch (error) {
      setNotice(error.message || "Unable to delete story.");
    }
  };

  const filteredPosts = posts.filter((post) => {
    if (activeTab === "reels" && post.mediaType !== "reel") return false;
    const query = searchQuery.trim().toLowerCase();
    if (!query) return true;
    return `${post.author} ${post.handle} ${post.caption}`.toLowerCase().includes(query);
  });
  const savedCollectionNames = ["All", ...new Set(savedPosts.map((item) => item.savedCollection || "All posts"))];
  const visiblePosts = activeTab === "saved"
    ? savedPosts.filter((item) => savedCollectionFilter === "All" || (item.savedCollection || "All posts") === savedCollectionFilter)
    : filteredPosts;

  const moveSavedToCollection = (post) => {
    const nextCollection = window.prompt("Move saved post to collection:", post.savedCollection || "Favorites")?.trim();
    if (!nextCollection) return;
    apiFetch(`/api/saved/${post.id}/collection`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ collection: nextCollection })
    }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to move saved post.");
      setSavedPosts((current) => current.map((item) => item.id === post.id ? { ...item, savedCollection: data.collection } : item));
      setNotice(`Saved to "${data.collection}".`);
    }).catch((error) => setNotice(error.message || "Unable to move saved post."));
  };

  const reportPost = (post) => {
    const reason = window.prompt(`Report @${post.handle}'s post — enter reason:`)?.trim();
    if (!reason) return;
    apiFetch("/api/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ post: post.id, reason })
    }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to submit report.");
      setNotice("Report submitted. Our moderators will review it.");
    }).catch((error) => setNotice(error.message || "Unable to submit report."));
  };

  const toggleSaved = (post) => {
    apiFetch(`/api/saved/${post.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ collection: savedCollectionFilter !== "All" ? savedCollectionFilter : "All posts" })
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Unable to update saved posts.");
        setSavedPosts((current) => data.saved
          ? current.some((saved) => saved.id === post.id) ? current : [...current, { ...post, savedCollection: data.collection || "All posts" }]
          : current.filter((saved) => saved.id !== post.id));
      })
      .catch((error) => setNotice(error.message || "Unable to update saved posts."));
  };

  const startCreate = () => {
    setNewPost(emptyPostDraft());
    setComposerOpen(true);
  };

  const openProfileByUsername = (username) => {
    const normalizedUsername = String(username || "").replace(/^@/, "").trim().toLowerCase();
    if (!normalizedUsername) return;
    if (normalizedUsername === String(user.username || "").toLowerCase()) {
      setActiveTab("profile");
      return;
    }
    setProfileUsername(normalizedUsername);
    setActiveTab("user-profile");
  };

  const openPost = (post) => {
    if (post.mediaType === "reel") {
      setSelectedReelId(String(post.id));
      setActiveTab("reels");
      return;
    }
    setSharedPostId(String(post.id));
    setActiveTab("home");
    setSearchQuery("");
  };

  const openHashtagFeed = (tag) => {
    const normalizedTag = String(tag || "").replace(/^#/, "").trim().toLowerCase();
    if (!normalizedTag) return;
    setSelectedHashtag(normalizedTag);
    setActiveTab("hashtag");
  };

  const toggleDarkMode = () => {
    setDarkMode((current) => {
      const next = !current;
      localStorage.setItem("yuwa-theme", next ? "dark" : "light");
      return next;
    });
  };

  const openNotifications = async () => {
    setNotificationOpen(true);
    try {
      const response = await apiFetch("/api/notifications");
      const items = await response.json();
      if (!response.ok) throw new Error(items.message || "Unable to load notifications.");
      const merged = mergeNotifications(items, notificationItemsRef.current);
      notificationItemsRef.current = merged;
      setNotificationItems(merged);
      const unreadCount = merged.filter((item) => !item.read).length;
      if (unreadCount) {
        const readResponse = await apiFetch("/api/notifications/read", { method: "PATCH" });
        if (!readResponse.ok) throw new Error("Unable to mark notifications as read.");
        setNotificationCount(0);
        const readItems = merged.map((item) => ({ ...item, read: true }));
        notificationItemsRef.current = readItems;
        setNotificationItems(readItems);
      }
    } catch (error) {
      setNotice(error.message || "Unable to load notifications.");
    }
  };

  const markNotificationRead = async (notification) => {
    const currentItem = notificationItemsRef.current.find((item) => item._id === notification._id);
    if (!currentItem || currentItem.read) return;
    try {
      const response = await apiFetch(`/api/notifications/${notification._id}/read`, { method: "PATCH" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to update notification.");
      const unreadBeforeUpdate = notificationItemsRef.current.some((item) => item._id === notification._id && !item.read);
      const updated = notificationItemsRef.current.map((item) => item._id === notification._id
        ? { ...item, read: true }
        : item);
      notificationItemsRef.current = updated;
      setNotificationItems(updated);
      if (unreadBeforeUpdate) setNotificationCount((count) => Math.max(0, count - 1));
    } catch (error) {
      setNotice(error.message || "Unable to update notification.");
    }
  };

  const handleNotificationAction = async (notification, action) => {
    const actorId = notification.actor?._id;
    if (!actorId) return;
    try {
      const endpoint = action === "Confirm"
        ? `/api/users/${actorId}/follow/accept`
        : `/api/users/${actorId}/follow`;
      const response = await apiFetch(endpoint, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || `Unable to ${action.toLowerCase()}.`);
      const removed = notificationItemsRef.current.find((item) => item._id === notification._id);
      const updated = notificationItemsRef.current.filter((item) => item._id !== notification._id);
      notificationItemsRef.current = updated;
      setNotificationItems(updated);
      if (removed && !removed.read) setNotificationCount((count) => Math.max(0, count - 1));
      setNotice(action === "Confirm" ? "Follow request accepted." : data.pending ? "Follow request sent." : "Following back.");
    } catch (error) {
      setNotice(error.message || `Unable to ${action.toLowerCase()}.`);
    }
  };

  const editProfile = (updatedUser, cleanupWarning) => {
    setUser(updatedUser);
    setProfileEditorOpen(false);
    setNotice(cleanupWarning
      ? "Profile updated, but old media could not be removed from storage."
      : "Profile updated.");
  };

  const followUser = async (suggestion) => {
    try {
      const response = await apiFetch(`/api/users/${suggestion._id}/follow`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to update follow status.");
      setSuggestions((current) => current.filter((item) => item._id !== suggestion._id));
      if (data.pending) {
        setNotice("Follow request sent.");
      } else if (data.following) {
        setUser((current) => ({ ...current, followingCount: (current.followingCount || 0) + 1 }));
      }
    } catch (error) {
      setNotice(error.message || "Unable to update follow status.");
    }
  };

  const sharePost = async (post) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/?post=${post.id}`);
      if (post.allowSharing !== false) {
        apiFetch(`/api/posts/${encodeURIComponent(post.id)}/share`, { method: "POST" })
          .then((res) => res.ok ? res.json() : null)
          .then((data) => {
            if (data && typeof data.shares === "number") {
              setPosts((current) => current.map((item) => item.id === post.id ? { ...item, shares: data.shares } : item));
            }
          })
          .catch(() => {});
      }
      setNotice("Post link copied.");
    } catch (error) {
      setNotice("Unable to copy the post link.");
    }
  };

  const trackPostView = (postId) => {
    apiFetch(`/api/posts/${encodeURIComponent(postId)}/view`, { method: "POST" })
      .then((res) => res.ok ? res.json() : null)
      .then((data) => {
        if (data && typeof data.views === "number") {
          setPosts((current) => current.map((item) => item.id === postId ? { ...item, views: data.views } : item));
        }
      })
      .catch(() => {});
  };

  const trendingTopics = posts.flatMap((post) => post.hashtags || [])
    .reduce((topics, hashtag) => {
      const label = hashtag.startsWith("#") ? hashtag : `#${hashtag}`;
      topics[label] = (topics[label] || 0) + 1;
      return topics;
    }, {});
  const topTopics = Object.entries(trendingTopics)
    .sort((first, second) => second[1] - first[1])
    .slice(0, 3)
    .map(([label, count]) => ({ label, count: `${count} ${count === 1 ? "post" : "posts"}` }));

  const logout = async () => {
    try {
      const response = await apiFetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Unable to log out. Please try again.");
      setUser(null);
      setPosts([]);
      setStories([]);
      setSavedPosts([]);
    } catch (error) {
      setNotice(error.message || "Unable to log out.");
    }
  };

  if (!user) {
    if (authLoading) {
      return <div className="auth-page"><Suspense fallback={null}><Scene3D /></Suspense><div className="auth-page-content"><div className="auth-brand">yuwa<span>.</span></div><p>Restoring your session...</p></div></div>;
    }
    return (
      <div className="auth-page">
        <Suspense fallback={null}><Scene3D /></Suspense>
        <div className="auth-page-content">
          <div className="auth-brand">yuwa<span>.</span></div>
          {notice && <p className="auth-error" role="alert">{notice}</p>}
          {page === "login"
            ? <Login onSignup={() => setPage("signup")} onLogin={enterApp} />
            : <Signup onLogin={() => setPage("login")} onSignup={enterApp} />}
          <p className="auth-footer">A softer place to share what matters.</p>
        </div>
      </div>
    );
  }

  return (
    <div className={`app-shell ${darkMode ? "dark-mode" : ""}`}>
      <header className="topbar">
        <button className="wordmark" onClick={() => setActiveTab("home")}>yuwa<span>.</span></button>
        <label className="search"><span aria-hidden="true">⌕</span><input value={searchQuery} onFocus={() => setActiveTab("search")} onChange={(event) => { setSearchQuery(event.target.value); setActiveTab("search"); }} placeholder="Search people, posts..." /></label>
        <div className="top-actions">
          <button className="icon-button" aria-label="Notifications" onClick={() => notificationOpen ? setNotificationOpen(false) : openNotifications()}>♡{notificationCount > 0 && <b>{notificationCount}</b>}<i /></button>
          <button className="profile-chip" onClick={() => setActiveTab("profile")}><span className="avatar small-avatar">{(user.name || "YU").slice(0, 2).toUpperCase()}</span><span>{user.name || "Your profile"}</span></button>
        </div>
      </header>
      {notificationOpen && <NotificationDrawer
        notifications={notificationItems}
        onClose={() => setNotificationOpen(false)}
        onRead={markNotificationRead}
        onAction={handleNotificationAction}
      />}

      <main className={`layout ${activeTab === "messages" ? "chat-layout" : ""} ${activeTab === "ai" ? "ai-layout" : ""}`}>
        <aside className="sidebar">
          <nav>
            <button className={activeTab === "home" ? "nav-item active" : "nav-item"} onClick={() => setActiveTab("home")}><span>⌂</span> Home</button>
            <button className={activeTab === "search" ? "nav-item active" : "nav-item"} onClick={() => setActiveTab("search")}><span>⌕</span> Search</button>
            <button className={activeTab === "explore" ? "nav-item active" : "nav-item"} onClick={() => setActiveTab("explore")}><span>◈</span> Explore</button>
            <button className={activeTab === "reels" ? "nav-item active" : "nav-item"} onClick={() => setActiveTab("reels")}><span>▷</span> Reels</button>
            <button className={activeTab === "messages" ? "nav-item active" : "nav-item"} onClick={() => setActiveTab("messages")}><span>✧</span> Messages</button>
            <button className={activeTab === "ai" ? "nav-item active" : "nav-item"} onClick={() => setActiveTab("ai")}><span>✦</span> AI assistant</button>
            <button className="nav-item" onClick={() => { setActiveTab("saved"); setNotice(savedPosts.length ? `${savedPosts.length} saved post${savedPosts.length === 1 ? "" : "s"}.` : "No saved posts yet."); }}><span>▱</span> Saved</button>
            <button className="nav-item" onClick={openNotifications}><span>♡</span> Notifications</button>
            <button className="nav-item" onClick={startCreate}><span>＋</span> Create</button>
            <button className={activeTab === "profile" ? "nav-item active" : "nav-item"} onClick={() => setActiveTab("profile")}><span>◉</span> Profile</button>
            <button className={activeTab === "dashboard" ? "nav-item active" : "nav-item"} onClick={() => setActiveTab("dashboard")}><span>▥</span> Dashboard</button>
            {user?.role === "admin" && <button className={activeTab === "admin" ? "nav-item active" : "nav-item"} onClick={() => setActiveTab("admin")}><span>🛡</span> Admin</button>}
          </nav>
          <nav className="mobile-bottom-nav" aria-label="Primary navigation">
            <button className={activeTab === "home" ? "active" : ""} onClick={() => navigateMobile("home")} aria-current={activeTab === "home" ? "page" : undefined}><span aria-hidden="true">⌂</span>Home</button>
            <button className={activeTab === "explore" ? "active" : ""} onClick={() => navigateMobile("explore")} aria-current={activeTab === "explore" ? "page" : undefined}><span aria-hidden="true">◈</span>Explore</button>
            <button className="mobile-create" onClick={() => { setMobileMoreOpen(false); startCreate(); }}><span aria-hidden="true">＋</span><span className="mobile-nav-label">Create</span></button>
            <button className={activeTab === "messages" ? "active" : ""} onClick={() => navigateMobile("messages")} aria-current={activeTab === "messages" ? "page" : undefined}><span aria-hidden="true">✧</span>Messages</button>
            <button className={activeTab === "profile" ? "active" : ""} onClick={() => navigateMobile("profile")} aria-current={activeTab === "profile" ? "page" : undefined}><span aria-hidden="true">◉</span>Profile</button>
            <button className={mobileMoreOpen ? "active" : ""} aria-expanded={mobileMoreOpen} aria-controls={mobileMoreOpen ? "mobile-more-menu" : undefined} onClick={() => setMobileMoreOpen((open) => !open)}><span aria-hidden="true">•••</span>More</button>
          </nav>
          {mobileMoreOpen && <nav className="mobile-more-menu" id="mobile-more-menu" aria-label="More destinations">
            <button onClick={() => navigateMobile("search")}><span aria-hidden="true">⌕</span> Search</button>
            <button onClick={() => navigateMobile("reels")}><span aria-hidden="true">▷</span> Reels</button>
            <button onClick={() => navigateMobile("ai")}><span aria-hidden="true">✦</span> AI assistant</button>
            <button onClick={() => navigateMobile("saved")}><span aria-hidden="true">▱</span> Saved posts</button>
            <button onClick={() => { setMobileMoreOpen(false); openNotifications(); }}><span aria-hidden="true">♡</span> Notifications</button>
            <button onClick={() => navigateMobile("dashboard")}><span aria-hidden="true">▥</span> Dashboard</button>
            {user?.role === "admin" && <button onClick={() => navigateMobile("admin")}><span aria-hidden="true">🛡</span> Admin</button>}
            <button onClick={() => navigateMobile("settings")}><span aria-hidden="true">⚙</span> Settings</button>
            <button onClick={() => { setMobileMoreOpen(false); toggleDarkMode(); }}><span aria-hidden="true">{darkMode ? "☀" : "◐"}</span>{darkMode ? "Light mode" : "Dark mode"}</button>
            <button onClick={() => { setMobileMoreOpen(false); logout(); }}><span aria-hidden="true">↪</span> Log out</button>
          </nav>}
          <div className="sidebar-bottom"><button className="nav-item" onClick={toggleDarkMode}><span>{darkMode ? "☀" : "◐"}</span> {darkMode ? "Light mode" : "Dark mode"}</button><button className="nav-item" onClick={() => setActiveTab("settings")}><span>⚙</span> Settings</button><button className="nav-item" onClick={deleteAccount}><span>⌫</span> Delete account</button><button className="nav-item logout" onClick={logout}>↪ Log out</button></div>
        </aside>

        {activeTab === "messages" ? <ChatWorkspace user={user} />
          : activeTab === "ai" ? <AIChat />
            : activeTab === "dashboard" ? <DashboardView />
              : activeTab === "admin" ? <AdminView />
              : activeTab === "saved-places" ? <SavedPlacesView onOpenLocation={(id) => { setLocationId(id); setActiveTab("location"); }} />
              : activeTab === "settings" ? <SettingsView user={user} onAccountCenter={() => setActiveTab("account-center")} onEditProfile={() => setProfileEditorOpen(true)} onNavigate={setActiveTab} onOpenNotifications={openNotifications} />
                : activeTab === "account-center" ? <AccountCenterView onEditProfile={() => setProfileEditorOpen(true)} />
                            : activeTab === "location" ? <LocationView locationId={locationId} userId={user.id} />
                    : activeTab === "explore" ? <ExploreView
                      showDiscover
                      onOpenLocation={(id) => { setLocationId(id); setActiveTab("location"); }}
                      onFollow={followUser}
                      onOpenProfile={openProfileByUsername}
                      onOpenHashtag={openHashtagFeed}
                    />
                      : activeTab === "search" ? <ExploreView
                        initialQuery={searchQuery}
                        onOpenLocation={(id) => { setLocationId(id); setActiveTab("location"); }}
                        onFollow={followUser}
                        onOpenProfile={openProfileByUsername}
                        onOpenHashtag={openHashtagFeed}
                      />
                        : activeTab === "hashtag" ? <HashtagFeedView
                          tag={selectedHashtag}
                          onOpenProfile={openProfileByUsername}
                          onOpenHashtag={openHashtagFeed}
                        />
                          : activeTab === "user-profile" ? <PublicProfileView
                            username={profileUsername}
                            onOpenProfile={openProfileByUsername}
                            onOpenHashtag={openHashtagFeed}
                            onOpenPost={openPost}
                          />
                              : activeTab === "reels" ? <ReelsView user={user} refreshKey={reelRefresh} focusReelId={selectedReelId} onOpenProfile={openProfileByUsername} onOpenHashtag={openHashtagFeed} />
                            : activeTab === "profile" ? <ProfileView user={user} posts={posts} reels={reels} savedPosts={savedPosts} onEditProfile={() => setProfileEditorOpen(true)} onOpenPost={openPost} />
                                : <section className="feed">
          <div className="feed-heading"><div><p className="eyebrow">{activeTab === "reels" ? "VIDEO JOURNAL" : activeTab === "search" ? "FIND YOUR PEOPLE" : "YOUR COMMUNITY"}</p><h1>{activeTab === "explore" ? "Explore ideas" : activeTab === "reels" ? "Reels" : activeTab === "search" ? "Search Yuwa" : activeTab === "saved" ? "Saved posts" : "Your daily dose"}</h1></div><button className="primary-button" onClick={startCreate}><span>＋</span> Create post</button></div>
          {activeTab === "home" && (
            <div className="feed-mode-tabs" role="tablist" aria-label="Feed filter">
              {[
                { id: "forYou", label: "For You" },
                { id: "following", label: "Following" },
                { id: "trending", label: "Trending" }
              ].map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  role="tab"
                  aria-selected={feedMode === mode.id}
                  className={feedMode === mode.id ? "feed-mode-tab active" : "feed-mode-tab"}
                  onClick={() => setFeedMode(mode.id)}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          )}
          <div className="story-row"><button className={`story add-story ${ownStory ? "has-story" : ""}`} onClick={() => ownStory ? viewStory(ownStory) : setComposerOpen(true)}>{ownStory ? <span className={`story-ring ${ownStory.closeFriends ? "close-friends" : ""} ${seenStoryIds.has(ownStory.id) ? "seen" : ""}`}>{ownStory.mediaType === "text" ? <span className="avatar">{ownStory.avatar}</span> : <img src={ownStory.image} alt="Your story" />}</span> : <span>＋</span>}<small>Your story</small></button>{stories.filter((story) => story.ownerId !== String(user.id)).map((story) => <button className="story story-with-image" key={story.id} onClick={() => { setSeenStoryIds((prev) => new Set([...prev, story.id])); viewStory(story); }}><span className={`story-ring ${story.closeFriends ? "close-friends" : ""} ${seenStoryIds.has(story.id) ? "seen" : ""}`}>{story.mediaType === "text" ? <span className="avatar">{story.avatar}</span> : <img src={story.image} alt="" />}</span><small>{story.handle}</small></button>)}</div>
          {activeTab === "saved" && (
            <div className="feed-mode-tabs saved-collections-bar" role="tablist" aria-label="Saved collections">
              {savedCollectionNames.map((name) => (
                <button type="button" key={name} className={savedCollectionFilter === name ? "feed-mode-tab active" : "feed-mode-tab"} onClick={() => setSavedCollectionFilter(name)}>
                  {name}
                </button>
              ))}
            </div>
          )}
          {notice && <div className="notice" role="status">{notice}<button onClick={() => setNotice("")}>×</button></div>}
          <div className="post-list">{visiblePosts.map((post) => <TiltCard className="post-tilt-card" key={post.id}>
            <article className="post-card" id={`post-${post.id}`}>
            <div className="post-header"><span className="avatar">{post.avatar}</span><div><strong><button type="button" className="post-author-link" onClick={() => openProfileByUsername(post.handle)}>{post.author}</button></strong><span>@{post.handle} · {post.time}</span></div>{post.userId === String(user.id) ? <button className="more-button" aria-label="Delete post" onClick={() => deletePost(post)}>⌫</button> : <button className="more-button" aria-label="Report post" title="Report post" onClick={() => reportPost(post)}>⚑</button>}</div>
            <p className="post-caption"><RichText text={post.caption} onHashtag={openHashtagFeed} onMention={openProfileByUsername} /></p><div className="post-media"><MediaCarousel mediaItems={post.media} image={post.image} mediaType={post.mediaType} caption={post.caption} onDoubleClick={(event) => { event.preventDefault(); handleDoubleTapLike(post); }} /><Heart3D trigger={heartBurst.postId === post.id ? heartBurst.trigger : 0} /></div>
            <div className="post-actions"><button className={post.liked ? "liked" : ""} onClick={() => toggleLike(post)}>♡ {!post.hideLikeCount && <span>{post.likes}</span>}</button><button onClick={() => { setOpenComments((current) => ({ ...current, [post.id]: !current[post.id] })); if (!openComments[post.id]) trackPostView(post.id); }}>◌ <span>{post.comments}</span></button><button onClick={() => sharePost(post)}>↗ <span>{post.shares > 0 ? post.shares : "Share"}</span></button><span className="post-views-pill" title="Post views">👁 {post.views || 0}</span>{activeTab === "saved" && <button type="button" className="collection-move-btn" onClick={() => moveSavedToCollection(post)} title="Move to collection">📁 {post.savedCollection || "All posts"}</button>}<button className={savedPosts.some((saved) => saved.id === post.id) ? "saved" : ""} onClick={() => toggleSaved(post)} aria-label="Save post">▱</button></div>
            {openComments[post.id] && <section className="comments-section">
              <CommentThread
                comments={commentsByPost[post.id] || []}
                currentUserId={user.id}
                postUserId={post.userId}
                onDelete={(comment) => deleteComment(post, comment)}
                onReply={(comment) => setCommentReplyTo((current) => ({ ...current, [post.id]: comment.id }))}
                onLike={(comment) => toggleCommentLike(post, comment)}
                onHashtag={openHashtagFeed}
                onMention={openProfileByUsername}
              />
              <form className="comment-form" onSubmit={(event) => submitComment(event, post)}>
                <span className="avatar comment-avatar">{(user.name || "YU").slice(0, 2).toUpperCase()}</span>
                <input value={commentDrafts[post.id] || ""} onChange={(event) => setCommentDrafts((current) => ({ ...current, [post.id]: event.target.value }))} placeholder={commentReplyTo[post.id] ? `Reply to @${commentsByPost[post.id]?.find((comment) => comment.id === commentReplyTo[post.id])?.username || "member"}...` : "Write a comment..."} aria-label={`Comment on ${post.author}'s post`} />
                {commentReplyTo[post.id] && <button type="button" className="cancel-reply" onClick={() => setCommentReplyTo((current) => ({ ...current, [post.id]: "" }))} aria-label="Cancel reply">×</button>}
                <button type="submit" aria-label="Post comment">↗</button>
              </form>
            </section>}
            </article>
          </TiltCard>)}
            {activeTab === "home" && postsLoading && <SkeletonCard />}
          </div>
          {activeTab === "home" && postsError && !postsLoading && <button type="button" className="outline-button retry-feed" onClick={() => void loadMorePosts()}>Retry loading posts</button>}
          {activeTab === "home" && <div className="infinite-scroll-sentinel" ref={postSentinelRef} aria-hidden="true" />}
          {!visiblePosts.length && !(activeTab === "home" && postsLoading) && <p className="empty-state">{activeTab === "saved" ? "You haven’t saved any posts yet." : "No posts to show yet."}</p>}
        </section>}

        <aside className="right-rail">
          <section className="profile-card"><div className="profile-cover" style={user.coverImage ? { backgroundImage: `url(${JSON.stringify(user.coverImage)})` } : undefined} /><span className="profile-avatar-orbit">{user.profilePicture ? <img className="avatar profile-avatar" src={user.profilePicture} alt="" /> : <span className="avatar profile-avatar">{(user.name || "YU").slice(0, 2).toUpperCase()}</span>}</span><h2>{user.name}{user.isVerified && <span className="verified-badge" aria-label="Verified account">✓</span>}</h2><p>@{user.username}</p><div className="profile-stats"><b>{posts.filter((post) => post.userId === String(user.id)).length}<span>Posts</span></b><b>{user.followersCount || 0}<span>Followers</span></b><b>{user.followingCount || 0}<span>Following</span></b></div><button className="outline-button" onClick={() => setActiveTab("profile")}>View profile</button></section>
          <section className="suggestions"><div className="section-title"><h2>People to follow</h2></div>{suggestions.length ? suggestions.map((suggestion) => <div className="suggestion" key={suggestion._id}><span className="avatar">{(suggestion.name || suggestion.username || "YU").slice(0, 2).toUpperCase()}</span><div><strong>{suggestion.name || suggestion.username}</strong><span>@{suggestion.username}</span></div><button onClick={() => followUser(suggestion)}>Follow</button></div>) : <p className="empty-state">No account suggestions yet.</p>}</section>
          <section className="trending"><div className="section-title"><h2>Trending on Yuwa</h2><button onClick={() => setActiveTab("explore")}>Explore</button></div>{topTopics.length ? topTopics.map((topic) => <button className="trend-row" key={topic.label} onClick={() => openHashtagFeed(topic.label)}><strong>{topic.label}</strong><span>{topic.count}</span></button>) : <p className="empty-state">Tags from posts will appear here.</p>}</section>
        </aside>
      </main>

      {profileEditorOpen && <ProfileEditor user={user} onClose={() => setProfileEditorOpen(false)} onSaved={editProfile} onUserUpdated={setUser} />}
      {composerOpen && <div className="modal-backdrop" onClick={() => setComposerOpen(false)}>
        <form className="composer" onSubmit={publishPost} onClick={(event) => event.stopPropagation()}>
          <div className="modal-heading"><div><p className="eyebrow">SHARE SOMETHING</p><h2>{newPost.mode === "story" ? "Add to your story" : "Create a post"}</h2></div><button type="button" className="close-button" onClick={() => setComposerOpen(false)}>×</button></div>
          <div className="composer-tabs">
            <button type="button" className={newPost.mode === "post" ? "active" : ""} onClick={() => setNewPost((current) => ({ ...current, mode: "post" }))}>Feed post</button>
            <button type="button" className={newPost.mode === "story" ? "active" : ""} onClick={() => setNewPost((current) => ({ ...current, mode: "story" }))}>Story</button>
          </div>
          {newPost.mode === "story" && <label className="story-audience-option"><input type="checkbox" checked={newPost.closeFriends} onChange={(event) => setNewPost((current) => ({ ...current, closeFriends: event.target.checked }))} /> Share with Close Friends only</label>}
          <div className="media-types">
            <button type="button" className={newPost.mediaType === "photo" ? "active" : ""} onClick={() => setNewPost((current) => ({ ...current, mediaType: "photo", image: "", mediaItems: [], fileName: "" }))}>◫ Photo / carousel</button>
            <button type="button" className={newPost.mediaType === "reel" ? "active" : ""} onClick={() => setNewPost((current) => ({ ...current, mediaType: "reel", image: "", mediaItems: [], fileName: "" }))}>▶ Reel</button>
          </div>
          {newPost.mediaType === "photo" && newPost.mode === "post" && <div className="media-edit-options">
            <label>Crop ratio<select value={newPost.aspectRatio} onChange={(event) => setNewPost((current) => ({ ...current, aspectRatio: event.target.value, image: "", mediaItems: [], fileName: "" }))}><option value="1:1">Square · 1:1</option><option value="4:5">Portrait · 4:5</option></select></label>
            <label>Filter<select value={newPost.filter} onChange={(event) => setNewPost((current) => ({ ...current, filter: event.target.value, mediaItems: current.mediaItems.map((item) => ({ ...item, filter: event.target.value })) }))}><option>Normal</option><option>Clarendon</option><option>Gingham</option><option>Noir</option><option>Warm</option></select></label>
          </div>}
          <label className="file-drop">{newPost.fileName ? `Selected: ${newPost.fileName}` : newPost.mediaType === "reel" ? "Choose one video for your reel" : newPost.mode === "story" ? "Choose one photo or video for your story" : "Choose up to 10 photos or videos"}
            <input type="file" accept={newPost.mediaType === "reel" ? "video/*" : "image/*,video/*"} multiple={newPost.mediaType === "photo" && newPost.mode === "post"} onChange={selectMedia} />
          </label>
          <label>Or paste a media URL<input value={newPost.fileName ? "" : newPost.image} onChange={(event) => setNewPost((current) => ({ ...current, image: event.target.value, mediaItems: [], fileName: "" }))} placeholder="https://..." required={newPost.mode === "post" && !newPost.fileName} /></label>
          {newPost.mediaItems.length > 0
            ? <div className="media-preview-list">{newPost.mediaItems.map((item, index) => <div className="media-preview" key={`${item.url}-${index}`}>{item.mediaType === "video" ? <video src={item.url} controls muted playsInline /> : <img src={item.url} alt={`Media preview ${index + 1}`} style={{ filter: item.filter === "Noir" ? "grayscale(1) contrast(1.15)" : item.filter === "Warm" ? "sepia(.22) saturate(1.35) hue-rotate(-8deg)" : item.filter === "Gingham" ? "brightness(1.06) sepia(.12) hue-rotate(-8deg)" : item.filter === "Clarendon" ? "contrast(1.18) saturate(1.35)" : "none" }} />}<span>{index + 1}/{newPost.mediaItems.length}</span></div>)}</div>
            : newPost.image && <div className="media-preview">{newPost.mediaType === "reel" ? <video src={newPost.image} controls muted playsInline /> : <img src={newPost.image} alt="Preview" />}</div>}
          <label>Location<input value={newPost.location} onChange={(event) => setNewPost((current) => ({ ...current, location: event.target.value, locationId: "" }))} placeholder="Add a city, area, or landmark" /></label><button type="button" className="location-permission" onClick={useCurrentArea}>⌖ Use current area</button>
          <label>Caption<textarea value={newPost.caption} onChange={(event) => setNewPost({ ...newPost, caption: event.target.value })} placeholder={newPost.mode === "story" ? "Add optional story text..." : "What is on your mind? #hashtag @mention"} rows="3" /></label>
          {newPost.mediaType === "reel" && <div className="media-edit-options">
            <label>Audio title<input value={newPost.audioTitle} onChange={(event) => setNewPost((current) => ({ ...current, audioTitle: event.target.value }))} placeholder="Original Audio" maxLength={80} /></label>
            <label>Audio artist<input value={newPost.audioArtist} onChange={(event) => setNewPost((current) => ({ ...current, audioArtist: event.target.value }))} placeholder="Artist or creator" maxLength={80} /></label>
          </div>}
          <div className="advanced-options">
            <label><input type="checkbox" checked={newPost.allowComments} onChange={(event) => setNewPost((current) => ({ ...current, allowComments: event.target.checked }))} /> Allow comments</label>
            <label><input type="checkbox" checked={newPost.hideLikeCount} onChange={(event) => setNewPost((current) => ({ ...current, hideLikeCount: event.target.checked }))} /> Hide like count</label>
            <label><input type="checkbox" checked={newPost.allowSharing} onChange={(event) => setNewPost((current) => ({ ...current, allowSharing: event.target.checked }))} /> Allow sharing</label>
            <label><input type="checkbox" checked={newPost.allowRemix} onChange={(event) => setNewPost((current) => ({ ...current, allowRemix: event.target.checked }))} /> Allow remix</label>
          </div>
          <button className="primary-button" type="submit" disabled={uploadingMedia}>{uploadingMedia ? "Uploading..." : newPost.mode === "story" ? "Share story" : "Publish post"} <span>↗</span></button>
        </form>
      </div>}
      {storyViewer && <div className="story-viewer" onClick={() => setStoryViewer(null)}><div className="story-viewer-card" onClick={(event) => event.stopPropagation()}><div className="story-viewer-top"><div><strong>{storyViewer.name}'s story</strong><small>{storyViewer.time}</small></div><div><button onClick={() => setStoryViewer(null)} aria-label="Close story">×</button>{storyViewer.ownerId === String(user.id) && <button onClick={() => deleteStory(storyViewer)} aria-label="Delete story">⌫</button>}</div></div><div className="story-viewer-media" onPointerDown={handleStoryPointerDown} onPointerUp={handleStoryPointerUp} onPointerCancel={() => { storySwipeStartX.current = null; }}><StoryCubeTransition storyKey={storyViewer.id} direction={storyDirection}>{storyViewer.mediaType === "video" ? <video src={storyViewer.image} controls autoPlay muted playsInline /> : storyViewer.mediaType === "text" ? <p>{storyViewer.text}</p> : <img src={storyViewer.image} alt={`${storyViewer.name}'s story`} />}</StoryCubeTransition><button className="story-nav story-nav-prev" onClick={() => navigateStory(-1)} aria-label="Previous story">‹</button><button className="story-nav story-nav-next" onClick={() => navigateStory(1)} aria-label="Next story">›</button></div>{storyViewer.text && storyViewer.mediaType !== "text" && <p>{storyViewer.text}</p>}<div className="story-reactions-row" role="group" aria-label="React to story">{["❤️", "🔥", "👏", "😂", "😮", "🎉"].map((emoji) => <button key={emoji} type="button" className="story-react-btn" onClick={() => reactToStory(storyViewer, emoji)} aria-label={`React with ${emoji}`}>{emoji}</button>)}</div><form className="story-reply-form" onSubmit={(event) => replyToStory(event, storyViewer)}><input value={storyReplyText} onChange={(event) => setStoryReplyText(event.target.value)} placeholder={`Reply to ${storyViewer.name}'s story...`} maxLength={300} aria-label="Reply to story" /><button type="submit" disabled={storyReplyBusy || !storyReplyText.trim()}>Send</button></form><div className="story-progress"><span /></div></div></div>}
    </div>
  );
}

function ProfileView({ user, posts, reels, savedPosts, onEditProfile, onOpenPost }) {
  const [selectedTab, setSelectedTab] = useState("posts");
  const [ownProfilePosts, setOwnProfilePosts] = useState([]);
  const [ownProfileReels, setOwnProfileReels] = useState([]);
  const [taggedPosts, setTaggedPosts] = useState([]);
  const [taggedError, setTaggedError] = useState("");
  useEffect(() => {
    let active = true;
    apiFetch(`/api/users/username/${encodeURIComponent(user.username)}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Unable to load tagged posts.");
        if (active) {
          setOwnProfilePosts((data.posts || []).map((post) => mapPost(post, user.id)));
          setOwnProfileReels((data.reels || []).map((reel) => ({
            id: String(reel._id),
            userId: String(reel.user?._id || reel.user),
            image: reel.video,
            mediaType: "reel",
            caption: reel.caption || "",
            media: [{ url: reel.video, mediaType: "video" }]
          })));
          setTaggedPosts((data.taggedPosts || []).map((post) => mapPost(post, user.id)));
        }
      })
      .catch((error) => { if (active) setTaggedError(error.message || "Unable to load tagged posts."); });
    return () => { active = false; };
  }, [user.id, user.username]);
  const userPosts = [...new Map([
    ...ownProfilePosts,
    ...posts.filter((post) => post.userId === String(user.id))
  ].map((post) => [post.id, post])).values()];
  const profilePosts = userPosts.filter((post) => post.mediaType !== "reel");
  const profileReels = [
    ...userPosts.filter((post) => post.mediaType === "reel"),
    ...ownProfileReels,
    ...reels.filter((reel) => String(reel.user?._id || reel.user) === String(user.id)).map((reel) => ({
      id: String(reel._id),
      image: reel.video,
      mediaType: "reel",
      caption: reel.caption || ""
    }))
  ].filter((reel, index, current) => current.findIndex((item) => item.id === reel.id) === index);
  const tabPosts = selectedTab === "posts" ? profilePosts
    : selectedTab === "reels" ? profileReels
      : selectedTab === "tagged" ? taggedPosts
        : savedPosts;
  return (
    <section className="profile-page">
      <div className="profile-page-cover" style={user.coverImage ? { backgroundImage: `url(${JSON.stringify(user.coverImage)})` } : undefined} />
      <div className="profile-page-header">
        <span className="profile-avatar-orbit profile-page-avatar-orbit">{user.profilePicture ? <img className="avatar profile-page-avatar" src={user.profilePicture} alt="" /> : <span className="avatar profile-page-avatar">{(user.name || "YU").slice(0, 2).toUpperCase()}</span>}</span>
        <div>
          <p className="eyebrow">YOUR SPACE</p>
          <h1>{user.name}{user.isVerified && <span className="verified-badge" aria-label="Verified account">✓</span>}</h1>
          <p>@{user.username}</p>
          {user.bio && <p className="profile-bio">{user.bio}</p>}
          {user.website && <a className="profile-website" href={user.website} target="_blank" rel="noreferrer">{user.website}</a>}
          <div className="profile-page-stats">
            <b>{userPosts.length}<span>Posts</span></b>
            <b>{user.followersCount || 0}<span>Followers</span></b>
            <b>{user.followingCount || 0}<span>Following</span></b>
          </div>
        </div>
        <button className="outline-button" onClick={onEditProfile}>Edit profile</button>
      </div>
      <StoryHighlights username={user.username} isOwner />
      <div className="profile-tabs">
        <button className={selectedTab === "posts" ? "active" : ""} onClick={() => setSelectedTab("posts")}>▦ Posts</button>
        <button className={selectedTab === "reels" ? "active" : ""} onClick={() => setSelectedTab("reels")}>▷ Reels ({profileReels.length})</button>
        <button className={selectedTab === "tagged" ? "active" : ""} onClick={() => setSelectedTab("tagged")}>◇ Tagged</button>
        <button className={selectedTab === "saved" ? "active" : ""} onClick={() => setSelectedTab("saved")}>▱ Saved</button>
      </div>
      {selectedTab === "tagged" && taggedError && <p className="settings-error" role="alert">{taggedError}</p>}
      <div className="profile-grid">
        {tabPosts.map((post) => {
          const firstMedia = post.media?.[0];
          const mediaUrl = firstMedia?.url || post.image;
          const type = firstMedia?.mediaType || post.mediaType;
          return <TiltCard className="profile-tile" key={post.id}><button type="button" aria-label={post.caption || "Open profile post"} onClick={() => onOpenPost?.(post)}>{type === "reel" || type === "video" ? <video src={mediaUrl} muted playsInline /> : <img src={mediaUrl} alt={post.caption || "Profile post"} />}</button></TiltCard>;
        })}
      </div>
      {!tabPosts.length && <p className="empty-state">{selectedTab === "saved" ? "You haven’t saved any posts yet." : selectedTab === "reels" ? "You haven’t published any reels yet." : selectedTab === "tagged" ? "Posts you’re tagged in will appear here." : "You haven’t published any posts yet."}</p>}
    </section>
  );
}

export default App;
