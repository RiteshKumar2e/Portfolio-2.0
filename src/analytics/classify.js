/**
 * Pure helpers for the tracker: turn a click or a section into an analytics
 * event. No DOM globals here, so they run under `node --test` as well.
 *
 * What is never captured: form field values, typed text, query strings.
 */

export const SECTION_TITLES = {
    home: 'Home',
    work: 'Work',
    ask: 'Ask AI',
    projects: 'Projects',
    skills: 'Skills',
    experience: 'Journey',
    achievements: 'Achievements',
    contact: 'Contact',
};

const SECTION_ID = /^[a-z0-9][a-z0-9-]{0,40}$/;

/** `work` -> { page: '/#work', title: 'Work' }; junk ids -> null. */
export function sectionPage(id, path = '/') {
    const clean = String(id || '').toLowerCase();
    if (!SECTION_ID.test(clean)) return null;
    return { page: `${path}#${clean}`, title: SECTION_TITLES[clean] || clean };
}

/** Collapse whitespace and cut, for labels taken from visible text. */
export function shortText(text, limit = 80) {
    return String(text || '').replace(/\s+/g, ' ').trim().slice(0, limit);
}

/** 'Résumé · ML' / '/X_Resume_SDE.pdf' -> 'ML' / 'SDE'. */
export function resumeKind(text) {
    const match = /\b(SDE|ML)\b/i.exec(String(text || '').replace(/_/g, ' '));
    return match ? match[1].toUpperCase() : 'Résumé';
}

function stripQuery(url) {
    return String(url || '').split(/[?#]/)[0];
}

/**
 * Build a lookup from a project's live/repo URL to its title.
 * @param {{title: string, repo?: string, live?: string}[]} projects
 */
export function projectIndex(projects) {
    const index = new Map();
    for (const p of projects || []) {
        for (const url of [p.repo, p.live]) {
            if (url) index.set(stripQuery(url).replace(/\/$/, '').toLowerCase(), p.title);
        }
    }
    return index;
}

/**
 * A click on a link -> one event, or null when it is not worth recording.
 *
 * @param {object} link
 * @param {string} link.href      absolute URL of the anchor
 * @param {string} link.text      its visible text
 * @param {string} link.host      the site's own host (location.host)
 * @param {Map<string,string>} projects  from projectIndex()
 */
export function classifyLink({ href, text, host }, projects) {
    if (!href) return null;
    if (href.startsWith('mailto:')) return { type: 'contact', label: 'Email link' };
    if (href.startsWith('tel:')) return { type: 'contact', label: 'Phone link' };

    let url;
    try {
        url = new URL(href);
    } catch {
        return null;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

    if (/\.pdf$/i.test(url.pathname)) {
        return { type: 'resume_download', label: resumeKind(url.pathname), target: url.pathname };
    }
    const bare = `${url.origin}${url.pathname}`.replace(/\/$/, '').toLowerCase();
    const title = projects && projects.get(bare);
    if (title) {
        const kind = /github\.com/i.test(url.host) ? 'code' : 'live';
        return { type: 'project_click', label: title, target: `${url.origin}${url.pathname}`, kind };
    }
    if (url.host !== host) {
        return { type: 'link_click', label: shortText(text, 60) || url.host, target: `${url.origin}${url.pathname}` };
    }
    // same-site links: section anchors and pages such as /privacy.html
    const page = `${url.pathname}${url.hash}`;
    return { type: 'nav_click', label: shortText(text, 60) || page, target: page };
}

// Controls whose clicks are noise, not intent: closing things, paging through
// the résumé book, the arcade pad, stopping a stream.
const NOISE = /^(close|cancel|exit|stop|hide the details|show less|back to|previous page|next page|try again|←|→|✕)/i;

/**
 * A click on something that is not a link (buttons, desk items).
 *
 * @param {object} el
 * @param {string} el.text        visible text of the button
 * @param {string} el.ariaLabel   its aria-label, if any
 * @param {string} el.section     id of the section it sits in
 * @param {boolean} el.caseToggle it is a case study's "How I did it" button
 * @param {string} el.expanded    its aria-expanded before the click
 * @param {string} el.caseTitle   the case study heading, for caseToggle
 * @param {string} [el.area]      'nav' (dock, menu, logo), 'game', 'form' or ''
 * @param {boolean} [el.submit]   it submits a form (the submit itself is recorded)
 * @param {boolean} [el.disabled]
 */
export function classifyButton(el) {
    const text = shortText(el.text, 60);
    const aria = shortText(el.ariaLabel, 60);
    if (el.disabled || el.submit || el.area === 'game') return null;
    if (el.caseToggle) {
        return el.expanded === 'true' ? null : { type: 'case_open', label: shortText(el.caseTitle, 120) };
    }
    if (/r[ée]sum[ée]/i.test(text) && !/download/i.test(text) && !NOISE.test(text)) {
        return { type: 'resume_view', label: resumeKind(text) };
    }
    if (el.section === 'contact') {
        const label = aria || text;
        return label ? { type: 'contact', label } : null;
    }
    if (el.area === 'nav') {
        // menu items read "01Work": drop the counter
        const label = text.replace(/^\d+\s*/, '') || aria;
        return label ? { type: 'nav_click', label } : null;
    }
    if (NOISE.test(text) || NOISE.test(aria)) return null;
    const label = aria || text;
    return label ? { type: 'button_click', label } : null;
}
