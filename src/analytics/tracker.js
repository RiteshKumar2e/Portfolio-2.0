/**
 * Digital footprint tracker: anonymous, first-party, no cookies.
 *
 * Loaded lazily after the page is interactive (see main.tsx), so it never
 * competes with the 3D scene for the first paint. Everything is sent with
 * navigator.sendBeacon as text/plain, which needs no CORS preflight and never
 * blocks navigation. Any failure here is swallowed: analytics must not be able
 * to break the portfolio.
 *
 * What it records: every page load (first visit, refresh, back/forward), which
 * sections are viewed, for how long the tab is open and visible, and every
 * meaningful click (navigation, project and outbound links, résumé, contact,
 * CTA buttons) with the clicked text, element type and destination. Each of
 * these is emailed to the owner by the backend, one email per event; every
 * event carries a random id so a beacon delivered twice is mailed once.
 *
 * What it never records: form values, typed text, query strings, cookies,
 * or anything that identifies a person. The visitor id is a random label kept
 * in this browser's localStorage.
 *
 * Consent (VITE_ANALYTICS_CONSENT):
 *   notice  (default) track, with the privacy notice linked in the footer
 *   opt-in  ask first with a small banner; nothing is sent until "Allow"
 *   off     never track
 * Do Not Track / Global Privacy Control and the opt-out on /privacy.html are
 * always honoured.
 */
import { AI_API_BASE } from '../ai/aiClient.js';
import { visitorId } from '../ai/visitor.js';
import { projects } from '../data';
import { classifyButton, classifyLink, projectIndex, sectionPage, shortText } from './classify.js';

export const CONSENT_KEY = 'ai-portfolio-analytics-v1'; // 'granted' | 'denied'
const SESSION_KEY = 'ai-portfolio-analytics-session-v1';
const SESSION_IDLE_MS = 30 * 60 * 1000;
const HEARTBEAT_MS = 30 * 1000;
const SECTION_DWELL_MS = 900;
const PROJECT_DWELL_MS = 1200;
// The tracker has its own endpoint setting on purpose: a stale VITE_AI_API_URL
// in the hosting dashboard once sent every beacon to a dead backend. In
// production it goes to the live backend unless VITE_ANALYTICS_API_URL says
// otherwise; in development it follows the local AI backend. /api/pulse is the
// same handler as /api/analytics/collect, under a path ad blockers ignore.
const PRODUCTION_API = 'https://portfolio-20-backend-ten.vercel.app';
const API_BASE = String(
    import.meta.env.VITE_ANALYTICS_API_URL || (import.meta.env.DEV ? AI_API_BASE : PRODUCTION_API),
).replace(/\/$/, '');
const ENDPOINT = `${API_BASE}/api/pulse`;
const CLICK_REPEAT_MS = 1500; // a double click is one click

const store = {
    get(storage, key) {
        try {
            return storage.getItem(key);
        } catch {
            return null;
        }
    },
    set(storage, key, value) {
        try {
            storage.setItem(key, value);
        } catch {
            /* private mode */
        }
    },
};

