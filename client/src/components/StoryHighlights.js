import React, { useEffect, useState } from "react";
import { apiFetch } from "../api";
import MediaCarousel from "./MediaCarousel";

export default function StoryHighlights({ username, isOwner = false }) {
    const [highlights, setHighlights] = useState([]);
    const [archive, setArchive] = useState([]);
    const [selectedStories, setSelectedStories] = useState([]);
    const [title, setTitle] = useState("");
    const [managerOpen, setManagerOpen] = useState(false);
    const [viewing, setViewing] = useState(null);
    const [storyIndex, setStoryIndex] = useState(0);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        let active = true;
        const path = isOwner ? "/api/stories/highlights" : `/api/stories/highlights/user/${encodeURIComponent(username)}`;
        apiFetch(path)
            .then(async (response) => {
                const data = await response.json();
                if (!response.ok) throw new Error(data.message || "Unable to load story highlights.");
                if (active) setHighlights(data.highlights || []);
            })
            .catch((loadError) => { if (active) setError(loadError.message); });
        return () => { active = false; };
    }, [isOwner, username]);

    const openManager = async () => {
        setError("");
        setLoading(true);
        try {
            const response = await apiFetch("/api/stories/highlights/archive");
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to load your story archive.");
            setArchive(data.stories || []);
            setSelectedStories([]);
            setTitle("");
            setManagerOpen(true);
        } catch (loadError) {
            setError(loadError.message || "Unable to load your story archive.");
        } finally {
            setLoading(false);
        }
    };

    const saveHighlight = async (event) => {
        event.preventDefault();
        setError("");
        setLoading(true);
        try {
            const response = await apiFetch("/api/stories/highlights", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ title, storyIds: selectedStories })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to save story highlight.");
            setHighlights((current) => [
                data.highlight,
                ...current.filter((item) => item._id !== data.highlight._id)
            ]);
            setManagerOpen(false);
        } catch (saveError) {
            setError(saveError.message || "Unable to save story highlight.");
        } finally {
            setLoading(false);
        }
    };

    const deleteHighlight = async (highlight) => {
        if (!window.confirm(`Delete the "${highlight.title}" highlight?`)) return;
        try {
            const response = await apiFetch(`/api/stories/highlights/${highlight._id}`, { method: "DELETE" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to delete highlight.");
            setHighlights((current) => current.filter((item) => item._id !== highlight._id));
            setViewing(null);
        } catch (deleteError) {
            setError(deleteError.message || "Unable to delete highlight.");
        }
    };

    const viewedStory = viewing?.stories?.[storyIndex];
    return <section className="story-highlights">
        <div className="section-title">
            <h2>Story highlights</h2>
            {isOwner && <button type="button" className="outline-button" onClick={openManager} disabled={loading}>{loading ? "Loading..." : "＋ New"}</button>}
        </div>
        {error && <p className="notice" role="alert">{error}</p>}
        <div className="highlight-circles">
            {highlights.map((highlight) => {
                const cover = highlight.stories?.[0];
                return <button type="button" className="highlight-circle" key={highlight._id} onClick={() => { setStoryIndex(0); setViewing(highlight); }}>
                    <span>{cover?.mediaType === "text" ? <span className="highlight-text-cover">{cover.text || "YUWA"}</span> : <img src={cover?.mediaUrl} alt="" />}</span>
                    <small>{highlight.title}</small>
                </button>;
            })}
            {!highlights.length && <p className="empty-state">{isOwner ? "Save stories here so they stay on your profile." : "No highlights yet."}</p>}
        </div>

        {managerOpen && <div className="modal-backdrop" onClick={() => setManagerOpen(false)}>
            <form className="highlight-manager" onSubmit={saveHighlight} onClick={(event) => event.stopPropagation()}>
                <div className="modal-heading"><div><p className="eyebrow">YOUR STORY ARCHIVE</p><h2>Create a highlight</h2></div><button type="button" className="close-button" onClick={() => setManagerOpen(false)} aria-label="Close">×</button></div>
                <label>Highlight name<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={30} required /></label>
                <div className="highlight-archive-list">
                    {archive.map((story) => <label className="highlight-archive-item" key={story.id}>
                        <input type="checkbox" checked={selectedStories.includes(story.id)} onChange={(event) => setSelectedStories((current) => event.target.checked
                            ? [...current, story.id]
                            : current.filter((id) => id !== story.id))} />
                        {story.mediaType === "text" ? <span className="highlight-text-cover">{story.text || "Story"}</span> : <img src={story.mediaUrl} alt="" />}
                        <span>{new Date(story.createdAt).toLocaleDateString()} {story.archived ? "· Archived" : "· Active"}</span>
                    </label>)}
                    {!archive.length && <p className="empty-state">Your active and expired stories will appear here.</p>}
                </div>
                <button className="primary-button" type="submit" disabled={loading || !selectedStories.length}>{loading ? "Saving..." : `Save ${selectedStories.length || ""} stories`}</button>
            </form>
        </div>}

        {viewing && <div className="modal-backdrop" onClick={() => setViewing(null)}>
            <div className="highlight-viewer" onClick={(event) => event.stopPropagation()}>
                <div className="modal-heading"><div><p className="eyebrow">PROFILE HIGHLIGHT</p><h2>{viewing.title}</h2></div><button type="button" className="close-button" onClick={() => setViewing(null)} aria-label="Close">×</button></div>
                {viewedStory?.mediaType === "text"
                    ? <div className="highlight-text-story">{viewedStory.text}</div>
                    : viewedStory && <MediaCarousel mediaItems={[{ url: viewedStory.mediaUrl, mediaType: viewedStory.mediaType === "video" ? "video" : "photo" }]} caption={viewedStory.text} />}
                <div className="highlight-viewer-actions">
                    <button type="button" className="outline-button" disabled={storyIndex <= 0} onClick={() => setStoryIndex((current) => current - 1)}>Previous</button>
                    <span>{storyIndex + 1} / {viewing.stories?.length || 0}</span>
                    <button type="button" className="outline-button" disabled={storyIndex >= (viewing.stories?.length || 1) - 1} onClick={() => setStoryIndex((current) => current + 1)}>Next</button>
                    {isOwner && <button type="button" className="outline-button" onClick={() => deleteHighlight(viewing)}>Delete highlight</button>}
                </div>
            </div>
        </div>}
    </section>;
}
