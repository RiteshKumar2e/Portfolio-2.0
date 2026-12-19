import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { checkHealth } from "../ai/aiClient";
import { useChat } from "../ai/useChat";
import { isIdentityComplete, isValidEmail, isValidLinkedIn, loadIdentity, saveIdentity, syncIdentityReset } from "../ai/visitor";
import Markdown from "../ai/Markdown";
import { profile } from "../data";

/* "Ask my AI": a chat window on the page, backed by the FastAPI service in
   backend/. Answers come only from backend/data/profile.json. */

const MAX_QUESTION = 1000;

const STARTERS = [
  `Tell me about ${profile.first}.`,
  "Walk me through his strongest project.",
  "How much real ML experience does he have?",
  "What has he shipped to production?",
  "Why should we hire him?",
];

type Msg = { id: string; role: "user" | "assistant"; content: string; pending?: boolean; failed?: boolean; stopped?: boolean };
type Identity = { name: string; email: string; company: string; linkedin: string };
type Health = "checking" | "online" | "offline" | "unconfigured";

export default function AskAI() {
  const [language, setLanguage] = useState("auto");
  const [health, setHealth] = useState<Health>("checking");
  const [identity, setIdentity] = useState<Identity>(loadIdentity);
  const [askWho, setAskWho] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const logRef = useRef<HTMLDivElement>(null);

  // The owner wiped the log on the server: forget this visitor's details and threads.
  const clearRef = useRef<() => void>(() => {});
  const applyReset = useCallback((stamp: number) => {
    if (!syncIdentityReset(stamp)) return;
    setIdentity(loadIdentity());
    clearRef.current();
  }, []);

  // useChat is plain JS; passing a variable (not a literal) keeps TS happy about onServerMeta
  const chatOptions = { language, onServerMeta: (p: { identity_reset_at?: number }) => applyReset(p?.identity_reset_at ?? 0) };
  const chat = useChat(chatOptions);
  clearRef.current = chat.clearConversations;
  const messages = chat.messages as Msg[];

  useEffect(() => {
    let cancelled = false;
    const poll = () =>
      checkHealth()
        .then((d: { llm_configured?: boolean; identity_reset_at?: number }) => {
          if (cancelled) return;
          setHealth(d.llm_configured ? "online" : "unconfigured");
          applyReset(d.identity_reset_at ?? 0);
        })
        .catch(() => !cancelled && setHealth("offline"));
    poll();
    const onVisible = () => document.visibilityState === "visible" && poll();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [applyReset]);

  // while unreachable, look again every 30 s (visible tab only) so the status recovers by itself
  useEffect(() => {
    if (health !== "offline") return;
    const id = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      checkHealth()
        .then((d: { llm_configured?: boolean }) => setHealth(d.llm_configured ? "online" : "unconfigured"))
        .catch(() => {});
    }, 30_000);
    return () => clearInterval(id);
  }, [health]);

  // keep the newest message in view, inside the chat window only
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const ask = (text: string) => {
    const q = text.trim();
    if (!q || chat.isStreaming || chat.blocked) return;
    if (!isIdentityComplete(identity)) {
      setPending(q); // asked once per browser, then the question goes through
      setAskWho(true);
      return;
    }
    setInput("");
    chat.send(q);
  };

  const onIdentity = (who: Identity) => {
    const saved = saveIdentity(who) as Identity;
    setIdentity(saved);
    setAskWho(false);
    if (pending) {
      setInput("");
      chat.send(pending);
      setPending(null);
    }
  };

  const status = {
    checking: "Connecting…",
    online: "Online",
    offline: "Unreachable · retrying",
    unconfigured: "Offline",
  }[health];

  return (
    <section id="ask" className="section ask">
      <div className="ask__copy">
        <span className="eyebrow">Ask my AI</span>
        <h2 className="fade-up">
          Ask me <em>anything</em>.
        </h2>
        <p className="fade-up">
          A recruiter-facing assistant that answers questions about my work, projects and experience. It only uses the facts I've
          written down about myself, and says so when it doesn't know.
        </p>
        <div className="ask__starters fade-up">
          {STARTERS.map((s) => (
            <button key={s} className="chip ask__starter" onClick={() => ask(s)} disabled={chat.isStreaming || !!chat.blocked}>
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="ask__window">
        <div className="ask__bar">
          <span className="ask__dots" aria-hidden="true"><i /><i /><i /></span>
          <span className="ask__title">ask-{profile.first.toLowerCase()}.ai</span>
          <span className={`ask__status ask__status--${health}`}><span className="pulse" /> {status}</span>
        </div>

        <div className="ask__log" ref={logRef} aria-live="polite">
          {messages.length === 0 && (
            <div className="ask__empty">
              <p>👋 Hi, I'm {profile.first}'s AI representative.</p>
              <p>Ask about his projects, research, internships or tech stack. Pick a suggested question or type your own.</p>
            </div>
          )}
          {messages.map((m) => (
            <div key={m.id} className={`ask__msg ask__msg--${m.role} ${m.failed ? "ask__msg--failed" : ""}`}>
              {m.role === "assistant" ? (
                m.pending ? (
                  <span className="ask__typing" aria-label="Thinking"><i /><i /><i /></span>
                ) : (
                  <Markdown text={m.content} />
                )
              ) : (
                <p>{m.content}</p>
              )}
            </div>
          ))}
        </div>

        {askWho ? (
          <WhoForm initial={identity} onSave={onIdentity} onCancel={() => { setAskWho(false); setPending(null); }} />
        ) : chat.blocked ? (
          <p className="ask__blocked">{chat.blocked as string}</p>
        ) : (
          <form
            className="ask__form"
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
          >
            <select value={language} onChange={(e) => setLanguage(e.target.value)} aria-label="Answer language">
              <option value="auto">Auto</option>
              <option value="en">English</option>
              <option value="hi">हिंदी</option>
            </select>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about projects, skills, experience…"
              maxLength={MAX_QUESTION}
              aria-label="Your question"
              aria-describedby={input.length > MAX_QUESTION - 150 ? "ask-count" : undefined}
            />
            {input.length > MAX_QUESTION - 150 && (
              <span id="ask-count" className="ask__count" aria-live="polite">{MAX_QUESTION - input.length} left</span>
            )}
            {chat.isStreaming ? (
              <button type="button" className="btn btn--sm btn--ghost" onClick={chat.stop}>Stop</button>
            ) : (
              <button type="submit" className="btn btn--sm" disabled={!input.trim()}>Send ↵</button>
            )}
          </form>
        )}

        <div className="ask__foot">
          {chat.warning && <span className="ask__warn">{chat.warning as string}</span>}
          {chat.error && !chat.warning && messages.some((m) => m.failed) && (
            <button onClick={chat.retryLast}>Try again ↻</button>
          )}
          {messages.length > 0 && <button onClick={chat.newChat}>New chat +</button>}
          {isIdentityComplete(identity) && <span>Asking as {identity.name}</span>}
        </div>
      </div>
    </section>
  );
}

function WhoForm({ initial, onSave, onCancel }: { initial: Identity; onSave: (i: Identity) => void; onCancel: () => void }) {
  const [d, setD] = useState<Identity>(initial);
  // The browser's own "required" pop-up does the telling: empty fields get its
  // standard message, filled-but-wrong fields get one of these.
  const problem = (k: keyof Identity, v: string) => {
    if (!v.trim()) return "";
    if (k === "name" && v.trim().length < 2) return "Please enter your full name.";
    if (k === "email" && !isValidEmail(v)) return "Please enter a valid email address, e.g. you@company.com.";
    if (k === "linkedin" && !isValidLinkedIn(v)) return "Please enter your LinkedIn profile link, e.g. linkedin.com/in/your-name.";
    return "";
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (e.currentTarget.reportValidity()) onSave(d);
  };
  const field = (k: keyof Identity, label: string, type = "text", placeholder = "", required = true) => (
    <label className="ask__field">
      <span>{label}{required ? "" : " (optional)"}</span>
      <input
        type={type}
        name={k}
        value={d[k]}
        placeholder={placeholder}
        required={required}
        ref={(el) => el?.setCustomValidity(problem(k, d[k]))}
        onChange={(e) => setD({ ...d, [k]: e.target.value })}
      />
    </label>
  );
  return (
    <form className="ask__who" onSubmit={submit}>
      <p>
        Before the first answer: who's asking? Asked once, remembered in this browser.{" "}
        <a href="/privacy.html" target="_blank" rel="noopener">How this is used</a>
      </p>
      <div className="ask__who-grid">
        {field("name", "Name", "text", "Your name")}
        {field("email", "Email", "email", "you@company.com")}
        {field("linkedin", "LinkedIn", "text", "linkedin.com/in/…")}
        {field("company", "Company", "text", "Where you work", false)}
      </div>
      <div className="ask__who-actions">
        <button type="button" className="btn btn--sm btn--ghost" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn--sm">Continue ↵</button>
      </div>
    </form>
  );
}
