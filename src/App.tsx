import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { caseStudies, copy, metrics, moreRepos, profile, projects, resumes, type CaseStudy, type ResumeKind } from "./data";
import { city, githubHandle, linkedinHandle, resumeFileFor } from "./derived";
import { sig } from "./signature";
import Roadmap from "./components/Roadmap";
import ContactDesk from "./components/ContactDesk";
import PullCord from "./components/PullCord";
import ResumeBook from "./components/ResumeBook";
import AskAI from "./components/AskAI";
import Achievements from "./components/Achievements";
import SkillsExplorer from "./components/SkillsExplorer";
import DeskScene, { LoadingVeil, setScreenResume } from "./scene/DeskScene";

gsap.registerPlugin(ScrollTrigger);

function useClock(tz: string) {
  const fmt = () => new Date().toLocaleTimeString("en-IN", { timeZone: tz, hour: "numeric", minute: "2-digit" });
  const [t, setT] = useState(fmt);
  useEffect(() => {
    const id = setInterval(() => setT(fmt()), 20000);
    return () => clearInterval(id);
  });
  return t;
}

function useMedia(q: string) {
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [q]);
  return m;
}

/** Heading whose words light up one by one as you scroll. */
function ScrollHeading({ text, as: Tag = "h2" }: { text: string; as?: "h2" | "h3" }) {
  return (
    <Tag className="split" aria-label={text}>
      {text.split(" ").map((w, i) => (
        <span className="split__w" aria-hidden="true" key={i}>
          {w}&nbsp;
        </span>
      ))}
    </Tag>
  );
}

