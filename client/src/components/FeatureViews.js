import React, { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "../api";
import TiltCard from "./TiltCard";
import MediaCarousel from "./MediaCarousel";
import RichText from "./RichText";
import StoryHighlights from "./StoryHighlights";
import SkeletonCard from "./SkeletonCard";

function PageFrame({ eyebrow, title, children, action }) {
    return <section className="feature-page"><div className="feature-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1></div>{action}</div>{children}</section>;
}

export function DashboardView() {
    const [data, setData] = useState(null);
    useEffect(() => { apiFetch("/api/settings/dashboard").then((response) => response.ok ? response.json() : null).then(setData).catch(() => undefined); }, []);
    const metrics = data ? [["Views", data.views], ["Reach", data.reach], ["Engagement", data.engagement], ["Likes", data.likes], ["Comments", data.comments], ["Followers", data.followers]] : [];
    return <PageFrame eyebrow="YOUR YUWA DASHBOARD" title="See what is moving" action={<span className="feature-period">Last 30 days</span>}>
        <div className="metric-grid">{metrics.map(([label, value]) => <article className="metric-card" key={label}><span>{label}</span><strong>{value}</strong><small>Across your Yuwa activity</small></article>)}</div>
        <section className="chart-panel"><div className="section-title"><h2>Post performance</h2><span>{data?.posts || 0} posts</span></div><div className="bar-chart">{(data?.series || []).map((item) => <div className="bar-column" key={item.date}><div className="bar" style={{ height: `${Math.max(12, Math.min(100, item.likes * 8 + item.comments * 4))}%` }} /><small>{new Date(item.date).toLocaleDateString([], { month: "short", day: "numeric" })}</small></div>)}</div>{!data?.series?.length && <p className="empty-state">Publish a post to start seeing your analytics.</p>}</section>
        <div className="analytics-grid"><article><strong>Reel analytics</strong><p>Views and completion insights will appear here as your video library grows.</p></article><article><strong>Story analytics</strong><p>Track viewers, replies, and reactions from your active stories.</p></article></div>
    </PageFrame>;
}

export function SettingsView({ user, onAccountCenter, onEditProfile, onNavigate, onOpenNotifications }) {
    const [followRequests, setFollowRequests] = useState([]);
    const [closeFriends, setCloseFriends] = useState([]);
    const [closeFriendsLoading, setCloseFriendsLoading] = useState(true);
    const [closeFriendsSaving, setCloseFriendsSaving] = useState("");
    const [closeFriendsError, setCloseFriendsError] = useState("");
    const [isPrivate, setIsPrivate] = useState(Boolean(user?.isPrivate));
    const [privacyMessage, setPrivacyMessage] = useState("");
    const [privacySaving, setPrivacySaving] = useState(false);
    const [restrictedUsers, setRestrictedUsers] = useState([]);
    const [restrictedBusy, setRestrictedBusy] = useState("");
    const [blockedUsers, setBlockedUsers] = useState([]);
    const [blockedBusy, setBlockedBusy] = useState("");
    useEffect(() => {
        apiFetch("/api/users/follow-requests")
            .then(async (response) => {
                const data = await response.json();
                if (!response.ok) throw new Error(data.message || "Unable to load follow requests.");
                setFollowRequests(data.requests || []);
            })
            .catch((error) => setPrivacyMessage(error.message));
    }, []);
    useEffect(() => {
        let active = true;
        apiFetch("/api/users/restricted")
            .then(async (response) => {
                const data = await response.json();
                if (response.ok && active) setRestrictedUsers(data.users || []);
            })
            .catch(() => undefined);
        apiFetch("/api/users/blocked")
            .then(async (response) => {
                const data = await response.json();
                if (response.ok && active) setBlockedUsers(data.users || []);
            })
            .catch(() => undefined);
        return () => { active = false; };
    }, []);
    useEffect(() => {
        let active = true;
        apiFetch("/api/users/close-friends")
            .then(async (response) => {
                const data = await response.json();
                if (!response.ok) throw new Error(data.message || "Unable to load close friends.");
                if (active) setCloseFriends(data.friends || []);
            })
            .catch((error) => { if (active) setCloseFriendsError(error.message); })
            .finally(() => { if (active) setCloseFriendsLoading(false); });
        return () => { active = false; };
    }, []);
    useEffect(() => { setIsPrivate(Boolean(user?.isPrivate)); }, [user?.isPrivate]);
    const respondToFollowRequest = async (request, action) => {
        try {
            const response = await apiFetch(`/api/users/${request.follower._id}/follow/${action}`, { method: "POST" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to update follow request.");
            setFollowRequests((current) => current.filter((item) => item._id !== request._id));
        } catch (error) {
            setPrivacyMessage(error.message || "Unable to update follow request.");
        }
    };
    const updatePrivacy = async (event) => {
        const nextValue = event.target.checked;
        setPrivacySaving(true);
        setPrivacyMessage("");
        try {
            const response = await apiFetch("/api/settings/privacy", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ isPrivate: nextValue })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to update privacy.");
            setIsPrivate(data.user.isPrivate);
        } catch (error) {
            setPrivacyMessage(error.message || "Unable to update privacy.");
        } finally {
            setPrivacySaving(false);
        }
    };
    const toggleCloseFriend = async (friend) => {
        setCloseFriendsSaving(String(friend._id));
        setCloseFriendsError("");
        try {
            const response = await apiFetch(`/api/users/close-friends/${friend._id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ closeFriend: !friend.isCloseFriend })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to update close friends.");
            setCloseFriends((current) => current.map((item) => item._id === friend._id
                ? { ...item, isCloseFriend: data.closeFriend }
                : item));
        } catch (error) {
            setCloseFriendsError(error.message || "Unable to update close friends.");
        } finally {
            setCloseFriendsSaving("");
        }
    };
    const unrestrictUser = async (targetUser) => {
        setRestrictedBusy(String(targetUser._id));
        try {
            const response = await apiFetch(`/api/users/${targetUser._id}/restrict`, { method: "POST" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to update restrict status.");
            if (!data.restricted) {
                setRestrictedUsers((current) => current.filter((item) => String(item._id) !== String(targetUser._id)));
            }
        } catch (error) {
            setPrivacyMessage(error.message || "Unable to update restrict status.");
        } finally {
            setRestrictedBusy("");
        }
    };
    const unblockUser = async (targetUser) => {
        setBlockedBusy(String(targetUser._id));
        try {
            const response = await apiFetch(`/api/users/${targetUser._id}/block`, { method: "POST" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to unblock account.");
            if (!data.blocked) {
                setBlockedUsers((current) => current.filter((item) => String(item._id) !== String(targetUser._id)));
            }
        } catch (error) {
            setPrivacyMessage(error.message || "Unable to unblock account.");
        } finally {
            setBlockedBusy("");
        }
    };
    const groups = { Account: ["Profile details", "Account center"], "Your YUWA activity": ["Saved posts", "Saved places", "Your activity", "Notifications"], Privacy: ["Account privacy", "Close Friends", "Restricted accounts", "Blocked accounts", "Follow requests"] };
    const openSetting = (item) => {
        if (item === "Account center") return onAccountCenter?.();
        if (item === "Profile details") return onEditProfile?.();
        if (item === "Saved posts") return onNavigate?.("saved");
        if (item === "Saved places") return onNavigate?.("saved-places");
        if (item === "Your activity") return onNavigate?.("dashboard");
        if (item === "Notifications") return onOpenNotifications?.();
        const targets = { "Account privacy": "settings-privacy", "Close Friends": "settings-close-friends", "Restricted accounts": "settings-restricted", "Blocked accounts": "settings-blocked", "Follow requests": "settings-follow-requests" };
        document.getElementById(targets[item])?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    return <PageFrame eyebrow="SETTINGS & ACTIVITY" title="Make Yuwa yours">
        <div className="settings-layout">
            <div className="settings-list">{Object.entries(groups).map(([group, items]) => <section className="settings-group" key={group}><h2>{group}</h2>{items.map((item) => <button type="button" key={item} onClick={() => openSetting(item)}><span>{item}</span><b>›</b></button>)}</section>)}</div>
            <aside className="settings-side"><div className="settings-callout" id="settings-privacy"><p className="eyebrow">PRIVACY</p><h2>Your account, your pace.</h2><p>Choose how public your profile feels and keep control of what you share.</p><label className="switch-row"><span>Private account</span><input type="checkbox" checked={isPrivate} disabled={privacySaving} onChange={updatePrivacy} /></label>{privacyMessage && <p className="settings-error" role="alert">{privacyMessage}</p>}</div></aside>
        </div>
        <section className="close-friends-manager" id="settings-close-friends">
            <div className="section-title"><div><p className="eyebrow">STORIES</p><h2>Close Friends</h2></div><span>{closeFriends.filter((item) => item.isCloseFriend).length} selected</span></div>
            <p className="settings-description">Only people on this list can see stories you share with the Close Friends audience.</p>
            {closeFriendsError && <p className="settings-error" role="alert">{closeFriendsError}</p>}
            {closeFriendsLoading
                ? <p className="empty-state">Loading your people...</p>
                : closeFriends.length
                    ? <div className="close-friend-list">{closeFriends.map((friend) => <div className="close-friend-row" key={friend._id}>
                        {friend.profilePicture ? <img className="avatar" src={friend.profilePicture} alt="" /> : <span className="avatar">{(friend.name || friend.username || "YU").slice(0, 2).toUpperCase()}</span>}
                        <div><strong>{friend.name || friend.username}</strong><small>@{friend.username}</small></div>
                        <button type="button" className={friend.isCloseFriend ? "close-friend-toggle selected" : "close-friend-toggle"} disabled={closeFriendsSaving === friend._id} aria-pressed={friend.isCloseFriend} onClick={() => toggleCloseFriend(friend)}>{closeFriendsSaving === friend._id ? "Saving..." : friend.isCloseFriend ? "Close friend ✓" : "Add"}</button>
                    </div>)}</div>
                    : <p className="empty-state">Follow or accept a follower to add people to your list.</p>}
        </section>
        <section className="close-friends-manager" id="settings-restricted">
            <div className="section-title"><div><p className="eyebrow">PRIVACY</p><h2>Restricted accounts</h2></div><span>{restrictedUsers.length}</span></div>
            <p className="settings-description">Keep unwanted interactions quietly separated without blocking the account.</p>
            {restrictedUsers.length
                ? <div className="close-friend-list">{restrictedUsers.map((person) => <div className="close-friend-row" key={person._id}>
                    {person.profilePicture ? <img className="avatar" src={person.profilePicture} alt="" /> : <span className="avatar">{(person.name || person.username || "YU").slice(0, 2).toUpperCase()}</span>}
                    <div><strong>{person.name || person.username}</strong><small>@{person.username}</small></div>
                    <button type="button" className="outline-button" disabled={restrictedBusy === String(person._id)} onClick={() => unrestrictUser(person)}>{restrictedBusy === String(person._id) ? "Updating..." : "Unrestrict"}</button>
                </div>)}</div>
                : <p className="empty-state">No restricted accounts yet.</p>}
        </section>
        <section className="close-friends-manager" id="settings-blocked">
            <div className="section-title"><div><p className="eyebrow">PRIVACY</p><h2>Blocked accounts</h2></div><span>{blockedUsers.length}</span></div>
            <p className="settings-description">Blocked accounts cannot follow, message, or view your profile.</p>
            {blockedUsers.length
                ? <div className="close-friend-list">{blockedUsers.map((person) => <div className="close-friend-row" key={person._id}>
                    {person.profilePicture ? <img className="avatar" src={person.profilePicture} alt="" /> : <span className="avatar">{(person.name || person.username || "YU").slice(0, 2).toUpperCase()}</span>}
                    <div><strong>{person.name || person.username}</strong><small>@{person.username}</small></div>
                    <button type="button" className="outline-button" disabled={blockedBusy === String(person._id)} onClick={() => unblockUser(person)}>{blockedBusy === String(person._id) ? "Updating..." : "Unblock"}</button>
                </div>)}</div>
                : <p className="empty-state">No blocked accounts yet.</p>}
        </section>
        <section className="follow-requests" id="settings-follow-requests"><div className="section-title"><h2>Follow requests</h2><span>{followRequests.length}</span></div>{followRequests.length ? followRequests.map((request) => <div className="follow-request" key={request._id}><div><strong>{request.follower?.name || request.follower?.username}</strong><small>@{request.follower?.username}</small></div><button className="outline-button" onClick={() => respondToFollowRequest(request, "decline")}>Decline</button><button className="primary-button" onClick={() => respondToFollowRequest(request, "accept")}>Accept</button></div>) : <p className="empty-state">No pending follow requests.</p>}</section>
    </PageFrame>;
}

export function AccountCenterView({ onEditProfile }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    useEffect(() => {
        let active = true;
        apiFetch("/api/settings/account-center").then(async (response) => {
            const result = await response.json();
            if (!response.ok) throw new Error(result.message || "Unable to load account center.");
            if (active) setData(result);
        }).catch((loadError) => { if (active) setError(loadError.message || "Unable to load account center."); });
        return () => { active = false; };
    }, []);
    const openSection = (section) => {
        if (section === "Personal details") return onEditProfile?.();
        document.getElementById("account-security")?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    return <PageFrame eyebrow="ACCOUNT CENTER" title="One place for your account">{error && <p className="notice" role="alert">{error}</p>}<div className="account-hero">{data?.user?.profilePicture ? <img className="avatar profile-page-avatar" src={data.user.profilePicture} alt="" /> : <span className="avatar profile-page-avatar">{(data?.user?.name || "YU").slice(0, 2).toUpperCase()}</span>}<div><h2>{data?.user?.name || "Your account"}</h2><p>{data?.user?.email || "Loading account details..."}</p><small>{data?.user?.emailVerified ? "Email verified" : "Email not verified"}</small></div></div><div className="account-grid">{(data?.sections || []).map((section) => <button type="button" key={section} onClick={() => openSection(section)}><span>{section}</span><b>›</b></button>)}</div><AccountSecurity twoFactorEnabled={Boolean(data?.user?.twoFactorEnabled)} onTwoFactorChanged={(enabled) => setData((current) => ({ ...current, user: { ...current.user, twoFactorEnabled: enabled } }))} /></PageFrame>;
}

function AccountSecurity({ twoFactorEnabled, onTwoFactorChanged }) {
    const [setup, setSetup] = useState(null);
    const [setupPassword, setSetupPassword] = useState("");
    const [code, setCode] = useState("");
    const [password, setPassword] = useState("");
    const [recoveryCodes, setRecoveryCodes] = useState([]);
    const [activity, setActivity] = useState([]);
    const [message, setMessage] = useState("");
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        apiFetch("/api/auth/login-activity")
            .then(async (response) => {
                const data = await response.json();
                if (!response.ok) throw new Error(data.message || "Unable to load login activity.");
                setActivity(data.activity || []);
            })
            .catch((error) => setMessage(error.message));
    }, []);

    const beginSetup = async (event) => {
        event.preventDefault();
        setLoading(true);
        setMessage("");
        try {
            const response = await apiFetch("/api/auth/2fa/setup", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ password: setupPassword })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to start two-factor setup.");
            setSetup(data);
            setSetupPassword("");
        } catch (error) {
            setMessage(error.message || "Unable to start two-factor setup.");
        } finally {
            setLoading(false);
        }
    };

    const enableTwoFactor = async (event) => {
        event.preventDefault();
        setLoading(true);
        setMessage("");
        try {
            const response = await apiFetch("/api/auth/2fa/enable", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ code })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to enable two-factor authentication.");
            setRecoveryCodes(data.recoveryCodes || []);
            setSetup(null);
            setCode("");
            onTwoFactorChanged(true);
        } catch (error) {
            setMessage(error.message || "Unable to enable two-factor authentication.");
        } finally {
            setLoading(false);
        }
    };

    const disableTwoFactor = async (event) => {
        event.preventDefault();
        setLoading(true);
        setMessage("");
        try {
            const response = await apiFetch("/api/auth/2fa/disable", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ password, code })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to disable two-factor authentication.");
            setCode("");
            setPassword("");
            onTwoFactorChanged(false);
        } catch (error) {
            setMessage(error.message || "Unable to disable two-factor authentication.");
        } finally {
            setLoading(false);
        }
    };

    return <section className="security-panel" id="account-security">
        <div className="section-title"><h2>Security</h2><span>Account access</span></div>
        <p>Authenticator-app codes protect sign-ins. Recovery codes can each be used once; save them somewhere safe.</p>
        {twoFactorEnabled
            ? <form className="security-form" onSubmit={disableTwoFactor}>
                <strong>Two-factor authentication is on</strong>
                <input type="password" autoComplete="current-password" placeholder="Current password" value={password} onChange={(event) => setPassword(event.target.value)} required />
                <input type="text" inputMode="numeric" autoComplete="one-time-code" placeholder="Authenticator or recovery code" value={code} onChange={(event) => setCode(event.target.value)} required />
                <button className="outline-button" type="submit" disabled={loading}>{loading ? "Updating..." : "Turn off two-factor authentication"}</button>
            </form>
            : setup
                ? <form className="security-form" onSubmit={enableTwoFactor}>
                    <p>Enter this secret in your authenticator app: <code>{setup.secret}</code></p>
                    <a href={setup.otpauthUrl}>Open authenticator setup link</a>
                    <input type="text" inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit authenticator code" value={code} onChange={(event) => setCode(event.target.value)} required />
                    <button className="primary-button" type="submit" disabled={loading}>{loading ? "Verifying..." : "Enable two-factor authentication"}</button>
                </form>
                : <form className="security-form" onSubmit={beginSetup}>
                    <input type="password" autoComplete="current-password" placeholder="Current password" value={setupPassword} onChange={(event) => setSetupPassword(event.target.value)} required />
                    <button className="primary-button" type="submit" disabled={loading}>{loading ? "Preparing..." : "Set up authenticator app"}</button>
                </form>}
        {recoveryCodes.length > 0 && <div className="recovery-codes" role="status"><strong>Save these recovery codes now</strong><p>They are shown once and cannot be retrieved later.</p><ul>{recoveryCodes.map((item) => <li key={item}><code>{item}</code></li>)}</ul><button className="outline-button" onClick={() => setRecoveryCodes([])}>I saved these codes</button></div>}
        {message && <p className="settings-error" role="alert">{message}</p>}
        <div className="login-activity"><strong>Recent login activity</strong>{activity.length ? activity.map((item) => <p key={item._id}><span>{item.userAgent || "Browser"} · {item.ipAddress || "Unknown network"}</span><time>{new Date(item.createdAt).toLocaleString()}</time></p>) : <p>No login activity recorded yet.</p>}</div>
    </section>;
}

export function ExploreView({ onOpenLocation, onFollow, onOpenProfile, onOpenHashtag, showDiscover = false, initialQuery = "" }) {
    const [query, setQuery] = useState(initialQuery);
    const [results, setResults] = useState({ users: [], posts: [], reels: [], locations: [] });
    const [discovery, setDiscovery] = useState({ items: [], suggestions: [] });
    const [discoveryLoading, setDiscoveryLoading] = useState(false);
    const [discoveryHasMore, setDiscoveryHasMore] = useState(true);
    const [searchError, setSearchError] = useState("");
    const [discoveryError, setDiscoveryError] = useState("");
    const [recentSearches, setRecentSearches] = useState([]);
    const [trendingTags, setTrendingTags] = useState([]);
    const [exploreCategory, setExploreCategory] = useState("all");
    const discoverySentinelRef = useRef(null);
    const discoveryPageRef = useRef(0);
    const discoveryHasMoreRef = useRef(true);
    const discoveryLoadingRef = useRef(false);
    const discoveryRequestVersionRef = useRef(0);
    useEffect(() => setQuery(initialQuery), [initialQuery]);
    useEffect(() => {
        let active = true;
        apiFetch("/api/search/recent").then((res) => res.ok ? res.json() : null).then((data) => {
            if (active && data?.recent) setRecentSearches(data.recent);
        }).catch(() => undefined);
        apiFetch("/api/search/trending").then((res) => res.ok ? res.json() : null).then((data) => {
            if (active && data?.hashtags) setTrendingTags(data.hashtags);
        }).catch(() => undefined);
        return () => { active = false; };
    }, []);
    const saveRecentSearch = useCallback(async (rawQuery) => {
        const clean = String(rawQuery || "").trim();
        if (clean.length < 2) return;
        try {
            const response = await apiFetch("/api/search/recent", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ query: clean })
            });
            const data = await response.json();
            if (response.ok && Array.isArray(data.recent)) setRecentSearches(data.recent);
        } catch {
            // Non-blocking
        }
    }, []);
    const removeRecentSearch = async (term = "") => {
        try {
            const suffix = term ? `?q=${encodeURIComponent(term)}` : "";
            const response = await apiFetch(`/api/search/recent${suffix}`, { method: "DELETE" });
            const data = await response.json();
            if (response.ok && Array.isArray(data.recent)) setRecentSearches(data.recent);
        } catch {
            // Non-blocking
        }
    };
    useEffect(() => {
        let active = true;
        setSearchError("");
        const timer = setTimeout(() => {
            if (query.trim().length < 2) {
                setResults({ users: [], posts: [], reels: [], locations: [] });
                setSearchError("");
                return;
            }
            apiFetch(`/api/search?q=${encodeURIComponent(query)}`)
                .then(async (response) => {
                    const data = await response.json();
                    if (!response.ok) throw new Error(data.message || "Search failed.");
                    if (active) setResults(data);
                })
                .catch((error) => { if (active) setSearchError(error.message); });
        }, 350);
        return () => { active = false; clearTimeout(timer); };
    }, [query]);
    const loadDiscoveryPage = useCallback(async (reset = false) => {
        if (!showDiscover || discoveryLoadingRef.current || (!reset && !discoveryHasMoreRef.current)) return;
        const page = reset ? 1 : discoveryPageRef.current + 1;
        const requestVersion = discoveryRequestVersionRef.current;
        discoveryLoadingRef.current = true;
        setDiscoveryLoading(true);
        setDiscoveryError("");
        try {
            const response = await apiFetch(`/api/search/explore?page=${page}&limit=18`);
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to load Explore.");
            if (requestVersion !== discoveryRequestVersionRef.current) return;
            setDiscovery((current) => ({
                items: reset ? data.items || [] : [...current.items, ...(data.items || [])],
                suggestions: page === 1 ? data.suggestions || [] : current.suggestions
            }));
            discoveryPageRef.current = page;
            discoveryHasMoreRef.current = Boolean(data.hasMore);
            setDiscoveryHasMore(Boolean(data.hasMore));
        } catch (error) {
            if (requestVersion === discoveryRequestVersionRef.current) setDiscoveryError(error.message || "Unable to load Explore.");
        } finally {
            if (requestVersion === discoveryRequestVersionRef.current) {
                discoveryLoadingRef.current = false;
                setDiscoveryLoading(false);
            }
        }
    }, [showDiscover]);
    useEffect(() => {
        if (!showDiscover) return undefined;
        discoveryRequestVersionRef.current += 1;
        discoveryPageRef.current = 0;
        discoveryHasMoreRef.current = true;
        discoveryLoadingRef.current = false;
        setDiscovery({ items: [], suggestions: [] });
        setDiscoveryHasMore(true);
        void loadDiscoveryPage(true);
        return () => { discoveryRequestVersionRef.current += 1; };
    }, [showDiscover, loadDiscoveryPage]);
    useEffect(() => {
        if (!showDiscover || query.trim().length >= 2 || !discoveryHasMore || discoveryError || !discoverySentinelRef.current || !("IntersectionObserver" in window)) return undefined;
        const observer = new IntersectionObserver((entries) => {
            if (entries.some((entry) => entry.isIntersecting)) void loadDiscoveryPage();
        }, { rootMargin: "700px 0px" });
        observer.observe(discoverySentinelRef.current);
        return () => observer.disconnect();
    }, [showDiscover, query, discoveryHasMore, discoveryError, loadDiscoveryPage]);
    const renderSearchItem = (item) => <article className="result-post" key={item._id}>
        <MediaCarousel
            mediaItems={item.media}
            image={item.image || item.video}
            mediaType={item.mediaType || (item.video ? "reel" : "photo")}
            caption={item.caption}
        />
        <button type="button" className="result-author" onClick={() => onOpenProfile?.(item.user?.username)}>@{item.user?.username || "member"}</button>
        <p><RichText text={item.caption || "Yuwa media"} onHashtag={onOpenHashtag} onMention={onOpenProfile} /></p>
    </article>;
    return <PageFrame eyebrow={showDiscover ? "FIND YOUR PEOPLE" : "SEARCH YUWA"} title={showDiscover ? "Explore ideas" : "Search Yuwa"}>
        <form onSubmit={(event) => { event.preventDefault(); void saveRecentSearch(query); }}>
            <label className="feature-search"><span>⌕</span><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search users, posts, reels, hashtags, places..." /></label>
        </form>
        {query.trim().length < 2 && (recentSearches.length > 0 || trendingTags.length > 0) && (
            <div className="search-meta-panel">
                {recentSearches.length > 0 && (
                    <div className="search-chip-group">
                        <div className="search-chip-head">
                            <span>Recent searches</span>
                            <button type="button" className="search-clear-btn" onClick={() => void removeRecentSearch()}>Clear all</button>
                        </div>
                        <div className="search-chip-row">
                            {recentSearches.map((item) => (
                                <span className="search-chip" key={item.query}>
                                    <button type="button" onClick={() => setQuery(item.query)}>{item.query}</button>
                                    <button type="button" className="search-chip-x" aria-label={`Remove ${item.query}`} onClick={() => void removeRecentSearch(item.query)}>×</button>
                                </span>
                            ))}
                        </div>
                    </div>
                )}
                {trendingTags.length > 0 && (
                    <div className="search-chip-group">
                        <div className="search-chip-head"><span>Trending hashtags</span></div>
                        <div className="search-chip-row">
                            {trendingTags.map((item) => (
                                <button type="button" className="search-chip trending" key={item.tag} onClick={() => onOpenHashtag ? onOpenHashtag(item.tag) : setQuery(`#${item.tag}`)}>
                                    #{item.tag} <small>{item.count}</small>
                                </button>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        )}
        {query.trim().length >= 2
            ? <div className="search-results">
                {searchError && <p className="notice" role="alert">{searchError}</p>}
                <ResultSection title="People" items={results.users} render={(item) => <div className="result-person"><button type="button" className="result-person-profile" onClick={() => onOpenProfile?.(item.username)}><span className="avatar">{(item.name || "YU").slice(0, 2).toUpperCase()}</span><span><strong>{item.name}</strong><small>@{item.username || "member"}</small></span></button><button type="button" onClick={() => onFollow?.(item)}>Follow</button></div>} />
                <ResultSection title="Places" items={results.locations} render={(item) => <button className="result-location" onClick={() => onOpenLocation(item._id)}><span>⌖</span><div><strong>{item.name}</strong><small>{[item.city, item.state, item.country].filter(Boolean).join(", ")}</small></div><b>›</b></button>} />
                <ResultSection title="Posts and reels" items={[...results.posts, ...results.reels]} render={renderSearchItem} />
            </div>
            : showDiscover
                ? <div className="explore-discovery">
                    {discoveryError && <p className="notice" role="alert">{discoveryError}</p>}
                    {discoveryError && <button type="button" className="outline-button retry-feed" onClick={() => void loadDiscoveryPage()}>Retry loading Explore</button>}
                    <section className="suggested-users"><div className="section-title"><h2>Suggested for you</h2></div>
                        {discovery.suggestions.length
                            ? discovery.suggestions.map((item) => <div className="result-person" key={item._id}><button type="button" className="result-person-profile" onClick={() => onOpenProfile?.(item.username)}><span className="avatar">{(item.name || "YU").slice(0, 2).toUpperCase()}</span><span><strong>{item.name}</strong><small>@{item.username || "member"}</small></span></button><button type="button" onClick={() => onFollow?.(item)}>Follow</button></div>)
                            : <p className="empty-state">No new suggestions right now.</p>}
                    </section>
                    <section><div className="section-title"><h2>Trending posts and reels</h2></div>
                        <div className="feed-mode-tabs" role="tablist" aria-label="Explore categories">
                            {[["all", "All"], ["post", "Photos"], ["reel", "Reels"], ["creators", "Creators"]].map(([id, label]) => (
                                <button type="button" key={id} className={exploreCategory === id ? "feed-mode-tab active" : "feed-mode-tab"} onClick={() => setExploreCategory(id)}>{label}</button>
                            ))}
                        </div>
                        {exploreCategory === "creators"
                            ? <div className="suggested-users">
                                {discovery.suggestions.length
                                    ? discovery.suggestions.map((item) => <div className="result-person" key={item._id}><button type="button" className="result-person-profile" onClick={() => onOpenProfile?.(item.username)}><span className="avatar">{(item.name || "YU").slice(0, 2).toUpperCase()}</span><span><strong>{item.name}</strong><small>@{item.username || "member"}</small></span></button><button type="button" onClick={() => onFollow?.(item)}>Follow</button></div>)
                                    : <p className="empty-state">No creators to show right now.</p>}
                            </div>
                            : <div className="explore-grid">
                                {discovery.items.filter(({ type }) => exploreCategory === "all" || type === exploreCategory).map(({ type, item }) => <article className="explore-tile" key={`${type}-${item._id}`}>
                                    <button type="button" className="explore-tile-author" onClick={() => onOpenProfile?.(item.user?.username)}>@{item.user?.username || "member"}</button>
                                    <MediaCarousel
                                        mediaItems={item.media}
                                        image={item.image || item.video}
                                        mediaType={type === "reel" ? "reel" : item.mediaType}
                                        caption={item.caption}
                                    />
                                    <p><RichText text={item.caption || ""} onHashtag={onOpenHashtag} onMention={onOpenProfile} /></p>
                                </article>)}
                                {discoveryLoading && Array.from({ length: discovery.items.length ? 3 : 6 }, (_, index) => <SkeletonCard variant="tile" key={`explore-skeleton-${index}`} />)}
                            </div>}
                        {!discovery.items.length && !discoveryLoading && !discoveryError && <p className="explore-intro">Posts and reels from new public accounts will appear here.</p>}
                        <div className="infinite-scroll-sentinel" ref={discoverySentinelRef} aria-hidden="true" />
                    </section>
                </div>
                : <div className="explore-intro"><strong>Search the whole Yuwa world.</strong><p>Find a creator, a place, a reel, or a phrase that makes you curious.</p></div>}
    </PageFrame>;
}

function ResultSection({ title, items, render }) { return <section className="result-section"><div className="section-title"><h2>{title}</h2><span>{items.length} results</span></div>{items.length ? items.map((item) => <React.Fragment key={item._id}>{render(item)}</React.Fragment>) : <p className="empty-state">Nothing here yet.</p>}</section>; }

export function HashtagFeedView({ tag, onOpenProfile, onOpenHashtag }) {
    const [data, setData] = useState({ posts: [], reels: [] });
    const [error, setError] = useState("");
    useEffect(() => {
        let active = true;
        apiFetch(`/api/search/hashtags/${encodeURIComponent(tag)}`)
            .then(async (response) => {
                const result = await response.json();
                if (!response.ok) throw new Error(result.message || "Unable to load hashtag posts.");
                if (active) setData(result);
            })
            .catch((loadError) => { if (active) setError(loadError.message); });
        return () => { active = false; };
    }, [tag]);
    const items = [
        ...data.posts.map((item) => ({ type: "post", item })),
        ...data.reels.map((item) => ({ type: "reel", item }))
    ].sort((first, second) => new Date(second.item.createdAt) - new Date(first.item.createdAt));
    return <PageFrame eyebrow="HASHTAG FEED" title={`#${tag}`}>
        {error && <p className="notice" role="alert">{error}</p>}
        <div className="explore-grid">{items.map(({ type, item }) => <article className="explore-tile" key={`${type}-${item._id}`}>
            <button type="button" className="explore-tile-author" onClick={() => onOpenProfile?.(item.user?.username)}>@{item.user?.username || "member"}</button>
            <MediaCarousel mediaItems={item.media} image={item.image || item.video} mediaType={type === "reel" ? "reel" : item.mediaType} caption={item.caption} />
            <p><RichText text={item.caption || ""} onHashtag={onOpenHashtag} onMention={onOpenProfile} /></p>
        </article>)}</div>
        {!error && !items.length && <p className="empty-state">No public posts or reels use this hashtag yet.</p>}
    </PageFrame>;
}

export function PublicProfileView({ username, onOpenProfile, onOpenHashtag, onOpenPost }) {
    const [profile, setProfile] = useState(null);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);
    const [selectedTab, setSelectedTab] = useState("posts");
    useEffect(() => {
        let active = true;
        setLoading(true);
        setError("");
        apiFetch(`/api/users/username/${encodeURIComponent(username)}`)
            .then(async (response) => {
                const data = await response.json();
                if (!response.ok) throw new Error(data.message || "Unable to load profile.");
                if (active) setProfile(data);
            })
            .catch((loadError) => { if (active) setError(loadError.message); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [username]);
    const toggleFollow = async () => {
        if (!profile?.user) return;
        try {
            const response = await apiFetch(`/api/users/${profile.user.id}/follow`, { method: "POST" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to update follow status.");
            setProfile((current) => ({
                ...current,
                isFollowing: data.following,
                followPending: data.pending,
                user: { ...current.user, followersCount: data.followers }
            }));
        } catch (followError) {
            setError(followError.message || "Unable to update follow status.");
        }
    };
    const toggleRestrict = async () => {
        if (!profile?.user) return;
        try {
            const response = await apiFetch(`/api/users/${profile.user.id}/restrict`, { method: "POST" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to update restrict status.");
            setProfile((current) => ({ ...current, isRestricted: Boolean(data.restricted) }));
        } catch (restrictError) {
            setError(restrictError.message || "Unable to update restrict status.");
        }
    };
    const toggleBlock = async () => {
        if (!profile?.user) return;
        if (!profile.isBlocked && !window.confirm(`Block @${profile.user.username}?`)) return;
        try {
            const response = await apiFetch(`/api/users/${profile.user.id}/block`, { method: "POST" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to update block status.");
            setProfile((current) => ({ ...current, isBlocked: Boolean(data.blocked), isFollowing: data.blocked ? false : current.isFollowing }));
        } catch (blockError) {
            setError(blockError.message || "Unable to update block status.");
        }
    };
    const reportProfile = async () => {
        if (!profile?.user) return;
        const reason = window.prompt(`Why are you reporting @${profile.user.username}?`)?.trim();
        if (!reason) return;
        try {
            const response = await apiFetch("/api/reports", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ reportedUser: profile.user.id, reason })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to submit report.");
            setError("");
            window.alert("Report submitted. Thank you for helping keep Yuwa safe.");
        } catch (reportError) {
            setError(reportError.message || "Unable to submit report.");
        }
    };
    const target = profile?.user;
    const posts = profile?.posts || [];
    const reels = profile?.reels || [];
    const taggedPosts = profile?.taggedPosts || [];
    const profileItems = selectedTab === "posts"
        ? posts
        : selectedTab === "reels"
            ? reels.map((reel) => ({ ...reel, image: reel.video, mediaType: "reel" }))
            : taggedPosts;
    return <section className="public-profile feature-page">
        {loading && <p className="empty-state">Loading profile...</p>}
        {error && <p className="notice" role="alert">{error}</p>}
        {target && <>
            <div className="profile-page-header">
                <span className="profile-avatar-orbit profile-page-avatar-orbit">{target.profilePicture ? <img className="avatar profile-page-avatar" src={target.profilePicture} alt="" /> : <span className="avatar profile-page-avatar">{(target.name || "YU").slice(0, 2).toUpperCase()}</span>}</span>
                <div><p className="eyebrow">YUWA MEMBER</p><h1>{target.name}{target.isVerified && <span className="verified-badge" aria-label="Verified account">✓</span>}</h1><p>@{target.username}</p>{target.bio && <p className="profile-bio">{target.bio}</p>}
                    <div className="profile-page-stats"><b>{posts.length}<span>Posts</span></b><b>{target.followersCount}<span>Followers</span></b><b>{target.followingCount}<span>Following</span></b></div>
                </div>
                <div className="profile-header-actions">
                    <button type="button" className="outline-button" onClick={toggleFollow}>{profile.isFollowing ? "Following" : profile.followPending ? "Requested" : "Follow"}</button>
                    <button type="button" className="outline-button" onClick={toggleRestrict}>{profile.isRestricted ? "Restricted" : "Restrict"}</button>
                    <button type="button" className="outline-button" onClick={toggleBlock}>{profile.isBlocked ? "Unblock" : "Block"}</button>
                    <button type="button" className="outline-button" onClick={reportProfile}>⚑ Report</button>
                </div>
            </div>
            {profile.canView
                ? <>
                    <StoryHighlights username={target.username} />
                    <div className="profile-tabs">
                        <button className={selectedTab === "posts" ? "active" : ""} onClick={() => setSelectedTab("posts")}>▦ Posts ({posts.length})</button>
                        <button className={selectedTab === "reels" ? "active" : ""} onClick={() => setSelectedTab("reels")}>▷ Reels ({reels.length})</button>
                        <button className={selectedTab === "tagged" ? "active" : ""} onClick={() => setSelectedTab("tagged")}>◇ Tagged ({taggedPosts.length})</button>
                    </div>
                    <div className="profile-grid">{profileItems.map((item) => <TiltCard className="profile-tile" key={item._id}>
                        <button type="button" aria-label={item.caption || "Profile media"} onClick={() => item.mediaType === "reel" ? onOpenProfile?.(target.username) : onOpenPost?.({ id: String(item._id), mediaType: item.mediaType })}>{item.mediaType === "reel" || item.mediaType === "video" ? <video src={item.video || item.media?.[0]?.url || item.image} muted playsInline /> : <img src={item.media?.[0]?.url || item.image} alt={item.caption || "Profile post"} />}</button>
                    </TiltCard>)}</div>
                    {!profileItems.length && <p className="empty-state">{selectedTab === "tagged" ? "No tagged posts yet." : `No ${selectedTab} yet.`}</p>}
                </>
                : <p className="empty-state">This account is private. Follow to see their posts and highlights.</p>}
        </>}
    </section>;
}

export function ReelsView({ user, refreshKey, focusReelId, onOpenProfile, onOpenHashtag }) {
    const [reels, setReels] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [retryKey, setRetryKey] = useState(0);
    const [openReelComments, setOpenReelComments] = useState({});
    const [reelCommentDrafts, setReelCommentDrafts] = useState({});
    const [reelTab, setReelTab] = useState("all");
    const [verticalMode, setVerticalMode] = useState(true);
    const [followedCreators, setFollowedCreators] = useState({});
    const focusedReelRef = useRef("");

    useEffect(() => {
        let active = true;
        setLoading(true);
        setError("");
        const endpoint = reelTab === "saved" ? "/api/reels/saved" : "/api/reels";
        apiFetch(endpoint)
            .then(async (response) => {
                const data = await response.json();
                if (!response.ok) throw new Error(data.message || "Unable to load reels.");
                if (active) setReels(data.reels || []);
            })
            .catch((loadError) => {
                if (active) setError(loadError.message || "Unable to load reels.");
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => { active = false; };
    }, [refreshKey, retryKey, reelTab]);

    useEffect(() => {
        if (!focusReelId || focusedReelRef.current === focusReelId) return undefined;
        let active = true;
        const focusReel = async () => {
            try {
                let reel = reels.find((item) => String(item._id) === String(focusReelId));
                if (!reel) {
                    const response = await apiFetch(`/api/reels/${encodeURIComponent(focusReelId)}`);
                    const data = await response.json();
                    if (!response.ok) throw new Error(data.message || "Unable to open this reel.");
                    reel = data;
                    if (active) setReels((current) => [reel, ...current.filter((item) => String(item._id) !== String(reel._id))]);
                }
                if (!active) return;
                focusedReelRef.current = String(focusReelId);
                requestAnimationFrame(() => document.getElementById(`reel-${focusReelId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }));
            } catch (focusError) {
                if (active) setError(focusError.message || "Unable to open this reel.");
            }
        };
        void focusReel();
        return () => { active = false; };
    }, [focusReelId, reels]);

    const toggleReelLike = async (reel) => {
        try {
            const response = await apiFetch(`/api/reels/${reel._id}/like`, { method: "POST" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to update reel like.");
            setReels((current) => current.map((item) => {
                if (item._id !== reel._id) return item;
                const likes = (item.likes || []).filter((id) => String(id) !== String(user?.id));
                if (data.liked) likes.push(user?.id);
                return { ...item, likes };
            }));
        } catch (likeError) {
            setError(likeError.message || "Unable to update reel like.");
        }
    };

    const toggleReelSave = async (reel) => {
        try {
            const response = await apiFetch(`/api/reels/${reel._id}/save`, { method: "POST" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to save reel.");
            setReels((current) => current.map((item) => {
                if (item._id !== reel._id) return item;
                const savedBy = (item.savedBy || []).filter((id) => String(id) !== String(user?.id));
                if (data.saved) savedBy.push(user?.id);
                return { ...item, savedBy };
            }));
            setNotice(data.saved ? "Reel saved!" : "Removed from saved reels.");
        } catch (saveError) {
            setError(saveError.message || "Unable to save reel.");
        }
    };

    const shareReel = async (reel) => {
        try {
            await navigator.clipboard.writeText(`${window.location.origin}/?reel=${reel._id}`);
            setNotice("Reel link copied.");
        } catch {
            setNotice("Unable to copy reel link.");
        }
    };

    const submitReelComment = async (event, reel) => {
        event.preventDefault();
        const text = (reelCommentDrafts[reel._id] || "").trim();
        if (!text) return;
        try {
            const response = await apiFetch(`/api/reels/${reel._id}/comment`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ text })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to post comment.");
            setReels((current) => current.map((item) => item._id === reel._id
                ? { ...item, comments: [...(item.comments || []), data.comment] }
                : item));
            setReelCommentDrafts((current) => ({ ...current, [reel._id]: "" }));
        } catch (commentError) {
            setError(commentError.message || "Unable to post comment.");
        }
    };

    const deleteReelComment = async (reel, commentId) => {
        try {
            const response = await apiFetch(`/api/reels/${reel._id}/comments/${commentId}`, { method: "DELETE" });
            if (!response.ok) throw new Error("Unable to delete comment.");
            setReels((current) => current.map((item) => item._id === reel._id
                ? { ...item, comments: (item.comments || []).filter((c) => String(c._id) !== String(commentId)) }
                : item));
        } catch (deleteError) {
            setError(deleteError.message || "Unable to delete comment.");
        }
    };

    const deleteReel = async (reel) => {
        if (String(reel.user?._id || reel.user) !== String(user?.id) || !window.confirm("Delete this reel permanently?")) return;
        try {
            const response = await apiFetch(`/api/reels/${reel._id}`, { method: "DELETE" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to delete reel.");
            setReels((current) => current.filter((item) => item._id !== reel._id));
            setNotice(data.mediaCleanupWarning ? "Reel deleted, but media cleanup needs attention." : "Reel deleted.");
        } catch (deleteError) {
            setError(deleteError.message || "Unable to delete reel.");
        }
    };

    const followReelCreator = async (reel) => {
        const creatorId = reel.user?._id || reel.user;
        if (!creatorId || String(creatorId) === String(user?.id)) return;
        try {
            const response = await apiFetch(`/api/users/${creatorId}/follow`, { method: "POST" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to follow creator.");
            setFollowedCreators((current) => ({ ...current, [String(creatorId)]: data.following ? "Following" : data.pending ? "Requested" : "Follow" }));
        } catch (followError) {
            setError(followError.message || "Unable to follow creator.");
        }
    };

    return <PageFrame eyebrow="VIDEO JOURNAL" title="Reels" action={
        <div className="reel-top-controls">
            <button type="button" className={reelTab === "all" ? "feed-mode-tab active" : "feed-mode-tab"} onClick={() => setReelTab("all")}>All Reels</button>
            <button type="button" className={reelTab === "saved" ? "feed-mode-tab active" : "feed-mode-tab"} onClick={() => setReelTab("saved")}>Saved</button>
            <button type="button" className="outline-button reel-layout-btn" onClick={() => setVerticalMode((v) => !v)}>{verticalMode ? "Grid View" : "Vertical Player"}</button>
        </div>
    }>
        {notice && <p className="notice" role="status">{notice}</p>}
        {error && <div><p className="notice" role="alert">{error}</p><button type="button" className="outline-button" onClick={() => setRetryKey((current) => current + 1)}>Retry</button></div>}
        {loading ? <p className="empty-state">Loading reels...</p> : <div className={verticalMode ? "reels-feed reels-vertical" : "reels-feed"}>{reels.map((reel) => {
            const isLiked = (reel.likes || []).some((id) => String(id) === String(user?.id));
            const isSaved = (reel.savedBy || []).some((id) => String(id) === String(user?.id));
            const comments = reel.comments || [];
            const creatorId = String(reel.user?._id || reel.user || "");
            const isOwnReel = creatorId === String(user?.id);
            return <TiltCard className="reel-tilt-card" key={reel._id}><article className="reel-card" id={`reel-${reel._id}`}>
                <video src={reel.video} controls loop muted playsInline onPlay={() => apiFetch(`/api/reels/${reel._id}/view`, { method: "POST" }).catch(() => setError("Unable to record reel view."))} />
                <div className="reel-overlay">
                    <div className="reel-author-row">
                        <button type="button" className="reel-author-link" onClick={() => onOpenProfile?.(reel.user?.username)}>{reel.user?.name || reel.user?.username}</button>
                        {!isOwnReel && <button type="button" className="reel-follow-btn" onClick={() => followReelCreator(reel)}>{followedCreators[creatorId] || "Follow"}</button>}
                    </div>
                    <p><RichText text={reel.caption} onHashtag={onOpenHashtag} onMention={onOpenProfile} /></p>
                    <small className="reel-audio-tag">♪ {reel.audioTitle || "Original Audio"}{reel.audioArtist ? ` · ${reel.audioArtist}` : ""}</small>
                    <small>{reel.views} views · {reel.likes?.length || 0} likes · {comments.length} comments</small>
                    <div className="reel-action-bar">
                        <button type="button" className={isLiked ? "reel-btn active" : "reel-btn"} onClick={() => toggleReelLike(reel)}>♥ {reel.likes?.length || 0}</button>
                        <button type="button" className="reel-btn" onClick={() => setOpenReelComments((current) => ({ ...current, [reel._id]: !current[reel._id] }))}>◌ {comments.length}</button>
                        <button type="button" className={isSaved ? "reel-btn active" : "reel-btn"} onClick={() => toggleReelSave(reel)}>{isSaved ? "Saved" : "Save"}</button>
                        <button type="button" className="reel-btn" onClick={() => shareReel(reel)}>↗ Share</button>
                        {String(reel.user?._id || reel.user) === String(user?.id) && <button type="button" className="more-button" aria-label="Delete reel" onClick={() => deleteReel(reel)}>⌫</button>}
                    </div>
                    {openReelComments[reel._id] && <div className="reel-comments-box">
                        {comments.map((comment) => <div className="reel-comment-row" key={comment._id}>
                            <span><strong>@{comment.user?.username || "member"}</strong> {comment.text}</span>
                            {(String(comment.user?._id || comment.user) === String(user?.id) || String(reel.user?._id || reel.user) === String(user?.id)) && (
                                <button type="button" className="reel-comment-del" onClick={() => deleteReelComment(reel, comment._id)} aria-label="Delete comment">×</button>
                            )}
                        </div>)}
                        <form className="comment-form" onSubmit={(event) => submitReelComment(event, reel)}>
                            <input value={reelCommentDrafts[reel._id] || ""} onChange={(event) => setReelCommentDrafts((current) => ({ ...current, [reel._id]: event.target.value }))} placeholder="Comment on this reel..." maxLength={500} />
                            <button type="submit" aria-label="Send comment">↗</button>
                        </form>
                    </div>}
                </div>
            </article></TiltCard>;
        })}</div>}
        {!loading && !error && !reels.length && <p className="empty-state">Reels from your community will appear here.</p>}
    </PageFrame>;
}

export function LocationView({ locationId, userId }) {
    const [data, setData] = useState(null);
    const [saved, setSaved] = useState(false);
    const [activeTab, setActiveTab] = useState("popular");
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);
    useEffect(() => {
        let active = true;
        setData(null);
        setError("");
        apiFetch(`/api/locations/${locationId}`)
            .then(async (response) => {
                const result = await response.json();
                if (!response.ok) throw new Error(result.message || "Unable to load this place.");
                if (active) setData(result);
            })
            .catch((loadError) => { if (active) setError(loadError.message || "Unable to load this place."); });
        apiFetch("/api/locations/saved")
            .then(async (response) => {
                const result = await response.json();
                if (!response.ok) throw new Error(result.message || "Unable to load saved places.");
                if (active) setSaved(result.some((item) => String(item.location?._id) === String(locationId)));
            })
            .catch(() => undefined);
        return () => { active = false; };
    }, [locationId, userId]);
    const location = data?.location;
    const items = activeTab === "reels"
        ? (data?.reels || []).map((reel) => ({ ...reel, gridVideo: true }))
        : [...(data?.posts || [])].sort((first, second) => activeTab === "popular"
            ? (second.likes?.length || 0) - (first.likes?.length || 0)
            : new Date(second.createdAt) - new Date(first.createdAt));
    const toggleSave = async () => {
        if (!location?._id || saving) return;
        setSaving(true);
        setError("");
        try {
            const response = await apiFetch(`/api/locations/${location._id}/save`, { method: "POST" });
            const result = await response.json();
            if (!response.ok) throw new Error(result.message || "Unable to save this place.");
            setSaved(Boolean(result.saved));
        } catch (saveError) {
            setError(saveError.message || "Unable to save this place.");
        } finally {
            setSaving(false);
        }
    };
    const shareLocation = async () => {
        if (!location) return;
        const description = [location.name, location.address, location.city, location.state, location.country].filter(Boolean).join(", ");
        try {
            if (navigator.share) await navigator.share({ title: location.name, text: description });
            else {
                await navigator.clipboard.writeText(description);
                setError("Place details copied to clipboard.");
            }
        } catch (shareError) {
            if (shareError.name !== "AbortError") setError("Unable to share this place from this browser.");
        }
    };
    return <PageFrame eyebrow="YUWA PLACES" title={location?.name || (error ? "Place unavailable" : "Location")}>
        {error && <p className="notice" role="status">{error}</p>}
        {location && <>
            <div className="location-hero"><div className="map-placeholder"><span>⌖</span><strong>{location.city || "Nearby"}</strong><small>Approximate place · exact coordinates stay private</small></div><div><h2>{location.name}</h2><p>{[location.address, location.city, location.state, location.country].filter(Boolean).join(", ")}</p><button type="button" className="outline-button" disabled={saving} onClick={toggleSave}>{saving ? "Saving..." : saved ? "Saved ✓" : "Save place"}</button><button type="button" className="outline-button" onClick={shareLocation}>Share place</button></div></div>
            <div className="location-tabs"><button type="button" className={activeTab === "popular" ? "active" : ""} onClick={() => setActiveTab("popular")}>Popular posts</button><button type="button" className={activeTab === "recent" ? "active" : ""} onClick={() => setActiveTab("recent")}>Recent posts</button><button type="button" className={activeTab === "reels" ? "active" : ""} onClick={() => setActiveTab("reels")}>Reels</button></div>
            <div className="location-grid">{items.map((item) => item.gridVideo
                ? <video key={item._id} src={item.video} muted playsInline controls aria-label={item.caption || "Location reel"} />
                : <img key={item._id} src={item.media?.[0]?.url || item.image} alt={item.caption || "Location post"} />)}</div>
            {!items.length && <p className="empty-state">No {activeTab === "reels" ? "reels" : "posts"} have been shared at this place yet.</p>}
        </>}
        {!location && !error && <p className="empty-state">Loading place...</p>}
    </PageFrame>;
}

export function SavedPlacesView({ onOpenLocation }) {
    const [places, setPlaces] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [removingId, setRemovingId] = useState("");
    const [retryKey, setRetryKey] = useState(0);
    useEffect(() => {
        let active = true;
        setLoading(true);
        setError("");
        apiFetch("/api/locations/saved")
            .then(async (response) => {
                const data = await response.json();
                if (!response.ok) throw new Error(data.message || "Unable to load saved places.");
                if (active) setPlaces(data);
            })
            .catch((loadError) => { if (active) setError(loadError.message || "Unable to load saved places."); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [retryKey]);
    const removePlace = async (id) => {
        setRemovingId(String(id));
        setError("");
        try {
            const response = await apiFetch(`/api/locations/${id}/save`, { method: "POST" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to remove this place.");
            if (!data.saved) setPlaces((current) => current.filter((item) => String(item.location?._id) !== String(id)));
        } catch (removeError) {
            setError(removeError.message || "Unable to remove this place.");
        } finally {
            setRemovingId("");
        }
    };
    return <PageFrame eyebrow="YOUR COLLECTION" title="Saved places">
        {error && <div><p className="notice" role="alert">{error}</p><button type="button" className="outline-button" onClick={() => setRetryKey((key) => key + 1)}>Retry</button></div>}
        {loading ? <p className="empty-state">Loading saved places...</p> : places.length ? <div className="saved-place-list">{places.map(({ location }) => <article className="saved-place-row" key={location._id}><span className="saved-place-pin">⌖</span><div><strong>{location.name}</strong><small>{[location.city, location.state, location.country].filter(Boolean).join(", ")}</small></div><button type="button" className="outline-button" onClick={() => onOpenLocation?.(location._id)}>Open</button><button type="button" className="outline-button" disabled={removingId === String(location._id)} onClick={() => removePlace(location._id)}>{removingId === String(location._id) ? "Removing..." : "Remove"}</button></article>)}</div> : <p className="empty-state">Places you save will appear here.</p>}
    </PageFrame>;
}

export function AdminView() {
    const [stats, setStats] = useState(null);
    const [reports, setReports] = useState([]);
    const [statusFilter, setStatusFilter] = useState("open");
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [verifyUsername, setVerifyUsername] = useState("");
    const [loading, setLoading] = useState(true);

    const loadAdminData = useCallback(async (filter = statusFilter) => {
        setLoading(true);
        setError("");
        try {
            const [statsRes, reportsRes] = await Promise.all([
                apiFetch("/api/admin/stats"),
                apiFetch(`/api/admin/reports?status=${encodeURIComponent(filter)}`)
            ]);
            const [statsData, reportsData] = await Promise.all([statsRes.json(), reportsRes.json()]);
            if (!statsRes.ok) throw new Error(statsData.message || "Admin access required.");
            if (!reportsRes.ok) throw new Error(reportsData.message || "Unable to load reports.");
            setStats(statsData);
            setReports(reportsData.reports || []);
        } catch (loadError) {
            setError(loadError.message || "Unable to load moderation dashboard.");
        } finally {
            setLoading(false);
        }
    }, [statusFilter]);

    useEffect(() => {
        void loadAdminData(statusFilter);
    }, [statusFilter, loadAdminData]);

    const updateReportStatus = async (reportId, status) => {
        setError("");
        setNotice("");
        try {
            const response = await apiFetch(`/api/admin/reports/${reportId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to update report.");
            setNotice(`Report marked as ${status}.`);
            void loadAdminData(statusFilter);
        } catch (updateError) {
            setError(updateError.message || "Unable to update report.");
        }
    };

    const removeReportedPost = async (postId) => {
        if (!window.confirm("Remove this post and resolve open reports?")) return;
        setError("");
        setNotice("");
        try {
            const response = await apiFetch(`/api/admin/posts/${postId}`, { method: "DELETE" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to remove post.");
            setNotice("Post removed and related open reports resolved.");
            void loadAdminData(statusFilter);
        } catch (deleteError) {
            setError(deleteError.message || "Unable to remove post.");
        }
    };

    const toggleVerifyByUsername = async (event) => {
        event.preventDefault();
        const username = verifyUsername.trim().replace(/^@/, "");
        if (!username) return;
        setError("");
        setNotice("");
        try {
            const searchRes = await apiFetch(`/api/users/search?q=${encodeURIComponent(username)}`);
            const users = await searchRes.json();
            const match = Array.isArray(users) ? users.find((item) => item.username?.toLowerCase() === username.toLowerCase()) : null;
            if (!match) throw new Error("User not found.");
            const response = await apiFetch(`/api/admin/users/${match._id}/verify`, { method: "PATCH" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to toggle verified badge.");
            setNotice(`@${data.user.username} is now ${data.user.isVerified ? "verified ✓" : "unverified"}.`);
            setVerifyUsername("");
            void loadAdminData(statusFilter);
        } catch (verifyError) {
            setError(verifyError.message || "Unable to update verified badge.");
        }
    };

    const metricItems = stats ? [
        ["Users", stats.users],
        ["Posts", stats.posts],
        ["Reels", stats.reels],
        ["Open Reports", stats.openReports],
        ["Total Reports", stats.totalReports],
        ["Verified", stats.verifiedUsers]
    ] : [];

    return <PageFrame eyebrow="CONTENT MODERATION" title="Admin Dashboard">
        {error && <p className="notice" role="alert">{error}</p>}
        {notice && <p className="notice" role="status">{notice}</p>}
        {stats && (
            <div className="metric-grid">
                {metricItems.map(([label, value]) => (
                    <article className="metric-card" key={label}>
                        <span>{label}</span>
                        <strong>{value}</strong>
                        <small>Platform total</small>
                    </article>
                ))}
            </div>
        )}
        <form className="admin-verify-form" onSubmit={toggleVerifyByUsername}>
            <input value={verifyUsername} onChange={(event) => setVerifyUsername(event.target.value)} placeholder="Toggle verified badge by @username" />
            <button type="submit" className="primary-button">Toggle Verify</button>
        </form>
        <div className="admin-filter-row">
            {["open", "reviewed", "resolved", "dismissed", "all"].map((status) => (
                <button type="button" key={status} className={statusFilter === status ? "feed-mode-tab active" : "feed-mode-tab"} onClick={() => setStatusFilter(status)}>
                    {status[0].toUpperCase() + status.slice(1)}
                </button>
            ))}
        </div>
        {loading ? <p className="empty-state">Loading moderation queue...</p>
            : reports.length ? (
                <div className="admin-report-list">
                    {reports.map((report) => (
                        <article className="admin-report-card" key={report._id}>
                            <div className="admin-report-head">
                                <strong>{report.status.toUpperCase()}</strong>
                                <small>{new Date(report.createdAt).toLocaleString()}</small>
                            </div>
                            <p><b>Reporter:</b> @{report.reporter?.username || "unknown"}</p>
                            {report.reportedUser && <p><b>Reported user:</b> @{report.reportedUser.username}</p>}
                            {report.post && <p><b>Reported post:</b> {report.post.caption || "(Media post)"}</p>}
                            <p><b>Reason:</b> {report.reason}</p>
                            <div className="admin-report-actions">
                                <button type="button" className="outline-button" onClick={() => updateReportStatus(report._id, "reviewed")}>Reviewed</button>
                                <button type="button" className="outline-button" onClick={() => updateReportStatus(report._id, "resolved")}>Resolve</button>
                                <button type="button" className="outline-button" onClick={() => updateReportStatus(report._id, "dismissed")}>Dismiss</button>
                                {report.post?._id && <button type="button" className="group-inline-btn danger" onClick={() => removeReportedPost(report.post._id)}>Delete Post</button>}
                            </div>
                        </article>
                    ))}
                </div>
            ) : <p className="empty-state">No reports in this queue.</p>}
    </PageFrame>;
}
