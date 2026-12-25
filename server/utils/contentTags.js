const hashtagPattern = /#([\p{L}\p{N}_]{1,64})/gu;

function normalizeHashtag(value) {
    const tag = String(value || '').trim().replace(/^#/, '').toLowerCase();
    return /^[\p{L}\p{N}_]{1,64}$/u.test(tag) ? tag : '';
}

function collectHashtags(caption, supplied = []) {
    const tags = new Set();
    for (const match of String(caption || '').matchAll(hashtagPattern)) {
        const tag = normalizeHashtag(match[1]);
        if (tag) tags.add(tag);
    }
    if (Array.isArray(supplied)) {
        for (const value of supplied) {
            const tag = normalizeHashtag(value);
            if (tag) tags.add(tag);
        }
    }
    return Array.from(tags).slice(0, 30);
}

module.exports = { collectHashtags, normalizeHashtag };
