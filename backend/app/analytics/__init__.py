"""Digital footprint: privacy-conscious visitor analytics, stored in Turso.

Modules
    migrations — versioned schema for the analytics tables
    classify   — user-agent, referrer and page-path normalisation (pure)
    store      — ingest of tracking batches and every dashboard query
    mailer     — SMTP delivery with retries (stdlib smtplib/email only)
    notify     — which visits deserve an email, dedupe, the daily summary
    auth       — owner sign-in for the dashboard (signed, expiring sessions)
    routes     — the FastAPI router mounted by app.main
"""
