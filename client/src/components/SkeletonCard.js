import React from "react";

export default function SkeletonCard({ variant = "post" }) {
    return <article className={`skeleton-card skeleton-${variant}`} aria-hidden="true">
        <div className="skeleton-header"><span className="shimmer-block skeleton-avatar" /><span className="skeleton-lines"><i className="shimmer-block" /><i className="shimmer-block" /></span></div>
        <div className="shimmer-block skeleton-media" />
        <span className="shimmer-block skeleton-line" />
        <span className="shimmer-block skeleton-line short" />
    </article>;
}
