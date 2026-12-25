import React from "react";
import RichText from "./RichText";

export default function CommentThread({ comments, currentUserId, postUserId, onDelete, onReply, onLike, onHashtag, onMention }) {
    const renderChildren = (parentId, depth) => comments
        .filter((comment) => String(comment.parentCommentId || "") === parentId)
        .map((comment) => <div className="comment-thread-item" key={comment.id} style={{ marginLeft: `${Math.min(depth, 5) * 16}px` }}>
            <article className="comment">
                <span className="avatar comment-avatar">{comment.avatar}</span>
                <div className="comment-body">
                    <strong>{comment.author}</strong>
                    <p><RichText text={comment.text} onHashtag={onHashtag} onMention={onMention} /></p>
                    <small>{comment.time}</small>
                    <div className="comment-actions">
                        <button type="button" onClick={() => onReply(comment)}>Reply</button>
                        <button type="button" className={comment.liked ? "liked" : ""} onClick={() => onLike(comment)} aria-label={comment.liked ? "Unlike comment" : "Like comment"}>♥ <span>{comment.likes || 0}</span></button>
                    </div>
                </div>
                {(comment.userId === String(currentUserId) || String(postUserId) === String(currentUserId))
                    && <button type="button" className="comment-delete" onClick={() => onDelete(comment)} aria-label="Delete comment">×</button>}
            </article>
            <div className="comment-replies">{renderChildren(comment.id, depth + 1)}</div>
        </div>);

    return <div className="comments-list">
        {comments.length ? renderChildren("", 0) : <p className="empty-comments">Be the first to comment.</p>}
    </div>;
}
