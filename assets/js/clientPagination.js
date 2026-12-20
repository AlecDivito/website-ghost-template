/*
Client-side pagination for custom pages (blog, projects).

Custom pages don't have paginated routes (/blog/page/2/ 404s) and Ghost's
{{pagination}} helper can't build links without route pagination metadata, so
pages render all posts (limit="all") and this module paginates the rendered
cards in the browser. Progressive enhancement: without JS all posts stay
visible and the nav simply shows "Page 1 of N".
*/

const PARAM = 'page';
const DEFAULT_PER_PAGE = 12;

function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
}

// The server reports pages relative to the {{#get}} limit (limit="all" gives
// pages=1), so derive the page count from the rendered total instead.
function getPages(nav) {
    const total = parseInt(nav.dataset.total, 10) || 0;
    const perPage = parseInt(nav.dataset.perPage, 10) || DEFAULT_PER_PAGE;
    return Math.max(1, Math.ceil(total / perPage));
}

function getPageFromUrl(pages) {
    const params = new URLSearchParams(window.location.search);
    const raw = parseInt(params.get(PARAM), 10);
    if (Number.isNaN(raw) || raw < 1) {
        return 1;
    }
    return clamp(raw, 1, pages);
}

// Build the page URL for a given page number (1 => no query param).
function buildUrl(page) {
    const url = new URL(window.location.href);
    if (page <= 1) {
        url.searchParams.delete(PARAM);
    } else {
        url.searchParams.set(PARAM, String(page));
    }
    return url.toString();
}

function renderNav(nav, page) {
    const pages = getPages(nav);
    const parts = [];

    parts.push(
        `<a class="newer-posts${page <= 1 ? ' is-disabled' : ''}" href="${buildUrl(
            page - 1
        )}" data-page="${page - 1}"${page <= 1 ? ' aria-disabled="true"' : ''}>` +
            '<span aria-hidden="true">&larr;</span> Newer</a>'
    );

    const numbers = [];
    for (let i = 1; i <= pages; i += 1) {
        numbers.push(i);
    }
    // Keep the number list short: always show first, last, and neighbours of the current page.
    const shown = numbers.filter(
        (n) => n === 1 || n === pages || Math.abs(n - page) <= 2
    );
    let last = 0;
    shown.forEach((n) => {
        if (last && n - last > 1) {
            parts.push('<span class="page-number page-number--gap">&hellip;</span>');
        }
        parts.push(
            `<a class="page-number${n === page ? ' is-current' : ''}" href="${buildUrl(
                n
            )}" data-page="${n}"${n === page ? ' aria-current="page"' : ''}>${n}</a>`
        );
        last = n;
    });

    parts.push(
        `<a class="older-posts${page >= pages ? ' is-disabled' : ''}" href="${buildUrl(
            page + 1
        )}" data-page="${page + 1}"${page >= pages ? ' aria-disabled="true"' : ''}>` +
            'Older <span aria-hidden="true">&rarr;</span></a>'
    );

    nav.innerHTML = parts.join('');
}

function applyPage(nav, page, options) {
    const pages = getPages(nav);
    const perPage = parseInt(nav.dataset.perPage, 10) || DEFAULT_PER_PAGE;
    page = clamp(page, 1, pages);

    const feed = nav.closest('section, div.page')?.querySelector('[data-pagination-feed]')
        || nav.parentElement.querySelector('[data-pagination-feed]');
    if (!feed) {
        return;
    }

    const items = Array.from(feed.children);
    items.forEach((item, index) => {
        const visible = index >= (page - 1) * perPage && index < page * perPage;
        item.hidden = !visible;
    });

    renderNav(nav, page);
    nav.dataset.currentPage = String(page);

    if (options && options.updateUrl === false) {
        return;
    }

    const url = buildUrl(page);
    if (url !== window.location.href) {
        window.history.pushState({ ghPaginationPage: page }, '', url);
    }
}

function findNav() {
    return document.querySelector('[data-pagination]');
}

// Nav clicks are delegated from document so they survive view-transition
// body swaps without re-binding; listeners are registered only once.
let listenersRegistered = false;

function registerDelegatedListeners() {
    if (listenersRegistered) {
        return;
    }
    listenersRegistered = true;

    document.addEventListener('click', (event) => {
        const link = event.target.closest('[data-pagination] a[data-page]');
        if (!link) {
            return;
        }
        const nav = link.closest('[data-pagination]');
        const target = parseInt(link.dataset.page, 10);
        const pages = getPages(nav);
        if (Number.isNaN(target) || target < 1 || target > pages) {
            event.preventDefault();
            return;
        }
        event.preventDefault();
        if (target === parseInt(nav.dataset.currentPage, 10)) {
            return;
        }
        applyPage(nav, target);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    // Keep the visible slice in sync with back/forward navigation.
    window.addEventListener('popstate', () => {
        const nav = findNav();
        if (!nav) {
            return;
        }
        applyPage(nav, getPageFromUrl(getPages(nav)), {
            updateUrl: false
        });
    });
}

export default function initClientPagination() {
    registerDelegatedListeners();

    const nav = findNav();
    if (!nav) {
        return;
    }

    const pages = getPages(nav);
    if (pages <= 1) {
        return;
    }

    // Re-init after a body swap: re-apply the slice for the current URL.
    const startPage = getPageFromUrl(pages);
    applyPage(nav, startPage, { updateUrl: false });
}