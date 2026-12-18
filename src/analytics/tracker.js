/**
 * Digital footprint tracker: anonymous, first-party, no cookies.
 *
 * Loaded lazily after the page is interactive (see main.tsx), so it never
 * competes with the 3D scene for the first paint. Everything is sent with
 * navigator.sendBeacon as text/plain, which needs no CORS preflight and never
 * blocks navigation. Any failure here is swallowed: analytics must not be able
 * to break the portfolio.
 *
 * What it records: which sections are viewed, for how long the tab is open
 * and visible, résumé downloads and views, project and outbound link clicks,
 * contact-desk use and that a question was asked (never its text).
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
const ENDPOINT = `${AI_API_BASE}/api/analytics/collect`;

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
            lastPage = '';
            seenProjects.clear();
            if (event.type !== 'pageview') queue.push({ type: 'pageview', page: currentPage(), title: '', t: Date.now() });
        }
        queue.push({ ...event, t: Date.now() });
        if (urgent || queue.length >= 20) send();
        else schedule(4000);
    }

    function currentPage() {
        return lastPage || sectionPage((location.hash || '#home').slice(1))?.page || '/';
    }

    function pageview(id) {
        const section = sectionPage(id);
        if (!section || section.page === lastPage) return;
        lastPage = section.page;
        track({ type: 'pageview', page: section.page, title: section.title });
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

    // -- clicks: one capture listener for the whole page, no component changes
    function onClick(event) {
        const target = event.target instanceof Element ? event.target : null;
        if (!target) return;
        const link = target.closest('a[href]');
        if (link) {
            const found = classifyLink({ href: link.href, text: link.textContent, host: location.host }, projectsByUrl);
            if (found) {
                // `kind` (live/code) is visible from the target URL; the label stays the
                // project title so views and clicks group under one name.
                const { kind: _kind, ...rest } = found;
                track({ ...rest, page: currentPage() }, true);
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
        });
        if (found) track({ ...found, page: currentPage() });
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
            track({ type: 'heartbeat' }, true);
            startHeartbeat();
        }
    }

    document.addEventListener('click', onClick, true);
    document.addEventListener('submit', onSubmit, true);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);

    // first view: whichever section the visit lands on
    pageview((location.hash || '#home').slice(1));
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

/** Start tracking if consent, settings and the browser all allow it. */
export function startTracking() {
    try {
        const mode = String(import.meta.env.VITE_ANALYTICS_CONSENT || 'notice').toLowerCase();
        if (import.meta.env.VITE_ANALYTICS_ENABLED === 'false' || mode === 'off') return;
        if (active || navigator.webdriver || privacySignal()) return;
        const choice = store.get(localStorage, CONSENT_KEY);
        if (choice === 'denied') return;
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