function Pipeline({ steps }: { steps: CaseStudy["diagram"] }) {
  return (
    <div className="pipe" aria-label={"Flow: " + steps.map((s) => s.label).join(" to ")}>
      {steps.map((s, i) => (
        <div className="pipe__step" key={s.label}>
          <span className={`pipe__node pipe__node--${s.kind}`}>{s.label}</span>
          {i < steps.length - 1 && (
            <span className="pipe__link" aria-hidden="true">
              <i style={{ animationDelay: `${i * 0.35}s` }} />
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

function CaseCard({ c, index }: { c: CaseStudy; index: number }) {
  const [open, setOpen] = useState(false);
  return (
    <article className="case" style={{ ["--i" as string]: index }}>
      <div className="case__meta">
        <span className="eyebrow">{String(index + 1).padStart(2, "0")} · {c.tag}</span>
        <h3>{c.title}</h3>
        <p className="case__summary">{c.summary}</p>
      </div>
      <Pipeline steps={c.diagram} />
      <div className="case__results">
        {c.result.map((r) => (
          <div key={r.label}>
            <strong className="roll">{r.value}</strong>
            <span>{r.label}</span>
          </div>
        ))}
      </div>
      <div className="chips">
        {c.stack.map((s) => (
          <span className="chip" key={s}>{s}</span>
        ))}
      </div>
      <button className="case__toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Hide the details" : "How I did it"} <span aria-hidden="true">{open ? "−" : "+"}</span>
      </button>
      {open && (
        <div className="case__detail">
          <h4>The problem</h4>
          <p>{c.problem}</p>
          <h4>What I did</h4>
          <ul>
            {c.approach.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

function NovaMock() {
  return (
    <div className="nova" aria-hidden="true">
      <div className="nova__top">
        <span className="dot" /> # team-chat <em>4 online</em>
      </div>
      <div className="nova__msgs">
        <p className="msg msg--user"><b>Sam</b> can someone recap the launch thread?</p>
        <p className="msg msg--user"><b>Jo</b> /summarize</p>
        <p className="msg msg--ai">
          <b>AI</b> Launch moved to Friday. Testing is done; the export bug is still open (owner: Jo).
        </p>
        <p className="msg msg--user"><b>Sam</b> @ai translate that 🔊</p>
        <p className="msg msg--ai typing"><b>AI</b> <span /><span /><span /></p>
      </div>
    </div>
  );
}

/** Slot-machine roll for a value like "10h → 30m" or "−70%": digits spin, then settle. */
function rollIn(el: HTMLElement) {
  const final = el.dataset.final ?? el.textContent ?? "";
  el.dataset.final = final;
  const obj = { p: 0 };
  return gsap.to(obj, {
    p: 1,
    duration: 1.2,
    ease: "power2.out",
    onUpdate: () => {
      el.textContent = final
        .split("")
        .map((ch, i) => (/\d/.test(ch) && obj.p < 0.35 + (i / final.length) * 0.65 ? String(Math.floor(Math.random() * 10)) : ch))
        .join("");
    },
    onComplete: () => {
      el.textContent = final;
    },
  });
}

const NAV = [
  { id: "home", label: "Home" },
  { id: "work", label: "Work" },
  { id: "ask", label: "Ask AI" },
  { id: "projects", label: "Projects" },
  { id: "experience", label: "Journey" },
  { id: "achievements", label: "Achievements" },
  { id: "contact", label: "Contact" },
];

export default function App() {
  const progress = useRef(0);
  const lockAt = useRef<number | null>(null); // scroll lock point while the computer is off
  const heroRef = useRef<HTMLElement>(null);
  const [sceneOn, setSceneOn] = useState(true);
  const [active, setActive] = useState("home");
  const [lampOn, setLampOn] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [bookOpen, setBookOpen] = useState(false);
  const [bookId, setBookId] = useState("resume");
  const [pulled, setPulled] = useState<string | null>(null);
  const [gameActive, setGameActive] = useState(false);
  const [hoverLabel, setHoverLabel] = useState<string | null>(null);
  const [nearScreen, setNearScreen] = useState(false);
  const tipRef = useRef<HTMLDivElement>(null);
  const compact = useMedia("(max-width: 820px)");
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const time = useClock(profile.timezone);
  const lenisRef = useRef<Lenis | null>(null);
  const [skillOpen, setSkillOpen] = useState(false);

  // "Open my résumé": go to the desk, zoom into the monitor and show the real PDF on its screen
  const [resumeScreen, setResumeScreen] = useState(false);
  const [resumeKind, setResumeKind] = useState<ResumeKind>("sde");
  const openResumeScreen = useCallback((kind: ResumeKind = "sde") => {
    setResumeKind(kind);
    setScreenResume(kind);
    setMenuOpen(false);
    setGameActive(false);
    setLampOn(true);
    if (window.scrollY > 10) {
      if (lenisRef.current) lenisRef.current.scrollTo(0, { immediate: true, force: true });
      else window.scrollTo(0, 0);
    }
    setTimeout(() => setResumeScreen(true), 60);
  }, []);
  const closeResumeScreen = useCallback(() => setResumeScreen(false), []);

  const openBook = useCallback(() => {
    setMenuOpen(false);
    setBookId("resume");
    setBookOpen(true);
  }, []);
  const closeBook = useCallback(() => {
    setBookOpen(false);
    setPulled(null); // the 3D book slides back to where it was
  }, []);
  // a 3D book: pull it out toward the camera first, then open it
  const pullBook = useCallback((section: string) => {
    setGameActive(false);
    setHoverLabel(null);
    setPulled(section);
    setBookId(section);
    setTimeout(() => setBookOpen(true), 980); // open the reader just as the 3D book arrives
  }, []);
  const powerOn = useCallback(() => {
    setLampOn(true);
    setMenuOpen(false);
  }, []);
  const toggleLamp = useCallback(() => {
    setLampOn((v) => !v);
    setGameActive(false);
    setHoverLabel(null);
  }, []);
  // when the computer goes off, remember where to stop scrolling (never pull the reader backwards)
  useEffect(() => {
    lockAt.current = lampOn ? null : Math.max(0.3, progress.current);
  }, [lampOn]);

  const pullCord = () => {
    setMenuOpen((m) => !m);
    setLampOn(menuOpen); // opening the menu switches the lamp off, closing switches it back on
    if (!menuOpen) setGameActive(false);
  };

  useEffect(() => setHoverLabel(null), [gameActive, bookOpen]);

  // phones: keep the active section visible in the sideways-scrolling dock
  useEffect(() => {
    document.querySelector(".dock .is-active")?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [active]);

  useEffect(() => {
    if (bookOpen || menuOpen || gameActive || resumeScreen || skillOpen) lenisRef.current?.stop();
    else lenisRef.current?.start();
  }, [bookOpen, menuOpen, gameActive, resumeScreen, skillOpen]);

  // hover label follows the pointer over the 3D scene
  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (tipRef.current) tipRef.current.style.transform = `translate(${e.clientX + 16}px, ${e.clientY + 18}px)`;
    };
    window.addEventListener("pointermove", move);
    return () => window.removeEventListener("pointermove", move);
  }, []);

  // smooth scroll + every scroll-driven animation on the page
  useEffect(() => {
    const lenis = reduced ? null : new Lenis({ lerp: 0.085 });
    lenisRef.current = lenis;
    const tick = (t: number) => lenis?.raf(t * 1000);
    if (lenis) {
      lenis.on("scroll", ScrollTrigger.update);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
    }

    const ctx = gsap.context(() => {
      // hero camera
      ScrollTrigger.create({
        trigger: heroRef.current,
        start: "top top",
        end: "bottom bottom",
        scrub: true,
        onUpdate: (self) => {
          progress.current = self.progress;
          document.documentElement.style.setProperty("--hero-p", self.progress.toFixed(3));
          // computer off: you can't scroll past the desk until you turn it on
          const lock = lockAt.current;
          if (lock !== null && self.progress > lock + 0.002) {
            const y = self.start + lock * (self.end - self.start);
            if (lenisRef.current) lenisRef.current.scrollTo(y, { immediate: true, force: true });
            else window.scrollTo(0, y);
          }
          const near = (self.progress > 0.3 && self.progress < 0.97) || (lock !== null && self.progress >= lock - 0.01);
          setNearScreen((v) => (v === near ? v : near));
        },
        onToggle: (self) => setSceneOn(self.isActive || self.progress < 1),
      });
      if (reduced) return;

      // headings: words light up with the scroll
      gsap.utils.toArray<HTMLElement>(".split").forEach((h) => {
        const words = h.querySelectorAll(".split__w");
        if (!words.length) return;
        gsap.fromTo(
          words,
          { opacity: 0.12, y: 18, rotateX: -40 },
          { opacity: 1, y: 0, rotateX: 0, stagger: 0.08, ease: "none", scrollTrigger: { trigger: h, start: "top 88%", end: "top 40%", scrub: 0.6 } }
        );
      });
      gsap.utils.toArray<HTMLElement>(".fade-up").forEach((el) => {
        gsap.fromTo(el, { opacity: 0, y: 40 }, { opacity: 1, y: 0, ease: "none", scrollTrigger: { trigger: el, start: "top 92%", end: "top 62%", scrub: 0.6 } });
      });

      // metrics rise in a wave, then their digits roll
      if (document.querySelector(".metric")) gsap.fromTo(".metric", { y: 60, opacity: 0 }, {
        y: 0, opacity: 1, stagger: 0.12, ease: "none",
        scrollTrigger: { trigger: ".metrics", start: "top 95%", end: "top 55%", scrub: 0.6 },
      });
      gsap.utils.toArray<HTMLElement>(".metric strong, .roll").forEach((el) => {
        ScrollTrigger.create({ trigger: el, start: "top 85%", once: true, onEnter: () => rollIn(el) });
      });

      // case studies: cards stack like papers; the pipeline lights up step by step
      const cards = gsap.utils.toArray<HTMLElement>(".case");
      cards.forEach((card, i) => {
        const nodes = card.querySelectorAll<HTMLElement>(".pipe__node");
        const links = card.querySelectorAll<HTMLElement>(".pipe__link");
        ScrollTrigger.create({
          trigger: card,
          start: "top 80%",
          end: "top 25%",
          scrub: true,
          onUpdate: (self) => {
            const lit = self.progress * nodes.length;
            nodes.forEach((n, k) => n.classList.toggle("is-lit", k < lit));
            links.forEach((l, k) => l.classList.toggle("is-lit", k + 1 < lit));
          },
        });
        gsap.fromTo(card, { y: 120, rotateX: 12 }, {
          y: 0, rotateX: 0, ease: "none",
          scrollTrigger: { trigger: card, start: "top 100%", end: "top 45%", scrub: 0.8 },
        });
        const nextCard = cards[i + 1];
        if (nextCard && !compact) {
          gsap.to(card, {
            scale: 0.92, filter: "brightness(0.45) blur(1px)", ease: "none",
            scrollTrigger: { trigger: nextCard, start: "top 85%", end: "top 15%", scrub: true },
          });
        }
      });

      // projects: pinned horizontal gallery on desktop
      const track = document.querySelector<HTMLElement>(".projects");
      if (track && !compact) {
        const distance = () => track.scrollWidth - window.innerWidth + 80;
        gsap.to(track, {
          x: () => -distance(),
          ease: "none",
          scrollTrigger: { trigger: "#projects", start: "top top", end: () => "+=" + distance(), pin: true, scrub: 0.8, invalidateOnRefresh: true, anticipatePin: 1 },
        });
        gsap.utils.toArray<HTMLElement>(".project").forEach((p) => {
          const visual = p.querySelector(".project__visual");
          if (!visual) return; // the "more on GitHub" card has no picture
          gsap.fromTo(visual, { scale: 1.15 }, { scale: 1, ease: "none", scrollTrigger: { trigger: "#projects", start: "top top", end: () => "+=" + distance(), scrub: true } });
        });
      } else {
        gsap.utils.toArray<HTMLElement>(".project").forEach((p) => {
          gsap.fromTo(p, { y: 80, opacity: 0 }, { y: 0, opacity: 1, ease: "none", scrollTrigger: { trigger: p, start: "top 95%", end: "top 60%", scrub: 0.6 } });
        });
      }

      // contact desk: items drop onto the desk as you arrive
      gsap.utils.toArray<HTMLElement>(".desk-item").forEach((it, i) => {
        gsap.from(it, {
          y: -260 - i * 40, rotation: (i % 2 ? 1 : -1) * (20 + i * 6), opacity: 0, ease: "none",
          scrollTrigger: { trigger: ".desk-surface", start: "top 95%", end: "top 35%", scrub: 0.8 },
        });
      });
      if (document.querySelector(".desk-surface")) gsap.fromTo(".desk-surface", { rotateX: 35, y: 80 }, { rotateX: 0, y: 0, ease: "none", scrollTrigger: { trigger: ".desk-surface", start: "top 100%", end: "top 40%", scrub: 0.8 } });
    });

    const sections = NAV.map((n) => document.getElementById(n.id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && setActive(e.target.id)), {
      rootMargin: "-45% 0px -50% 0px",
    });
    sections.forEach((s) => io.observe(s));
    ScrollTrigger.sort();
    ScrollTrigger.refresh();
    const onLoad = () => ScrollTrigger.refresh();
    window.addEventListener("load", onLoad);
    return () => {
      ctx.revert();
      io.disconnect();
      window.removeEventListener("load", onLoad);
      gsap.ticker.remove(tick);
      lenis?.destroy();
    };
  }, [reduced, compact]);

  const go = (id: string) => {
    setMenuOpen(false);
    setLampOn(true);
    const el = document.getElementById(id);
    if (!el) return;
    setTimeout(() => {
      if (lenisRef.current) lenisRef.current.scrollTo(el, { offset: 0, duration: 1.6 });
      else el.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
    }, 50);
  };

  return (
    <div className={`${lampOn ? "" : "lights-off"} ${gameActive || resumeScreen ? "is-gaming" : ""}`}>
      <LoadingVeil />
      <div ref={tipRef} className={`scene-tip ${hoverLabel && !bookOpen ? "scene-tip--on" : ""}`} aria-hidden="true">
        {hoverLabel}
      </div>
      <header className="topbar">
        <button className="brand" onClick={() => go("home")} aria-label="Back to top">
          <img src={sig.white} alt={profile.name} className="sig-write" height={28} style={{ height: "var(--brand-h, 28px)", width: "auto" }} />
        </button>
        <div className="topbar__cv">
          {(Object.keys(resumes) as ResumeKind[]).map((k) => (
            <button key={k} className="btn btn--ghost btn--sm" onClick={() => openResumeScreen(k)}>
              <span className="hide-sm">Résumé · </span>{resumes[k].label}
            </button>
          ))}
        </div>
      </header>

      <PullCord on={lampOn && !menuOpen} onPull={pullCord} />

      <div className={`menu ${menuOpen ? "menu--open" : ""}`} aria-hidden={!menuOpen}>
        <div className="menu__board">
          <span className="eyebrow">Lights off · menu</span>
          <ol>
            {NAV.map((n, i) => (
              <li key={n.id}>
                <button tabIndex={menuOpen ? 0 : -1} onClick={() => go(n.id)}>
                  <em>{String(i + 1).padStart(2, "0")}</em>
                  {n.label}
                </button>
              </li>
            ))}
            {(Object.keys(resumes) as ResumeKind[]).map((k, i) => (
              <li key={k}>
                <button tabIndex={menuOpen ? 0 : -1} onClick={() => openResumeScreen(k)}>
                  <em>{String(NAV.length + i + 1).padStart(2, "0")}</em>Résumé · {resumes[k].label}
                </button>
              </li>
            ))}
          </ol>
          <p className="menu__foot">Pull the cord again to switch the lamp back on.</p>
        </div>
      </div>

      <main>
        <section id="home" className="hero" ref={heroRef}>
          <div className="hero__sticky">
            <Suspense fallback={null}>
              <DeskScene
                progress={progress}
                running={sceneOn && !bookOpen}
                compact={compact}
                lampOn={lampOn}
                onLampClick={toggleLamp}
                onPowerOn={powerOn}
                pulledSection={pulled}
                onBookClick={pullBook}
                gameActive={gameActive}
                onGameChange={setGameActive}
                resumeActive={resumeScreen && !compact}
                onResumeClose={closeResumeScreen}
                onHover={setHoverLabel}
              />
            </Suspense>
            {!lampOn && nearScreen && !gameActive && (
              <div className="power-prompt" role="status">
                <span className="power-prompt__icon" aria-hidden="true">⏻</span>
                <p>The computer is switched off.</p>
                <span>Turn it on to keep scrolling.</span>
                <button className="btn" onClick={powerOn}>Turn on the computer</button>
              </div>
            )}
            {resumeScreen && !compact && (
              <div className="game-bar resume-bar">
                <span>{resumeFileFor(resumeKind)} · scroll to read</span>
                <button className="btn btn--ghost btn--sm" onClick={() => openResumeScreen(resumeKind === "sde" ? "ml" : "sde")}>
                  Show {resumes[resumeKind === "sde" ? "ml" : "sde"].label} résumé
                </button>
                <a className="btn btn--sm" href={resumes[resumeKind].pdf} download={resumeFileFor(resumeKind)}>
                  Download PDF ↓
                </a>
                <button className="btn btn--ghost btn--sm" onClick={closeResumeScreen}>Close ✕</button>
              </div>
            )}
            {gameActive && (
              <div className="game-bar">
                <span>Debug Run · ← → run · Space jump</span>
                <div className="pad" aria-label="Game controls">
                  {[
                    ["ArrowLeft", "◀", "Run left"],
                    ["ArrowRight", "▶", "Run right"],
                    ["Space", "⤒", "Jump"],
                  ].map(([code, glyph, label]) => {
                    const send = (type: "keydown" | "keyup") => window.dispatchEvent(new KeyboardEvent(type, { code, key: code === "Space" ? " " : code }));
                    return (
                      <button
                        key={code}
                        className="pad__btn"
                        aria-label={label}
                        onPointerDown={(e) => {
                          e.preventDefault();
                          send("keydown");
                        }}
                        onPointerUp={() => send("keyup")}
                        onPointerLeave={() => send("keyup")}
                        onPointerCancel={() => send("keyup")}
                      >
                        {glyph}
                      </button>
                    );
                  })}
                </div>
                <button className="btn btn--sm" onClick={() => setGameActive(false)}>Exit ✕</button>
              </div>
            )}
            <div className="hero__copy">
              <p className="status">
                <span className="pulse" /> {copy.status}<span className="hide-xs"> · {profile.location}</span> · {time} {profile.timezoneLabel}
              </p>
              <h1>
                Hi, I'm {profile.first}.
                <span>{copy.headline}</span>
              </h1>
              <p className="hero__intro">{profile.intro}</p>
              <div className="hero__cta">
                <button className="btn" onClick={() => go("work")}>See my work</button>
                <button className="btn btn--ghost" onClick={() => openResumeScreen("sde")}>Résumé · SDE</button>
                <button className="btn btn--ghost" onClick={() => openResumeScreen("ml")}>Résumé · ML</button>
              </div>
              <ul className="stackline" aria-label="Main stack">
                {profile.stack.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
            <p className="lamp-tip" aria-hidden="true">
              Click the lamp · click a book to read · drag the mug, plant or mouse · click the screen to play
            </p>
            <p className="scroll-hint" aria-hidden="true">Scroll to step into the screen</p>
            <div className="hero__fade" aria-hidden="true" />
          </div>
        </section>

        <section className="metrics" aria-label="Results at a glance">
          {metrics.map((m) => (
            <div className="metric" key={m.label}>
              <strong>{m.value}</strong>
              <span>{m.label}</span>
            </div>
          ))}
        </section>

        <section id="work" className="section">
          <div className="section__head">
            <span className="eyebrow">Selected work</span>
            <ScrollHeading text={copy.work.heading} />
            <p className="fade-up">{copy.work.intro}</p>
          </div>
          <div className="cases">
            {caseStudies.map((c, i) => (
              <CaseCard c={c} index={i} key={c.id} />
            ))}
          </div>
        </section>

        <AskAI />

        <section id="projects" className="section section--projects">
          <div className="section__head">
            <span className="eyebrow">Projects</span>
            <ScrollHeading text={copy.projects.heading} />
          </div>
          <div className="projects">
            {projects.map((p, i) => (
              <article className={`project ${i === 0 ? "project--feature" : ""}`} key={p.title}>
                <div className="project__visual">{p.image ? <img src={p.image} alt={`${p.title} screenshot`} loading="lazy" /> : <NovaMock />}</div>
                <div className="project__body">
                  <span className="eyebrow">{p.tag}</span>
                  <h3>{p.title}</h3>
                  <p>{p.description}</p>
                  <div className="chips">
                    {p.stack.map((s) => (
                      <span className="chip" key={s}>{s}</span>
                    ))}
                  </div>
                  <div className="project__links">
                    {p.live && (
                      <a className="btn btn--sm" href={p.live} target="_blank" rel="noopener">Live demo ↗</a>
                    )}
                    <a className="btn btn--ghost btn--sm" href={p.repo} target="_blank" rel="noopener">Source on GitHub ↗</a>
                  </div>
                </div>
              </article>
            ))}
            <article className="project project--more">
              <div className="project__body">
                <span className="eyebrow">More on GitHub</span>
                <h3>{copy.projects.moreTitle}</h3>
                <ul className="repo-list">
                  {moreRepos.map((r) => (
                    <li key={r.name}>
                      <b>{r.name}</b>
                      <span>{r.note}</span>
                    </li>
                  ))}
                </ul>
                <a className="btn btn--sm" href={profile.links.github} target="_blank" rel="noopener">See everything ↗</a>
              </div>
            </article>
          </div>
        </section>

        <Roadmap compact={compact} reduced={reduced} />

        <SkillsExplorer onOpenChange={setSkillOpen} />

        <Achievements />

        <section id="contact" className="section contact">
          <div className="contact__copy">
            <span className="eyebrow">About & contact</span>
            <h2 className="fade-up">
              Let's <em>talk</em>.
            </h2>
            <p className="fade-up">
              {copy.contactIntro}
            </p>
            <ul className="contact__list fade-up">
              <li><span>Email</span><a href={`mailto:${profile.links.email}`}>{profile.links.email}</a></li>
              <li><span>LinkedIn</span><a href={profile.links.linkedin} target="_blank" rel="noopener">{linkedinHandle}</a></li>
              <li><span>GitHub</span><a href={profile.links.github} target="_blank" rel="noopener">{githubHandle}</a></li>
            </ul>
          </div>
          <div className="desk-wrap">
            <ContactDesk onOpenResume={openBook} />
          </div>
        </section>
      </main>

      <footer className="footer">
        <span>© {copy.year} {profile.name}</span>
        <span>Built with React, Three.js and GSAP.</span>
      </footer>

      <nav className="dock" aria-label="Sections">
        {NAV.map((n) => (
          <button key={n.id} className={active === n.id ? "is-active" : ""} aria-current={active === n.id ? "true" : undefined} onClick={() => go(n.id)}>
            {n.label}
          </button>
        ))}
        <span className="dock__time" aria-label={`Local time in ${city} ${time}`}>
          <span className="pulse" /> {time}
        </span>
      </nav>

      {resumeScreen && compact && (
        // phones: the monitor is too small to read, so the résumé opens full screen
        <div className="resume-sheet" role="dialog" aria-modal="true" aria-label="Résumé">
          <div className="resume-sheet__top">
            <span>{resumeFileFor(resumeKind)}</span>
            <button className="btn btn--ghost btn--sm" onClick={() => openResumeScreen(resumeKind === "sde" ? "ml" : "sde")}>
              {resumes[resumeKind === "sde" ? "ml" : "sde"].label}
            </button>
            <button className="btn btn--ghost btn--sm" onClick={closeResumeScreen}>Close ✕</button>
          </div>
          <div className="resume-sheet__page">
            <img src={resumes[resumeKind].image} alt={`${resumes[resumeKind].title} résumé of ${profile.name}`} />
          </div>
          <a className="btn resume-sheet__dl" href={resumes[resumeKind].pdf} download={resumeFileFor(resumeKind)}>
            Download PDF ↓
          </a>
        </div>
      )}

      <ResumeBook open={bookOpen} onClose={closeBook} bookId={bookId} />
    </div>
  );
}
