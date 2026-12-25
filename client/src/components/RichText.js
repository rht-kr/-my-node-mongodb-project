import React from "react";

const tokenPattern = /#[\p{L}\p{N}_]{1,64}|@[a-zA-Z0-9_]{3,24}/gu;

export default function RichText({ text, onHashtag, onMention }) {
    const value = String(text || "");
    const parts = [];
    let lastIndex = 0;

    for (const match of value.matchAll(tokenPattern)) {
        const token = match[0];
        const index = match.index;
        if (index > lastIndex) parts.push(value.slice(lastIndex, index));
        if (token.startsWith("#")) {
            parts.push(<button type="button" className="rich-text-link" key={`tag-${index}`} onClick={() => onHashtag?.(token.slice(1))}>{token}</button>);
        } else {
            parts.push(<button type="button" className="rich-text-link" key={`mention-${index}`} onClick={() => onMention?.(token.slice(1))}>{token}</button>);
        }
        lastIndex = index + token.length;
    }

    if (lastIndex < value.length) parts.push(value.slice(lastIndex));
    return <>{parts}</>;
}
