#!/usr/bin/env node
/**
 * Seed a local Ghost instance with enough content to exercise pagination.
 *
 * Creates 35 blog posts + 6 project posts and a set of tags so that the
 * blog listing (/page/2/, /page/3/, ...) and tag listings (/tag/<slug>/)
 * span multiple pages. Useful for manually verifying theme pagination.
 *
 * Usage:
 *   GHOST_URL=http://127.0.0.1:2368 \
 *   GHOST_ADMIN_TOKEN=<jwt> \
 *   node scripts/seed.js
 *
 * The admin token is a JWT signed with the secret of an "Admin Integration"
 * API key (Settings → Integration → Admin API). It must have a `kid` header
 * matching the key id and an `aud` of `/admin/`. Ghost rejects tokens whose
 * age exceeds the server's configured maxAge, so sign a fresh one per run.
 *
 * The script is idempotent: it exits early if 30+ posts already exist.
 *
 * Note on tagging: Ghost's post endpoint expects tag *slugs* (or names) in
 * the `tags` array. Passing a tag *id* makes Ghost create a new tag whose
 * slug is the id string, so always pass slugs here.
 */

const GHOST_URL = process.env.GHOST_URL || 'http://127.0.0.1:2368';
const TOKEN = process.env.GHOST_ADMIN_TOKEN || '';
const BASE = `${GHOST_URL}/ghost/api/admin`;

if (!TOKEN) {
    console.error('Missing GHOST_ADMIN_TOKEN. See the header comment for how to sign one.');
    process.exit(1);
}

async function api(path, method = 'GET', body) {
    const res = await fetch(BASE + path, {
        method,
        headers: {
            Authorization: `Ghost ${TOKEN}`,
            'Content-Type': 'application/json'
        },
        body: body ? JSON.stringify(body) : undefined
    });
    const json = await res.json();
    if (!res.ok) {
        throw new Error(`${method} ${path} -> ${res.status}: ${JSON.stringify(json).slice(0, 300)}`);
    }
    return json;
}

// Ghost 5.x sections-based mobiledoc. (A posts-card / "cards" paragraph is
// rejected with "422 Invalid mobiledoc structure".)
function postDoc(n) {
    return JSON.stringify({
        version: '0.3.1',
        atoms: [],
        cards: [],
        markups: [],
        sections: [
            [1, 'p', [
                [0, [], 0, `This is the body of pagination test post number ${n}. It exists so the seeded site has enough content to paginate across multiple pages in the blog listing, tag pages and project listing.`]
            ]]
        ]
    });
}

const TAG_SPECS = [
    {name: 'kubernetes', slug: 'kubernetes'},
    {name: 'networking', slug: 'networking'},
    {name: 'rust', slug: 'rust'},
    {name: 'project', slug: 'project'},
    {name: 'worked-at', slug: 'worked-at'},
    {name: 'empty-tag', slug: 'empty-tag'}
];

const BLOG_TAG_SLUGS = ['kubernetes', 'networking', 'rust'];

(async () => {
    // Idempotency: bail if we already seeded posts.
    const existing = await api('/posts/?limit=all');
    if (existing.posts.length >= 30) {
        console.log(`already seeded (${existing.posts.length} posts); nothing to do`);
        return;
    }

    for (const t of TAG_SPECS) {
        try {
            await api('/tags/', 'POST', {tags: [t]});
            console.log('tag ok:', t.slug);
        } catch (e) {
            console.log('tag skipped/exists:', t.slug, e.message.slice(0, 80));
        }
    }

    // 35 blog posts, spread round-robin across the blog tags.
    for (let i = 1; i <= 35; i++) {
        const n = String(i).padStart(2, '0');
        const tags = [BLOG_TAG_SLUGS[i % 3]];
        if (i % 5 === 0) {
            tags.push('kubernetes');
        }
        await api('/posts/', 'POST', {
            posts: [{
                title: `Pagination test post ${n}`,
                mobiledoc: postDoc(i),
                status: 'published',
                published_at: new Date(Date.now() - i * 3600 * 1000).toISOString(),
                tags
            }]
        });
        if (i % 10 === 0) {
            console.log('posts seeded:', i);
        }
    }

    // 6 project posts.
    for (let i = 1; i <= 6; i++) {
        await api('/posts/', 'POST', {
            posts: [{
                title: `Project ${String(i).padStart(2, '0')}`,
                mobiledoc: postDoc(`project-${i}`),
                status: 'published',
                published_at: new Date(Date.now() - (40 + i) * 3600 * 1000).toISOString(),
                tags: ['project']
            }]
        });
    }
    console.log('project posts seeded: 6');

    const count = await api('/posts/?limit=all');
    console.log('total posts:', count.posts.length);
})().catch((e) => {
    console.error('SEED FAILED:', e.message);
    process.exit(1);
});
