import React, { useEffect, useState } from "react";
import Login from "./components/Login";
import Signup from "./components/Signup";
import ChatWorkspace from "./components/ChatWorkspace";
import AIChat from "./components/AIChat";
import { AccountCenterView, DashboardView, ExploreView, LocationView, ReelsView, SettingsView } from "./components/FeatureViews";
import "./App.css";

const demoPosts = [
  {
    id: "demo-1",
    author: "Maya Chen",
    handle: "mayamakes",
    avatar: "MC",
    time: "18 min ago",
    image: "https://images.unsplash.com/photo-1518005020951-eccb494ad742?auto=format&fit=crop&w=1100&q=85",
    caption: "A little more color in the everyday. What are you making space for this week?",
    likes: 248,
    comments: 18,
    liked: false
  },
  {
    id: "demo-2",
    author: "Noah Williams",
    handle: "noahoutside",
    avatar: "NW",
    time: "1 hr ago",
    image: "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1100&q=85",
    caption: "Offline for a while. The view was worth it.",
    likes: 391,
    comments: 27,
    liked: false
  },
  {
    id: "demo-3",
    author: "Iris Tan",
    handle: "irisinmotion",
    avatar: "IT",
    time: "3 hrs ago",
    mediaType: "reel",
    image: "https://videos.pexels.com/video-files/3129595/3129595-hd_1920_1080_25fps.mp4",
    poster: "https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&w=1100&q=85",
    caption: "A tiny studio reset before the next big idea.",
    likes: 182,
    comments: 12,
    liked: false
  }
];

const suggestions = [
  { name: "Lena Ortiz", handle: "lenasketch", avatar: "LO" },
  { name: "Arjun Mehta", handle: "arjunbuilds", avatar: "AM" },
  { name: "Sofia Park", handle: "sofiapark", avatar: "SP" }
];

const trendingTopics = [
  { label: "#slowmornings", count: "2.4k posts" },
  { label: "#madeinyuwa", count: "1.8k posts" },
  { label: "#weekendoutside", count: "936 posts" }
];

const demoStories = [
  { name: "Maya", handle: "mayamakes", avatar: "MC", image: "https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=500&q=85" },
  { name: "Noah", handle: "noahoutside", avatar: "NW", image: "https://images.unsplash.com/photo-1500534623283-312aade485b7?auto=format&fit=crop&w=500&q=85" },
  { name: "Lena", handle: "lenasketch", avatar: "LO", image: "https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=500&q=85" }
];

