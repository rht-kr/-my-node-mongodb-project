import React from "react";

function groupByAge(notifications) {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfWeek = new Date(startOfToday);
    startOfWeek.setDate(startOfWeek.getDate() - 6);
    const groups = { Today: [], "This Week": [], Earlier: [] };

    notifications.forEach((notification) => {
        const createdAt = new Date(notification.createdAt);
        const day = new Date(createdAt.getFullYear(), createdAt.getMonth(), createdAt.getDate());
        if (day >= startOfToday) groups.Today.push(notification);
        else if (day >= startOfWeek) groups["This Week"].push(notification);
        else groups.Earlier.push(notification);
    });
    return Object.entries(groups).filter(([, items]) => items.length);
}

function notificationMessage(notification) {
    switch (notification.type) {
        case "like": return "liked your post";
        case "comment_like": return "liked your comment";
        case "comment": return "commented on your post";
        case "follow": return "started following you";
        case "follow_request": return "requested to follow you";
        case "follow_accept": return "accepted your follow request";
        case "mention": return notification.text;
        case "message": return "sent you a message";
        case "story": return "replied to your story";
        default: return notification.text;
    }
}

export default function NotificationDrawer({ notifications, onClose, onRead, onAction }) {
    const groups = groupByAge(notifications);
    return <div className="notification-backdrop" onClick={onClose}>
        <aside className="notification-drawer" role="dialog" aria-modal="true" aria-labelledby="notification-title" onClick={(event) => event.stopPropagation()}>
            <header className="notification-drawer-header">
                <div><p className="eyebrow">YOUR COMMUNITY</p><h2 id="notification-title">Notifications</h2></div>
                <button type="button" className="close-button" aria-label="Close notifications" onClick={onClose}>×</button>
            </header>
            <div className="notification-drawer-content">
                {!notifications.length && <p className="empty-state">You’re all caught up. New activity will show up here.</p>}
                {groups.map(([group, items]) => <section className="notification-group" key={group}>
                    <h3>{group}</h3>
                    {items.map((notification) => {
                        const actor = notification.actor || {};
                        const postImage = notification.post?.media?.[0]?.url || notification.post?.image;
                        const thumbnail = postImage || actor.profilePicture;
                        const action = notification.type === "follow_request"
                            ? "Confirm"
                            : ["follow", "follow_accept"].includes(notification.type) && notification.followBack
                                ? "Follow Back"
                                : "";
                        return <article className={`notification-item ${notification.read ? "" : "unread"}`} key={notification._id}>
                            <button type="button" className="notification-content" onClick={() => onRead(notification)}>
                                {actor.profilePicture
                                    ? <img className="notification-avatar" src={actor.profilePicture} alt="" />
                                    : <span className="notification-avatar notification-avatar-fallback">{(actor.name || actor.username || "YU").slice(0, 2).toUpperCase()}</span>}
                                <span className="notification-message"><strong>{actor.name || actor.username || "Yuwa member"}</strong> {notificationMessage(notification)}<time>{new Date(notification.createdAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</time></span>
                                {thumbnail && <img className="notification-thumbnail" src={thumbnail} alt="" />}
                                {!notification.read && <span className="notification-unread-dot" aria-label="Unread" />}
                            </button>
                            {action && <button type="button" className="notification-action" onClick={() => onAction(notification, action)}>{action}</button>}
                        </article>;
                    })}
                </section>)}
            </div>
        </aside>
    </div>;
}
