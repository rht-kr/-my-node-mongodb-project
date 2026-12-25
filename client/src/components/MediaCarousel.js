import React, { useEffect, useRef, useState } from "react";

const filterStyles = {
    Normal: "none",
    Clarendon: "contrast(1.18) saturate(1.35)",
    Gingham: "brightness(1.06) sepia(.12) hue-rotate(-8deg)",
    Noir: "grayscale(1) contrast(1.15)",
    Warm: "sepia(.22) saturate(1.35) hue-rotate(-8deg)"
};

export default function MediaCarousel({ mediaItems, image, mediaType, caption, onDoubleClick }) {
    const items = mediaItems?.length
        ? mediaItems
        : image ? [{ url: image, mediaType: mediaType === "reel" ? "video" : "photo" }] : [];
    const [activeIndex, setActiveIndex] = useState(0);
    const touchStartX = useRef(null);

    useEffect(() => {
        setActiveIndex(0);
    }, [items.length, items[0]?.url]);

    if (!items.length) return null;
    const activeItem = items[Math.min(activeIndex, items.length - 1)];
    const changeIndex = (direction) => setActiveIndex((current) => Math.min(items.length - 1, Math.max(0, current + direction)));
    const style = {
        aspectRatio: activeItem.aspectRatio === "1:1" ? "1 / 1" : "4 / 5",
        filter: filterStyles[activeItem.filter] || "none"
    };

    return <div
        className="media-carousel"
        onDoubleClick={onDoubleClick}
        onPointerDown={(event) => {
            touchStartX.current = event.pointerType === "touch" ? event.clientX : null;
        }}
        onPointerUp={(event) => {
            if (touchStartX.current === null) return;
            const distance = event.clientX - touchStartX.current;
            touchStartX.current = null;
            if (Math.abs(distance) > 40) changeIndex(distance < 0 ? 1 : -1);
        }}
        onPointerCancel={() => { touchStartX.current = null; }}
    >
        {activeItem.mediaType === "video" || activeItem.mediaType === "reel"
            ? <video className="post-image carousel-media" style={style} src={activeItem.url} controls muted playsInline aria-label={caption || "Community video"} />
            : <img className="post-image carousel-media" style={style} src={activeItem.url} alt={caption || "Community post"} />}
        {items.length > 1 && <>
            <span className="carousel-counter" aria-live="polite">{activeIndex + 1}/{items.length}</span>
            {activeIndex > 0 && <button type="button" className="carousel-arrow carousel-previous" aria-label="Previous media" onClick={(event) => { event.stopPropagation(); changeIndex(-1); }}>‹</button>}
            {activeIndex < items.length - 1 && <button type="button" className="carousel-arrow carousel-next" aria-label="Next media" onClick={(event) => { event.stopPropagation(); changeIndex(1); }}>›</button>}
            <div className="carousel-dots" aria-label={`Media ${activeIndex + 1} of ${items.length}`}>
                {items.map((item, index) => <button
                    type="button"
                    key={`${item.url}-${index}`}
                    className={index === activeIndex ? "active" : ""}
                    aria-label={`Show media ${index + 1}`}
                    aria-current={index === activeIndex ? "true" : undefined}
                    onClick={(event) => { event.stopPropagation(); setActiveIndex(index); }}
                />)}
            </div>
        </>}
    </div>;
}