function App() {
  const [page, setPage] = useState("login");
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("yuwa-user")) || null;
    } catch (error) {
      return null;
    }
  });
  const [posts, setPosts] = useState(demoPosts);
  const [commentsByPost, setCommentsByPost] = useState({});
  const [openComments, setOpenComments] = useState({});
  const [commentDrafts, setCommentDrafts] = useState({});
  const [stories, setStories] = useState(demoStories);
  const [activeTab, setActiveTab] = useState("home");
  const [composerOpen, setComposerOpen] = useState(false);
  const [newPost, setNewPost] = useState({ image: "", caption: "", hashtags: "", location: "", mediaType: "photo", mode: "post", fileName: "" });
  const [notice, setNotice] = useState("");
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [notificationCount, setNotificationCount] = useState(3);
  const [storyViewer, setStoryViewer] = useState(null);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem("yuwa-theme") === "dark");
  const [searchQuery, setSearchQuery] = useState("");
  const [savedPosts, setSavedPosts] = useState([]);
  const [locationId, setLocationId] = useState(null);

  useEffect(() => {
    if (!user) return undefined;
    const timer = setTimeout(() => setNotificationOpen(true), 2000);
    return () => clearTimeout(timer);
  }, [user]);

  useEffect(() => {
    const removeExpiredStories = () => {
      const now = Date.now();
      setStories((currentStories) => currentStories.filter((story) => !story.expiresAt || story.expiresAt > now));
      setStoryViewer((currentStory) => currentStory && currentStory.expiresAt && currentStory.expiresAt <= now ? null : currentStory);
    };

    removeExpiredStories();
    const cleanupTimer = setInterval(removeExpiredStories, 60 * 1000);
    return () => clearInterval(cleanupTimer);
  }, []);

  useEffect(() => {
    if (!user) return;

    fetch("http://localhost:4000/api/posts")
      .then((response) => (response.ok ? response.json() : []))
      .then((apiPosts) => {
        if (apiPosts.length) {
          setPosts(apiPosts.map((post) => ({
            id: post._id,
            author: post.user?.name || post.user?.username || "Yuwa member",
            handle: post.user?.email?.split("@")[0] || "member",
            avatar: (post.user?.name || "YM").slice(0, 2).toUpperCase(),
            time: "Recently",
            image: post.image,
            mediaType: post.mediaType || "photo",
            caption: post.caption,
            likes: post.likes?.length || 0,
            comments: post.comments?.length || 0,
            liked: false
          })));
          setCommentsByPost((currentComments) => ({
            ...currentComments,
            ...Object.fromEntries(apiPosts.map((post) => [post._id, (post.comments || []).map((comment) => ({
              id: comment._id,
              author: comment.user?.name || "Yuwa member",
              avatar: (comment.user?.name || "YM").slice(0, 2).toUpperCase(),
              text: comment.text,
              time: "Recently"
            }))]))
          }));
        }
      })
      .catch(() => setNotice("You are viewing the community preview."));
  }, [user]);

  useEffect(() => {
    if (!user) return;
    fetch("http://localhost:4000/api/notifications", {
      headers: { Authorization: `Bearer ${localStorage.getItem("token") || ""}` }
    })
      .then((response) => (response.ok ? response.json() : []))
      .then((notifications) => setNotificationCount(notifications.filter((notification) => !notification.read).length))
      .catch(() => undefined);
  }, [user]);

  const enterApp = (loggedInUser, token) => {
    setUser(loggedInUser);
    localStorage.setItem("yuwa-user", JSON.stringify(loggedInUser));
    if (token) localStorage.setItem("token", token);
  };

  const toggleLike = (id) => {
    setPosts((currentPosts) => currentPosts.map((post) => post.id === id
      ? { ...post, liked: !post.liked, likes: post.likes + (post.liked ? -1 : 1) }
      : post));
  };

  const deletePost = async (post) => {
    if (!window.confirm("Delete this post permanently?")) return;
    if (!String(post.id).startsWith("local-") && !String(post.id).startsWith("demo-")) {
      const response = await fetch(`http://localhost:4000/api/posts/${post.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${localStorage.getItem("token") || ""}` }
      });
      if (!response.ok) {
        setNotice("Unable to delete this post.");
        return;
      }
    }
    setPosts((currentPosts) => currentPosts.filter((currentPost) => currentPost.id !== post.id));
    setSavedPosts((currentSaved) => currentSaved.filter((saved) => saved.id !== post.id));
    setNotice("Post deleted.");
  };

  const deleteComment = async (post, comment) => {
    if (!window.confirm("Delete this comment?")) return;
    if (!String(comment.id).startsWith("local-comment-")) {
      const response = await fetch(`http://localhost:4000/api/posts/${post.id}/comments/${comment.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${localStorage.getItem("token") || ""}` }
      });
      if (!response.ok) {
        setNotice("Unable to delete this comment.");
        return;
      }
    }
    setCommentsByPost((current) => ({ ...current, [post.id]: (current[post.id] || []).filter((item) => item.id !== comment.id) }));
    setPosts((current) => current.map((item) => item.id === post.id ? { ...item, comments: Math.max(0, item.comments - 1) } : item));
  };

  const deleteAccount = async () => {
    if (!window.confirm("Delete your Yuwa account permanently?")) return;
    const response = await fetch("http://localhost:4000/api/users/account", {
      method: "DELETE",
      headers: { Authorization: `Bearer ${localStorage.getItem("token") || ""}` }
    });
    if (!response.ok) {
      setNotice("Unable to delete your account.");
      return;
    }
    localStorage.removeItem("token");
    localStorage.removeItem("yuwa-user");
    setUser(null);
  };

  const submitComment = async (event, post) => {
    event.preventDefault();
    const text = (commentDrafts[post.id] || "").trim();
    if (!text) return;

    const comment = {
      id: `local-comment-${Date.now()}`,
      author: user?.name || "You",
      avatar: (user?.name || "You").slice(0, 2).toUpperCase(),
      text,
      time: "Just now"
    };
    setCommentsByPost((currentComments) => ({ ...currentComments, [post.id]: [...(currentComments[post.id] || []), comment] }));
    setPosts((currentPosts) => currentPosts.map((currentPost) => currentPost.id === post.id ? { ...currentPost, comments: currentPost.comments + 1 } : currentPost));
    setCommentDrafts((currentDrafts) => ({ ...currentDrafts, [post.id]: "" }));

    if (!String(post.id).startsWith("local-") && !String(post.id).startsWith("demo-")) {
      try {
        await fetch(`http://localhost:4000/api/posts/${post.id}/comments`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("token") || ""}` },
          body: JSON.stringify({ user: user?.id, text })
        });
      } catch (error) {
        // Keep the comment visible if the API is unavailable.
      }
    }
  };

  const publishPost = async (event) => {
    event.preventDefault();
    if (!newPost.image.trim()) {
      setNotice("Add an image URL to publish your post.");
      return;
    }

    const localPost = {
      id: `local-${Date.now()}`,
      author: user?.name || "You",
      handle: user?.email?.split("@")[0] || "you",
      avatar: (user?.name || "You").slice(0, 2).toUpperCase(),
      time: "Just now",
      image: newPost.image,
      mediaType: newPost.mediaType,
      poster: newPost.mediaType === "reel" ? newPost.image : undefined,
      caption: newPost.caption,
      hashtags: newPost.hashtags.split(/[\s,]+/).filter(Boolean),
      location: newPost.location,
      likes: 0,
      comments: 0,
      liked: false
    };

    if (newPost.mode === "story") {
      setStories((currentStories) => [{
        name: "You",
        handle: "your story",
        avatar: (user?.name || "You").slice(0, 2).toUpperCase(),
        image: newPost.image,
        mediaType: newPost.mediaType,
        expiresAt: Date.now() + (10 * 60 * 60 * 1000)
      }, ...currentStories]);
      setNewPost({ image: "", caption: "", hashtags: "", location: "", mediaType: "photo", mode: "post", fileName: "" });
      setComposerOpen(false);
      setNotice("Your story is live for 10 hours.");
      return;
    }

    try {
      const response = await fetch("http://localhost:4000/api/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("token") || ""}` },
        body: JSON.stringify({ user: user?.id, image: newPost.image, caption: newPost.caption, mediaType: newPost.mediaType, hashtags: newPost.hashtags.split(/[\s,]+/).filter(Boolean), location: newPost.location })
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setNotice(data.message || "Your post could not be published.");
        return;
      }
    } catch (error) {
      setNotice("Unable to connect to Yuwa. Your post was not published.");
      return;
    }

    setPosts((currentPosts) => [localPost, ...currentPosts]);
    setNewPost({ image: "", caption: "", hashtags: "", location: "", mediaType: "photo", mode: "post", fileName: "" });
    setComposerOpen(false);
    setNotice("Your post is live.");
  };

  const selectMedia = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const mediaType = file.type.startsWith("video/") ? "reel" : "photo";
    const reader = new FileReader();
    reader.onload = () => setNewPost((current) => ({ ...current, image: reader.result, mediaType, fileName: file.name }));
    reader.readAsDataURL(file);
  };

  const ownStory = stories.find((story) => story.handle === "your story");

  const handleAIAction = (action) => {
    if (action === "composer") setComposerOpen(true);
    if (action === "messages") setActiveTab("messages");
    if (action === "notifications") openNotifications();
  };

  const filteredPosts = posts.filter((post) => {
    if (activeTab === "reels" && post.mediaType !== "reel") return false;
    const query = searchQuery.trim().toLowerCase();
    if (!query) return true;
    return `${post.author} ${post.handle} ${post.caption}`.toLowerCase().includes(query);
  });

  const toggleSaved = (post) => {
    setSavedPosts((current) => current.some((saved) => saved.id === post.id)
      ? current.filter((saved) => saved.id !== post.id)
      : [...current, post]);
  };

  const startCreate = () => {
    setNewPost({ image: "", caption: "", hashtags: "", location: "", mediaType: "photo", mode: "post", fileName: "" });
    setComposerOpen(true);
  };

  const toggleDarkMode = () => {
    setDarkMode((current) => {
      const next = !current;
      localStorage.setItem("yuwa-theme", next ? "dark" : "light");
      return next;
    });
  };

  const openNotifications = () => {
    setNotificationOpen(true);
    setNotificationCount(0);
    fetch("http://localhost:4000/api/notifications/read", {
      method: "PATCH",
      headers: { Authorization: `Bearer ${localStorage.getItem("token") || ""}` }
    }).catch(() => undefined);
  };

  const editProfile = async () => {
    const name = window.prompt("Display name", user.name || "");
    if (name === null || !name.trim()) return;
    const bio = (window.prompt("Bio", user.bio || "") ?? user.bio) || "";
    try {
      const response = await fetch("http://localhost:4000/api/users/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("token") || ""}` },
        body: JSON.stringify({ name: name.trim(), bio: bio.trim() })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message);
      setUser(data.user);
      localStorage.setItem("yuwa-user", JSON.stringify(data.user));
      setNotice("Profile updated.");
    } catch (error) {
      setNotice(error.message || "Unable to update profile.");
    }
  };

  if (!user) {
    return (
      <div className="auth-page">
        <div className="auth-brand">yuwa<span>.</span></div>
        {page === "login"
          ? <Login onSignup={() => setPage("signup")} onLogin={enterApp} />
          : <Signup onLogin={() => setPage("login")} onSignup={enterApp} />}
        <p className="auth-footer">A softer place to share what matters.</p>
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
      {notificationOpen && <aside className="notification-pop" role="status"><div className="notification-icon">♡</div><div><strong>Welcome back to Yuwa</strong><p>You have new community updates waiting.</p></div><button aria-label="Close notifications" onClick={() => setNotificationOpen(false)}>×</button></aside>}

      <main className={`layout ${activeTab === "messages" ? "chat-layout" : ""} ${activeTab === "ai" ? "ai-layout" : ""}`}>
        <aside className="sidebar">
          <nav>
            <button className={activeTab === "home" ? "nav-item active" : "nav-item"} onClick={() => setActiveTab("home")}><span>⌂</span> Home</button>
            <button className={activeTab === "search" ? "nav-item active" : "nav-item"} onClick={() => setActiveTab("search")}><span>⌕</span> Search</button>
            <button className={activeTab === "explore" ? "nav-item active" : "nav-item"} onClick={() => setActiveTab("explore")}><span>◈</span> Explore</button>
            <button className={activeTab === "reels" ? "nav-item active" : "nav-item"} onClick={() => setActiveTab("reels")}><span>▷</span> Reels</button>
            <button className={activeTab === "messages" ? "nav-item active" : "nav-item"} onClick={() => setActiveTab("messages")}><span>✧</span> Messages <b>3</b></button>
            <button className={activeTab === "ai" ? "nav-item active" : "nav-item"} onClick={() => setActiveTab("ai")}><span>✦</span> AI assistant</button>
            <button className="nav-item" onClick={() => { setActiveTab("saved"); setNotice(savedPosts.length ? `${savedPosts.length} saved post${savedPosts.length === 1 ? "" : "s"}.` : "No saved posts yet."); }}><span>▱</span> Saved</button>
            <button className="nav-item" onClick={openNotifications}><span>♡</span> Notifications</button>
            <button className="nav-item" onClick={startCreate}><span>＋</span> Create</button>
            <button className={activeTab === "profile" ? "nav-item active" : "nav-item"} onClick={() => setActiveTab("profile")}><span>◉</span> Profile</button>
            <button className={activeTab === "dashboard" ? "nav-item active" : "nav-item"} onClick={() => setActiveTab("dashboard")}><span>▥</span> Dashboard</button>
          </nav>
          <div className="sidebar-bottom"><button className="nav-item" onClick={toggleDarkMode}><span>{darkMode ? "☀" : "◐"}</span> {darkMode ? "Light mode" : "Dark mode"}</button><button className="nav-item" onClick={() => setActiveTab("settings")}><span>⚙</span> Settings</button><button className="nav-item" onClick={deleteAccount}><span>⌫</span> Delete account</button><button className="nav-item logout" onClick={() => { localStorage.removeItem("yuwa-user"); setUser(null); }}>↪ Log out</button></div>
        </aside>

        {activeTab === "messages" ? <ChatWorkspace user={user} /> : activeTab === "ai" ? <AIChat onAction={handleAIAction} /> : activeTab === "dashboard" ? <DashboardView /> : activeTab === "settings" ? <SettingsView onAccountCenter={() => setActiveTab("account-center")} /> : activeTab === "account-center" ? <AccountCenterView /> : activeTab === "location" ? <LocationView locationId={locationId} /> : activeTab === "explore" || activeTab === "search" ? <ExploreView onOpenLocation={(id) => { setLocationId(id); setActiveTab("location"); }} /> : activeTab === "reels" ? <ReelsView /> : activeTab === "profile" ? <section className="profile-page"><div className="profile-page-header"><span className="avatar profile-page-avatar">{(user.name || "YU").slice(0, 2).toUpperCase()}</span><div><p className="eyebrow">YOUR SPACE</p><h1>{user.name || "Your profile"}</h1><p>@{user.email?.split("@")[0] || "you"} · Building a softer internet.</p><div className="profile-page-stats"><b>{posts.filter((post) => post.handle === (user.email?.split("@")[0] || "you")).length}<span>Posts</span></b><b>1.2k<span>Followers</span></b><b>184<span>Following</span></b></div></div><button className="outline-button" onClick={editProfile}>Edit profile</button></div><div className="profile-tabs"><button className="active">▦ Posts</button><button onClick={() => setActiveTab("reels")}>▷ Reels</button><button onClick={() => setActiveTab("saved")}>▱ Saved</button></div><div className="profile-grid">{posts.filter((post) => post.mediaType !== "reel").map((post) => <button key={post.id} onClick={() => setActiveTab("home")}><img src={post.image} alt={post.caption || "Profile post"} /></button>)}</div></section> : <section className="feed">
          <div className="feed-heading"><div><p className="eyebrow">{activeTab === "reels" ? "VIDEO JOURNAL" : activeTab === "search" ? "FIND YOUR PEOPLE" : "YOUR COMMUNITY"}</p><h1>{activeTab === "explore" ? "Explore ideas" : activeTab === "reels" ? "Reels" : activeTab === "search" ? "Search Yuwa" : activeTab === "saved" ? "Saved posts" : "Your daily dose"}</h1></div><button className="primary-button" onClick={startCreate}><span>＋</span> Create post</button></div>
          <div className="story-row"><button className={`story add-story ${ownStory ? "has-story" : ""}`} onClick={() => ownStory ? setStoryViewer(ownStory) : setComposerOpen(true)}>{ownStory ? <span className="story-ring"><img src={ownStory.image} alt="Your story" /></span> : <span>＋</span>}<small>Your story</small></button>{stories.filter((story) => story !== ownStory).map((story) => <button className="story story-with-image" key={`${story.handle}-${story.image}`} onClick={() => setStoryViewer(story)}><span className="story-ring"><img src={story.image} alt="" /><span className="avatar">{story.avatar}</span></span><small>{story.handle}</small></button>)}</div>
          {notice && <div className="notice" role="status">{notice}<button onClick={() => setNotice("")}>×</button></div>}
          <div className="post-list">{(activeTab === "saved" ? savedPosts : filteredPosts).map((post) => <article className="post-card" key={post.id}>
            <div className="post-header"><span className="avatar">{post.avatar}</span><div><strong>{post.author}</strong><span>@{post.handle} · {post.time}</span></div>{post.handle === (user.email?.split("@")[0] || "you") && <button className="more-button" aria-label="Delete post" onClick={() => deletePost(post)}>⌫</button>}</div>
            <p className="post-caption">{post.caption}</p>{post.mediaType === "reel" ? <video className="post-image" src={post.image} poster={post.poster} controls autoPlay loop muted playsInline aria-label={post.caption || "Community reel"} /> : <img className="post-image" src={post.image} alt={post.caption || "Community post"} />}
            <div className="post-actions"><button className={post.liked ? "liked" : ""} onClick={() => toggleLike(post.id)}>♡ <span>{post.likes}</span></button><button onClick={() => setOpenComments((current) => ({ ...current, [post.id]: !current[post.id] }))}>◌ <span>{post.comments}</span></button><button onClick={() => setNotice("Post link copied to share.")}>↗ <span>Share</span></button><button className={savedPosts.some((saved) => saved.id === post.id) ? "saved" : ""} onClick={() => toggleSaved(post)} aria-label="Save post">▱</button></div>
            {openComments[post.id] && <section className="comments-section"><div className="comments-list">{(commentsByPost[post.id] || []).length ? commentsByPost[post.id].map((comment) => <div className="comment" key={comment.id}><span className="avatar comment-avatar">{comment.avatar}</span><div><strong>{comment.author}</strong><p>{comment.text}</p><small>{comment.time}</small></div>{(comment.author === (user.name || "You") || post.handle === (user.email?.split("@")[0] || "you")) && <button className="comment-delete" onClick={() => deleteComment(post, comment)} aria-label="Delete comment">×</button>}</div>) : <p className="empty-comments">Be the first to comment.</p>}</div><form className="comment-form" onSubmit={(event) => submitComment(event, post)}><span className="avatar comment-avatar">{(user.name || "YU").slice(0, 2).toUpperCase()}</span><input value={commentDrafts[post.id] || ""} onChange={(event) => setCommentDrafts((current) => ({ ...current, [post.id]: event.target.value }))} placeholder="Write a comment..." aria-label={`Comment on ${post.author}'s post`} /><button type="submit" aria-label="Post comment">↗</button></form></section>}
          </article>)}</div>
        </section>}

        <aside className="right-rail"><section className="profile-card"><div className="profile-cover" /><span className="avatar profile-avatar">{(user.name || "YU").slice(0, 2).toUpperCase()}</span><h2>{user.name || "Your profile"}</h2><p>@{user.email?.split("@")[0] || "you"}</p><div className="profile-stats"><b>24<span>Posts</span></b><b>1.2k<span>Followers</span></b><b>184<span>Following</span></b></div><button className="outline-button" onClick={() => setActiveTab("profile")}>View profile</button></section><section className="suggestions"><div className="section-title"><h2>People to follow</h2><button>See all</button></div>{suggestions.map((suggestion) => <div className="suggestion" key={suggestion.handle}><span className="avatar">{suggestion.avatar}</span><div><strong>{suggestion.name}</strong><span>@{suggestion.handle}</span></div><button onClick={() => setNotice(`Following ${suggestion.name}`)}>Follow</button></div>)}</section><section className="trending"><div className="section-title"><h2>Trending on Yuwa</h2><button onClick={() => setActiveTab("explore")}>Explore</button></div>{trendingTopics.map((topic) => <button className="trend-row" key={topic.label} onClick={() => { setActiveTab("search"); setSearchQuery(topic.label); }}><strong>{topic.label}</strong><span>{topic.count}</span></button>)}</section></aside>
      </main>

      {composerOpen && <div className="modal-backdrop" onClick={() => setComposerOpen(false)}><form className="composer" onSubmit={publishPost} onClick={(event) => event.stopPropagation()}><div className="modal-heading"><div><p className="eyebrow">SHARE SOMETHING</p><h2>{newPost.mode === "story" ? "Add to your story" : "Create a post"}</h2></div><button type="button" className="close-button" onClick={() => setComposerOpen(false)}>×</button></div><div className="composer-tabs"><button type="button" className={newPost.mode === "post" ? "active" : ""} onClick={() => setNewPost({ ...newPost, mode: "post" })}>Feed post</button><button type="button" className={newPost.mode === "story" ? "active" : ""} onClick={() => setNewPost({ ...newPost, mode: "story" })}>Story</button></div><div className="media-types"><button type="button" className={newPost.mediaType === "photo" ? "active" : ""} onClick={() => setNewPost({ ...newPost, mediaType: "photo" })}>◫ Photo</button><button type="button" className={newPost.mediaType === "reel" ? "active" : ""} onClick={() => setNewPost({ ...newPost, mediaType: "reel" })}>▶ Reel</button></div><label className="file-drop">{newPost.fileName ? `Selected: ${newPost.fileName}` : "Choose a photo or video from your device"}<input type="file" accept={newPost.mediaType === "reel" ? "video/*" : "image/*"} onChange={selectMedia} /></label><label>Or paste a media URL<input value={newPost.fileName ? "" : newPost.image} onChange={(event) => setNewPost({ ...newPost, image: event.target.value, fileName: "" })} placeholder="https://..." required={!newPost.fileName} /></label>{newPost.image && <div className="media-preview">{newPost.mediaType === "reel" ? <video src={newPost.image} controls muted playsInline /> : <img src={newPost.image} alt="Preview" />}</div>}<label>Location<input value={newPost.location} onChange={(event) => setNewPost({ ...newPost, location: event.target.value })} placeholder="Add a city, area, or landmark" /><button type="button" className="location-permission" onClick={() => navigator.geolocation?.getCurrentPosition(() => setNotice("Approximate location permission granted. Add the place name before publishing."), () => setNotice("Location permission was denied. You can enter a place manually."))}>⌖ Use current area</button></label><label>Caption<textarea value={newPost.caption} onChange={(event) => setNewPost({ ...newPost, caption: event.target.value })} placeholder="What is on your mind? #hashtag @mention" rows="3" /></label><div className="advanced-options"><label><input type="checkbox" defaultChecked /> Allow comments</label><label><input type="checkbox" /> Hide like count</label><label><input type="checkbox" defaultChecked /> Allow sharing</label><label><input type="checkbox" defaultChecked /> Allow remix</label></div><button className="primary-button" type="submit">{newPost.mode === "story" ? "Share story" : "Publish post"} <span>↗</span></button></form></div>}
      {storyViewer && <div className="story-viewer" onClick={() => setStoryViewer(null)}><div className="story-viewer-card" onClick={(event) => event.stopPropagation()}><div className="story-viewer-top"><div><strong>{storyViewer.name}'s story</strong><small>Just now</small></div><div><button onClick={() => setStoryViewer(null)} aria-label="Close story">×</button>{storyViewer.handle === "your story" && <button onClick={() => { if (window.confirm("Delete this story?")) { setStories((current) => current.filter((story) => story !== storyViewer)); setStoryViewer(null); } }} aria-label="Delete story">⌫</button>}</div></div>{storyViewer.mediaType === "reel" ? <video src={storyViewer.image} controls autoPlay muted playsInline /> : <img src={storyViewer.image} alt={`${storyViewer.name}'s story`} />}<div className="story-progress"><span /></div></div></div>}
    </div>
  );
}

export default App;