function randomId(prefix) {
    const raw =
        typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID().replace(/-/g, '')
            : `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
    return `${prefix}-${raw.slice(0, 16)}`;
}

/** How this document was loaded: navigate, reload or back_forward. */
function navigationType() {
    try {
        const entry = performance.getEntriesByType('navigation')[0];
        if (entry && entry.type) return entry.type;
        const legacy = performance.navigation && performance.navigation.type;
        return legacy === 1 ? 'reload' : legacy === 2 ? 'back_forward' : 'navigate';
    } catch {
        return 'navigate';
    }
}

/** The page this visitor came from, if it was this same site. */
function sameSiteReferrer() {
    try {
        const ref = new URL(document.referrer);
        return ref.host === location.host ? `${ref.pathname}${ref.hash}` : '';
    } catch {
        return '';
    }
}

/** What kind of thing was clicked, in words for the email. */
function elementType(el) {
    if (el.closest('.dock')) return 'navigation dock button';
    if (el.closest('.menu')) return 'menu item';
    if (el.closest('.brand')) return 'logo';
    if (el.closest('.cord, .cord__knob')) return 'menu pull-cord';
    if (el.closest('article.project')) return el.tagName === 'A' ? 'project card link' : 'project card button';
    if (el.closest('.case')) return 'case study button';
    if (el.closest('.skx__tile, .skx-modal')) return 'skill tile';
    if (el.closest('.chip')) return 'suggestion chip';
    if (el.tagName === 'A') return el.classList.contains('btn') ? 'link button' : 'link';
    if (el.classList.contains('btn')) return 'call-to-action button';
    return 'button';
}

function privacySignal() {
    const nav = navigator;
    return nav.globalPrivacyControl === true || nav.doNotTrack === '1' || window.doNotTrack === '1';
}

/** A session ends after 30 idle minutes, even in a tab that stays open. */
function currentSession(touch = true) {
    const now = Date.now();
    let session = null;
    try {
        session = JSON.parse(store.get(sessionStorage, SESSION_KEY) || 'null');
    } catch {
        session = null;
    }
    const fresh = !session || !session.id || now - (session.last || 0) > SESSION_IDLE_MS;
    if (fresh) session = { id: randomId('s'), last: now };
    if (touch || fresh) {
        session.last = now;
        store.set(sessionStorage, SESSION_KEY, JSON.stringify(session));
    }
    return { id: session.id, fresh };
}

function createTracker() {
    const visitor = visitorId();
    if (!/^v-[A-Za-z0-9]{8,32}$/.test(visitor)) return null;

    const projectsByUrl = projectIndex(projects);
    let queue = [];
    let sessionId = currentSession().id;
    let lastPage = '';
    let prevPage = sameSiteReferrer();
    let lastClick = { key: '', at: 0 };
    let flushTimer = 0;
    let heartbeat = 0;
    let sentContext = false;
    const seenProjects = new Set();

    function context() {
        // Sent with the first batch of a session only; the server keeps it.
        return {
            landing: location.href.slice(0, 600),
            referrer: document.referrer.slice(0, 600),
            screen: window.screen ? `${window.screen.width}x${window.screen.height}` : '',
            lang: navigator.language || '',
            tz: (() => {
                try {
                    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
                } catch {
                    return '';
                }
            })(),
        };
    }

    function send(final = false) {
        clearTimeout(flushTimer);
        flushTimer = 0;
        if (!queue.length) return;
        const now = Date.now();
        const events = queue.splice(0, 60).map(({ t, ...event }) => ({ ...event, age_ms: Math.max(0, now - t) }));
        const body = JSON.stringify({ v: visitor, s: sessionId, events, ...(sentContext ? {} : context()) });
        sentContext = true;
        try {
            const blob = new Blob([body], { type: 'text/plain;charset=UTF-8' });
            if (!(navigator.sendBeacon && navigator.sendBeacon(ENDPOINT, blob))) {
                fetch(ENDPOINT, { method: 'POST', body, keepalive: true, mode: 'no-cors', headers: { 'Content-Type': 'text/plain' } }).catch(() => {});
            }
        } catch {
            /* analytics never throws */
        }
        if (queue.length && !final) send();
    }

    function schedule(delay) {
        if (!flushTimer) flushTimer = setTimeout(send, delay);
    }

    function track(event, urgent = false) {
        const { id, fresh } = currentSession();
        if (fresh && id !== sessionId) {
            // 30 idle minutes passed: whatever is queued belongs to the old visit.
            send();
            sessionId = id;
            sentContext = false;
            const page = currentPage();
            lastPage = '';
            seenProjects.clear();
            // a new visit in a tab left open: announce it like a fresh load
            if (event.type !== 'visit') queue.push({ id: randomId('e'), type: 'visit', page, nav: 'navigate', t: Date.now() });
            if (event.type !== 'pageview') queue.push({ id: randomId('e'), type: 'pageview', page, title: '', t: Date.now() });
        }
        queue.push({ id: randomId('e'), ...event, t: Date.now() });
        if (urgent || queue.length >= 20) send();
        else schedule(4000);
    }

    /** A page load: first visit, refresh, back/forward, or a visit resumed after idling. */
    function visit(nav) {
        track({ type: 'visit', page: currentPage(), nav, prev: prevPage });
    }

    function currentPage() {
        return lastPage || sectionPage((location.hash || '#home').slice(1))?.page || '/';
    }

    function pageview(id, urgent = true) {
        const section = sectionPage(id);
        if (!section || section.page === lastPage) return;
        if (lastPage) prevPage = lastPage;
        lastPage = section.page;
        track({ type: 'pageview', page: section.page, title: section.title, prev: prevPage }, urgent);
    }

    // -- sections: a section is "viewed" once it holds the middle of the screen
    const dwell = new Map();
    const sectionObserver = new IntersectionObserver(
        (entries) => {
            for (const entry of entries) {
                const id = entry.target.id;
                clearTimeout(dwell.get(id));
                if (entry.isIntersecting) dwell.set(id, setTimeout(() => pageview(id), SECTION_DWELL_MS));
            }
        },
        { rootMargin: '-45% 0px -50% 0px' },
    );
    document.querySelectorAll('main section[id], section[id="home"]').forEach((el) => sectionObserver.observe(el));

    // -- project cards that stay on screen for a moment count as a view
    const projectTimers = new Map();
    const projectObserver = new IntersectionObserver(
        (entries) => {
            for (const entry of entries) {
                const title = shortText(entry.target.querySelector('h3')?.textContent, 120);
                if (!title) continue;
                clearTimeout(projectTimers.get(title));
                if (entry.isIntersecting && !seenProjects.has(title)) {
                    projectTimers.set(
                        title,
                        setTimeout(() => {
                            if (seenProjects.has(title)) return;
                            seenProjects.add(title);
                            track({ type: 'project_view', label: title, page: currentPage() });
                        }, PROJECT_DWELL_MS),
                    );
                }
            }
        },
        { threshold: 0.6 },
    );
    document.querySelectorAll('article.project').forEach((el) => projectObserver.observe(el));

    // -- clicks: one capture listener for the whole page (event delegation), so
    // every link and button is covered without touching any component
    function recordClick(found, el) {
        const key = `${found.type}|${found.label}|${found.target || ''}`;
        const now = Date.now();
        if (key === lastClick.key && now - lastClick.at < CLICK_REPEAT_MS) return;
        lastClick = { key, at: now };
        track(
            {
                ...found,
                text: shortText(el.textContent, 120) || shortText(el.getAttribute('aria-label'), 120),
                el: elementType(el),
                page: currentPage(),
                prev: prevPage,
            },
            true,
        );
    }

    function onClick(event) {
        const target = event.target instanceof Element ? event.target : null;
        if (!target || target.closest('[data-track="off"]')) return;
        const link = target.closest('a[href]');
        if (link) {
            const found = classifyLink({ href: link.href, text: link.textContent, host: location.host }, projectsByUrl);
            if (found) {
                // `kind` (live/code) is visible from the target URL; the label stays the
                // project title so views and clicks group under one name.
                const { kind: _kind, ...rest } = found;
                recordClick(rest, link);
            }
            return;
        }
        const button = target.closest('button, [role="button"]');
        if (!button) return;
        const found = classifyButton({
            text: button.textContent,
            ariaLabel: button.getAttribute('aria-label') || '',
            section: button.closest('section[id]')?.id || '',
            caseToggle: button.classList.contains('case__toggle'),
            expanded: button.getAttribute('aria-expanded') || '',
            caseTitle: button.closest('.case')?.querySelector('h3')?.textContent || '',
            area: button.closest('.pad, .game-bar:not(.resume-bar)')
                ? 'game'
                : button.closest('.dock, .menu, .brand')
                  ? 'nav'
                  : '',
            submit: button.getAttribute('type') === 'submit' && !!button.closest('form'),
            disabled: button.disabled === true || button.getAttribute('aria-disabled') === 'true',
        });
        if (found) recordClick(found, button);
    }

    // -- the Ask AI forms: that something was submitted, never what
    function onSubmit(event) {
        const form = event.target instanceof Element ? event.target : null;
        if (!form || !form.closest('#ask')) return;
        if (form.classList.contains('ask__who')) track({ type: 'contact', label: 'Shared details with the AI', page: currentPage() });
        else track({ type: 'chat_open', label: 'Asked the AI a question', page: currentPage() });
    }

    // -- heartbeats only while the tab is visible, so "live" means really there
    function startHeartbeat() {
        clearInterval(heartbeat);
        heartbeat = setInterval(() => track({ type: 'heartbeat' }, true), HEARTBEAT_MS);
    }

    function onVisibility() {
        if (document.visibilityState === 'hidden') {
            clearInterval(heartbeat);
            send(true);
        } else {
            track({ type: 'heartbeat' }, true);
            startHeartbeat();
        }
    }

    function onPageHide() {
        clearInterval(heartbeat);
        queue.push({ type: 'end', t: Date.now() });
        send(true);
    }

    function onPageShow(event) {
        if (event.persisted) {
            // restored from the back/forward cache: a page load the visitor sees
            visit('back_forward');
            startHeartbeat();
        }
    }

    document.addEventListener('click', onClick, true);
    document.addEventListener('submit', onSubmit, true);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);

    // the page load itself, then whichever section it lands on, in one beacon
    const landing = sectionPage((location.hash || '#home').slice(1));
    track({ type: 'visit', page: landing ? landing.page : '/', nav: navigationType(), prev: prevPage });
    pageview((location.hash || '#home').slice(1), false);
    send();
    startHeartbeat();

    return {
        stop() {
            send(true);
            clearInterval(heartbeat);
            sectionObserver.disconnect();
            projectObserver.disconnect();
            document.removeEventListener('click', onClick, true);
            document.removeEventListener('submit', onSubmit, true);
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('pagehide', onPageHide);
            window.removeEventListener('pageshow', onPageShow);
            window.__footprintTracker = false;
        },
    };
}

function showConsentBanner(onChoice) {
    const bar = document.createElement('div');
    bar.className = 'consent';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Analytics consent');
    bar.innerHTML =
        '<p>May this site count your visit? Anonymous analytics only: no ads, no cookies, no cross-site tracking. ' +
        '<a href="/privacy.html">Privacy notice</a></p>' +
        '<div class="consent__actions"><button type="button" class="btn btn--ghost btn--sm" data-choice="denied">No thanks</button>' +
        '<button type="button" class="btn btn--sm" data-choice="granted">Allow</button></div>';
    bar.addEventListener('click', (event) => {
        const choice = event.target instanceof Element ? event.target.getAttribute('data-choice') : null;
        if (!choice) return;
        store.set(localStorage, CONSENT_KEY, choice);
        bar.remove();
        onChoice(choice);
    });
    document.body.appendChild(bar);
}

let active = null;

/** Start tracking if consent, settings and the browser all allow it. Idempotent:
 * a second call (or a second copy of this module) never adds listeners twice. */
export function startTracking() {
    try {
        if (window.__footprintTracker) return;
        const mode = String(import.meta.env.VITE_ANALYTICS_CONSENT || 'notice').toLowerCase();
        if (import.meta.env.VITE_ANALYTICS_ENABLED === 'false' || mode === 'off') return;
        if (active || navigator.webdriver || privacySignal()) return;
        const choice = store.get(localStorage, CONSENT_KEY);
        if (choice === 'denied') return;
        window.__footprintTracker = true;
        if (mode === 'opt-in' && choice !== 'granted') {
            showConsentBanner((picked) => {
                if (picked === 'granted') active = createTracker();
            });
            return;
        }
        active = createTracker();
    } catch {
        /* analytics never breaks the page */
    }
}
