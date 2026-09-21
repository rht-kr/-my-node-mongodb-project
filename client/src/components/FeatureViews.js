import React, { useEffect, useState } from "react";

const API_URL = "http://localhost:4000";
const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem("token") || ""}` });

function PageFrame({ eyebrow, title, children, action }) {
    return <section className="feature-page"><div className="feature-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1></div>{action}</div>{children}</section>;
}

export function DashboardView() {
    const [data, setData] = useState(null);
    useEffect(() => { fetch(`${API_URL}/api/settings/dashboard`, { headers: authHeaders() }).then((response) => response.ok ? response.json() : null).then(setData).catch(() => undefined); }, []);
    const metrics = data ? [["Views", data.views], ["Reach", data.reach], ["Engagement", data.engagement], ["Likes", data.likes], ["Comments", data.comments], ["Followers", data.followers]] : [];
    return <PageFrame eyebrow="YOUR YUWA DASHBOARD" title="See what is moving" action={<span className="feature-period">Last 30 days</span>}>
        <div className="metric-grid">{metrics.map(([label, value]) => <article className="metric-card" key={label}><span>{label}</span><strong>{value}</strong><small>Across your Yuwa activity</small></article>)}</div>
        <section className="chart-panel"><div className="section-title"><h2>Post performance</h2><span>{data?.posts || 0} posts</span></div><div className="bar-chart">{(data?.series || []).map((item) => <div className="bar-column" key={item.date}><div className="bar" style={{ height: `${Math.max(12, Math.min(100, item.likes * 8 + item.comments * 4))}%` }} /><small>{new Date(item.date).toLocaleDateString([], { month: "short", day: "numeric" })}</small></div>)}</div>{!data?.series?.length && <p className="empty-state">Publish a post to start seeing your analytics.</p>}</section>
        <div className="analytics-grid"><article><strong>Reel analytics</strong><p>Views and completion insights will appear here as your video library grows.</p></article><article><strong>Story analytics</strong><p>Track viewers, replies, and reactions from your active stories.</p></article></div>
    </PageFrame>;
}

export function SettingsView({ onAccountCenter }) {
    const [sections, setSections] = useState([]);
    const [isPrivate, setIsPrivate] = useState(false);
    useEffect(() => { fetch(`${API_URL}/api/settings/activity`, { headers: authHeaders() }).then((response) => response.json()).then((data) => setSections(data.sections || [])).catch(() => undefined); }, []);
    const groups = { Account: sections.slice(0, 6), "Your YUWA activity": sections.slice(6, 13), Privacy: sections.slice(13, 18), Content: sections.slice(18, 21), Support: sections.slice(21) };
    return <PageFrame eyebrow="SETTINGS & ACTIVITY" title="Make Yuwa yours"><div className="settings-layout"><div className="settings-list">{Object.entries(groups).map(([group, items]) => <section className="settings-group" key={group}><h2>{group}</h2>{items.map((item) => <button key={item} onClick={() => item === "Accounts Center" ? onAccountCenter() : undefined}><span>{item}</span><b>›</b></button>)}</section>)}</div><aside className="settings-side"><div className="settings-callout"><p className="eyebrow">PRIVACY</p><h2>Your account, your pace.</h2><p>Choose how public your profile feels and keep control of what you share.</p><label className="switch-row"><span>Private account</span><input type="checkbox" checked={isPrivate} onChange={(event) => { setIsPrivate(event.target.checked); fetch(`${API_URL}/api/settings/privacy`, { method: "PATCH", headers: { ...authHeaders(), "Content-Type": "application/json" }, body: JSON.stringify({ isPrivate: event.target.checked }) }); }} /></label></div></aside></div></PageFrame>;
}

export function AccountCenterView() {
    const [data, setData] = useState(null);
    useEffect(() => { fetch(`${API_URL}/api/settings/account-center`, { headers: authHeaders() }).then((response) => response.json()).then(setData).catch(() => undefined); }, []);
    return <PageFrame eyebrow="ACCOUNT CENTER" title="One place for your account"><div className="account-hero"><span className="avatar profile-page-avatar">{(data?.user?.name || "YU").slice(0, 2).toUpperCase()}</span><div><h2>{data?.user?.name || "Your account"}</h2><p>{data?.user?.email || "Loading account details..."}</p></div></div><div className="account-grid">{(data?.sections || []).map((section) => <button key={section}><span>{section}</span><b>›</b></button>)}</div></PageFrame>;
}

export function ExploreView({ onOpenLocation }) {
    const [query, setQuery] = useState("");
    const [results, setResults] = useState({ users: [], posts: [], reels: [], locations: [] });
    useEffect(() => { const timer = setTimeout(() => { if (query.trim().length < 2) return; fetch(`${API_URL}/api/search?q=${encodeURIComponent(query)}`, { headers: authHeaders() }).then((response) => response.ok ? response.json() : null).then((data) => data && setResults(data)).catch(() => undefined); }, 350); return () => clearTimeout(timer); }, [query]);
    return <PageFrame eyebrow="FIND YOUR PEOPLE" title="Explore ideas"><label className="feature-search"><span>⌕</span><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search users, posts, reels, hashtags, places..." /></label>{query.length < 2 ? <div className="explore-intro"><strong>Search the whole Yuwa world.</strong><p>Find a creator, a place, a reel, or a phrase that makes you curious.</p></div> : <div className="search-results"><ResultSection title="People" items={results.users} render={(item) => <div className="result-person"><span className="avatar">{(item.name || "YU").slice(0, 2).toUpperCase()}</span><div><strong>{item.name}</strong><small>@{item.username || "member"}</small></div><button>Follow</button></div>} /><ResultSection title="Places" items={results.locations} render={(item) => <button className="result-location" onClick={() => onOpenLocation(item._id)}><span>⌖</span><div><strong>{item.name}</strong><small>{[item.city, item.state, item.country].filter(Boolean).join(", ")}</small></div><b>›</b></button>} /><ResultSection title="Posts and reels" items={[...results.posts, ...results.reels]} render={(item) => <article className="result-post"><img src={item.image || item.video} alt={item.caption || "Yuwa result"} /><p>{item.caption || "Yuwa media"}</p></article>} /></div>}</PageFrame>;
}

function ResultSection({ title, items, render }) { return <section className="result-section"><div className="section-title"><h2>{title}</h2><span>{items.length} results</span></div>{items.length ? items.map((item) => <React.Fragment key={item._id}>{render(item)}</React.Fragment>) : <p className="empty-state">Nothing here yet.</p>}</section>; }

export function ReelsView() {
    const [reels, setReels] = useState([]);
    useEffect(() => { fetch(`${API_URL}/api/reels`, { headers: authHeaders() }).then((response) => response.ok ? response.json() : { reels: [] }).then((data) => setReels(data.reels || [])).catch(() => undefined); }, []);
    return <PageFrame eyebrow="VIDEO JOURNAL" title="Reels"><div className="reels-feed">{reels.map((reel) => <article className="reel-card" key={reel._id}><video src={reel.video} controls loop muted playsInline onPlay={() => fetch(`${API_URL}/api/reels/${reel._id}/view`, { method: "POST", headers: authHeaders() })} /><div className="reel-overlay"><strong>{reel.user?.name || "Yuwa creator"}</strong><p>{reel.caption}</p><small>{reel.views} views · {reel.likes?.length || 0} likes</small></div></article>)}</div>{!reels.length && <p className="empty-state">Reels from your community will appear here.</p>}</PageFrame>;
}

export function LocationView({ locationId }) {
    const [data, setData] = useState(null);
    useEffect(() => { if (!locationId) return; fetch(`${API_URL}/api/locations/${locationId}`, { headers: authHeaders() }).then((response) => response.ok ? response.json() : null).then(setData).catch(() => undefined); }, [locationId]);
    const location = data?.location;
    return <PageFrame eyebrow="YUWA PLACES" title={location?.name || "Location"}><div className="location-hero"><div className="map-placeholder"><span>⌖</span><strong>{location?.city || "Nearby"}</strong><small>Map preview · exact coordinates stay private</small></div><div><h2>{location?.name || "Loading place..."}</h2><p>{[location?.address, location?.city, location?.state, location?.country].filter(Boolean).join(", ")}</p><button className="outline-button">Save location</button><button className="outline-button">Share location</button></div></div><div className="location-tabs"><button className="active">Popular posts</button><button>Recent posts</button><button>Reels</button></div><div className="location-grid">{(data?.posts || []).map((post) => <img key={post._id} src={post.image} alt={post.caption || "Location post"} />)}</div>{!data?.posts?.length && <p className="empty-state">No posts have been shared at this place yet.</p>}</PageFrame>;
}
