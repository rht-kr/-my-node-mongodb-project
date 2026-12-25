import React, { useState } from "react";
import { apiFetch } from "../api";

function ProfileEditor({ user, onClose, onSaved, onUserUpdated }) {
    const [form, setForm] = useState({
        name: user.name || "",
        username: user.username || "",
        bio: user.bio || "",
        website: user.website || "",
        profilePicture: user.profilePicture || "",
        coverImage: user.coverImage || ""
    });
    const [saving, setSaving] = useState(false);
    const [uploading, setUploading] = useState("");
    const [error, setError] = useState("");

    const updateField = (event) => {
        setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
    };

    const uploadImage = async (event, field) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
            setError("Choose a JPEG, PNG, or WebP image smaller than 5 MB.");
            return;
        }

        setUploading(field);
        setError("");
        try {
            const body = new FormData();
            body.append("image", file);
            body.append("field", field);
            const response = await apiFetch("/api/users/profile/media", { method: "POST", body });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to upload image.");
            setForm((current) => ({ ...current, [field]: data.user[field] }));
            onUserUpdated(data.user);
            if (data.cleanupWarning) setError("Image updated, but the previous image could not be removed from storage.");
        } catch (error) {
            setError(error.message || "Unable to upload image.");
        } finally {
            setUploading("");
        }
    };

    const saveProfile = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        try {
            const response = await apiFetch("/api/users/profile", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(form)
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Unable to update profile.");
            onSaved(data.user, data.cleanupWarning);
        } catch (error) {
            setError(error.message || "Unable to update profile.");
        } finally {
            setSaving(false);
        }
    };

    return <div className="modal-backdrop" onClick={onClose}>
        <form className="profile-editor" onSubmit={saveProfile} onClick={(event) => event.stopPropagation()}>
            <div className="modal-heading">
                <div><p className="eyebrow">YOUR ACCOUNT</p><h2>Edit profile</h2></div>
                <button type="button" className="close-button" onClick={onClose} aria-label="Close profile editor">×</button>
            </div>
            {error && <p className="auth-error" role="alert">{error}</p>}
            <label>Display name<input name="name" value={form.name} onChange={updateField} maxLength="80" required /></label>
            <label>Username<input name="username" value={form.username} onChange={updateField} minLength="3" maxLength="24" autoComplete="username" required /></label>
            <label>Bio<textarea name="bio" value={form.bio} onChange={updateField} maxLength="160" rows="3" /></label>
            <label>Website<input name="website" type="url" value={form.website} onChange={updateField} maxLength="200" placeholder="https://example.com" /></label>
            <label>Profile picture URL<input name="profilePicture" type="url" value={form.profilePicture} onChange={updateField} placeholder="https://..." /><span className="upload-field"><input type="file" accept="image/jpeg,image/png,image/webp" disabled={Boolean(uploading)} onChange={(event) => uploadImage(event, "profilePicture")} />{uploading === "profilePicture" && <small>Uploading...</small>}</span></label>
            <label>Cover image URL<input name="coverImage" type="url" value={form.coverImage} onChange={updateField} placeholder="https://..." /><span className="upload-field"><input type="file" accept="image/jpeg,image/png,image/webp" disabled={Boolean(uploading)} onChange={(event) => uploadImage(event, "coverImage")} />{uploading === "coverImage" && <small>Uploading...</small>}</span></label>
            <div className="profile-editor-actions">
                <button type="button" className="outline-button" onClick={onClose}>Cancel</button>
                <button type="submit" className="primary-button" disabled={saving || Boolean(uploading)}>{saving ? "Saving..." : "Save profile"}</button>
            </div>
        </form>
    </div>;
}

export default ProfileEditor;
