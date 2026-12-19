import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import gsap from "gsap";
import { caseStudies, type CaseStudy } from "../data";

/**
 * "Selected work" as a short film per case study: title, problem, what I built,
 * how it flows, result. One GSAP timeline per case drives every scene, so play,
 * pause, scrubbing, chapter jumps and speed always agree.
 *
 * - Plays only while at least half of it is on screen, never against the
 *   visitor's own pause; moves on to the next case by itself.
 * - Keyboard shortcuts work only while focus is inside the player (Space must
 *   keep scrolling the page and jumping in the desk game).
 * - Reduced motion: never autoplays; chapters open on their finished state.
 * - Screen readers get the full text of every case, not the animation.
 */

const CHAPTERS = (() => {
  let at = 0;
  return [
    { id: "title", name: "Title", dur: 3.4 },
    { id: "problem", name: "The problem", dur: 5.6 },
    { id: "approach", name: "What I built", dur: 7.2 },
    { id: "pipeline", name: "How it flows", dur: 6.6 },
    { id: "impact", name: "The result", dur: 6.2 },
  ].map((c) => {
    const ch = { ...c, start: at };
    at += c.dur;
    return ch;
  });
})();
const TOTAL = CHAPTERS.reduce((sum, c) => sum + c.dur, 0);
const CH = Object.fromEntries(CHAPTERS.map((c) => [c.id, c])) as Record<string, (typeof CHAPTERS)[number]>;

const KIND: Record<CaseStudy["diagram"][number]["kind"], { color: string; name: string; tip: string }> = {
  in: { color: "#7aa8ff", name: "Input", tip: "Where the data comes from" },
  aws: { color: "#f2a65a", name: "Process", tip: "Orchestration and processing" },
  ai: { color: "#7fe0c3", name: "AI", tip: "Where the model reasons" },
  db: { color: "#b9a2ff", name: "Data", tip: "Stored or encoded knowledge" },
  out: { color: "#e9edf5", name: "Output", tip: "What the user gets" },
};

const SPEEDS = [1, 1.5, 2];
const clock = (t: number) => {
  const s = Math.max(0, Math.round(t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const two = (n: number) => String(n).padStart(2, "0");

function Scenes({ c, index }: { c: CaseStudy; index: number }) {
  return (
    <>
      <div className="cf-scene cf-title">
        <span className="eyebrow">{two(index + 1)} · {c.tag}</span>
        <h3>
          {c.title.split(" ").map((w, i, all) => (
            <Fragment key={i}>
              <span className="cf-mask"><span className="cf-w">{w}</span></span>
              {i < all.length - 1 && " "}
            </Fragment>
          ))}
        </h3>
        <p>{c.summary}</p>
        <span className="cf-no" aria-hidden="true">{two(index + 1)}</span>
      </div>

      <div className="cf-scene cf-problem">
        <span className="cf-label">The problem</span>
        <blockquote>
          {c.problem.split(" ").map((w, i) => (
            <span className="cf-pw" key={i}>{w} </span>
          ))}
        </blockquote>
      </div>

      <div className="cf-scene cf-approach">
        <span className="cf-label">What I built</span>
        <ol className="cf-steps">
          {c.approach.map((a, i) => (
            <li className="cf-step" key={a}>
              <span className="cf-step__no">{two(i + 1)}</span>
              <span className="cf-step__t">{a}</span>
              <span className="cf-step__tick" aria-hidden="true">✓</span>
            </li>
          ))}
        </ol>
      </div>

      <div className="cf-scene cf-pipe">
        <span className="cf-label">How it flows</span>
        <div className="cf-flow">
          {c.diagram.map((d, i) => (
            <Fragment key={d.label}>
              {i > 0 && (
                <span className="cf-link">
                  <span className="cf-pk" />
                </span>
              )}
              <div className="cf-node" style={{ ["--k" as string]: KIND[d.kind].color }} data-tip={KIND[d.kind].tip}>
                <i>{KIND[d.kind].name}</i>
                <b>{d.label}</b>
              </div>
            </Fragment>
          ))}
        </div>
        <p className="cf-caption">{c.diagram.map((d) => d.label).join(" → ")}</p>
      </div>

      <div className="cf-scene cf-impact">
        <span className="cf-label">The result</span>
        <div className="cf-results">
          {c.result.map((r) => {
            const [from, to] = r.value.split("→").map((v) => v.trim());
            return (
              <div className="cf-res" key={r.label}>
                <strong>
                  {to !== undefined && <span className="cf-from">{from}</span>}
                  <span className="cf-to" data-count={to ?? from}>{to ?? from}</span>
                </strong>
                <span>{r.label}</span>
              </div>
            );
          })}
        </div>
        <div className="chips">
          {c.stack.map((s) => (
            <span className="chip" key={s}>{s}</span>
          ))}
        </div>
        <button type="button" className="cf-replay" data-replay tabIndex={-1}>↺ Watch again</button>
      </div>
    </>
  );
}

/** Every scene and chapter of one case, as a single paused timeline. */
function buildTimeline(scope: HTMLElement, onUpdate: () => void, onComplete: () => void) {
  const q = (sel: string) => gsap.utils.toArray<HTMLElement>(sel, scope);
  const one = (sel: string) => scope.querySelector<HTMLElement>(sel)!;
  const tl = gsap.timeline({ paused: true, defaults: { ease: "power3.out" }, onUpdate, onComplete });

  // each chapter swings in from depth and swings away into it
  const sceneIn = (el: HTMLElement, at: number) =>
    tl.fromTo(el, { autoAlpha: 0, rotationY: -16, z: -240 }, { autoAlpha: 1, rotationY: 0, z: 0, duration: 0.75, ease: "power3.out" }, at);
  const sceneOut = (el: HTMLElement, ch: (typeof CHAPTERS)[number]) =>
    tl.to(el, { autoAlpha: 0, rotationY: 14, z: -200, duration: 0.5, ease: "power2.in" }, ch.start + ch.dur - 0.5);
  const label = (el: HTMLElement, at: number) =>
    tl.fromTo(el, { autoAlpha: 0, x: -14 }, { autoAlpha: 1, x: 0, duration: 0.5 }, at).fromTo(el, { "--ln": 0 }, { "--ln": 1, duration: 0.6, ease: "power2.out" }, at);

  // 1 · title card
  let ch = CH.title;
  let s = one(".cf-title");
  sceneIn(s, ch.start);
  tl.fromTo(s.querySelector(".eyebrow"), { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.5 }, ch.start + 0.1)
    .fromTo(q(".cf-title .cf-w"), { yPercent: 110, rotationX: -80 }, { yPercent: 0, rotationX: 0, duration: 0.9, stagger: 0.06 }, ch.start + 0.25)
    .fromTo(s.querySelector("p"), { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.6 }, ch.start + 1.0)
    .fromTo(s.querySelector(".cf-no"), { autoAlpha: 0, x: 40, z: -220, rotationY: -30 }, { autoAlpha: 1, x: 0, z: -90, rotationY: -12, duration: 1.4, ease: "power2.out" }, ch.start + 0.4);
  sceneOut(s, ch);

  // 2 · the problem, lit word by word as if read aloud
  ch = CH.problem;
  s = one(".cf-problem");
  sceneIn(s, ch.start);
  label(s.querySelector(".cf-label")!, ch.start + 0.1);
  const pw = q(".cf-pw");
  tl.fromTo(pw, { opacity: 0.14 }, { opacity: 1, duration: 0.25, ease: "none", stagger: (ch.dur - 1.9) / pw.length }, ch.start + 0.6);
  sceneOut(s, ch);

  // 3 · what I built: steps arrive one by one and are checked off
  ch = CH.approach;
  s = one(".cf-approach");
  sceneIn(s, ch.start);
  label(s.querySelector(".cf-label")!, ch.start + 0.1);
  const steps = q(".cf-step");
  const gap = (ch.dur - 1.6) / steps.length;
  const idle = { borderColor: "rgba(160,180,230,0.12)", backgroundColor: "rgba(255,255,255,0.02)" };
  steps.forEach((step, k) => {
    const at = ch.start + 0.45 + k * gap;
    tl.fromTo(step, { autoAlpha: 0, rotationX: -85, y: 16 }, { autoAlpha: 1, rotationX: 0, y: 0, duration: 0.75 }, at)
      .fromTo(step, idle, { borderColor: "rgba(242,166,90,0.55)", backgroundColor: "rgba(242,166,90,0.06)", duration: 0.3 }, at + 0.1)
      .fromTo(step.querySelector(".cf-step__tick"), { scale: 0, rotate: -40 }, { scale: 1, rotate: 0, duration: 0.45, ease: "back.out(2.2)" }, at + 0.55);
    if (k < steps.length - 1) tl.to(step, { ...idle, duration: 0.4 }, at + gap);
  });
  sceneOut(s, ch);

  // 4 · how it flows: nodes appear, then a packet travels through every link
  ch = CH.pipeline;
  s = one(".cf-pipe");
  sceneIn(s, ch.start);
  label(s.querySelector(".cf-label")!, ch.start + 0.1);
  const nodes = q(".cf-node");
  const pks = q(".cf-pk");
  tl.fromTo(nodes, { autoAlpha: 0, rotationY: -90, z: -80 }, { autoAlpha: 1, rotationY: 0, z: 0, duration: 0.65, stagger: 0.12 }, ch.start + 0.35)
    .fromTo(q(".cf-link"), { scale: 0 }, { scale: 1, duration: 0.4, stagger: 0.12, ease: "power2.out" }, ch.start + 0.5)
    .fromTo(s.querySelector(".cf-caption"), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.6 }, ch.start + 1.1);
  const hop = (ch.dur - 2.4) / nodes.length;
  nodes.forEach((node, k) => {
    const color = getComputedStyle(node).getPropertyValue("--k").trim() || "#f2a65a";
    const at = ch.start + 1.4 + k * hop;
    if (k > 0) {
      tl.fromTo(pks[k - 1], { "--t": 0, opacity: 1 }, { "--t": 1, duration: hop * 0.9, ease: "power1.inOut" }, at - hop).to(pks[k - 1], { opacity: 0, duration: 0.15 }, at - 0.1);
    }
    tl.fromTo(node, { borderColor: "rgba(160,180,230,0.16)", color: "#8f9ab2", boxShadow: "0 0 0 0 rgba(0,0,0,0)", z: 0 }, { borderColor: color, color: "#e9edf5", boxShadow: `0 18px 34px -10px ${color}`, z: 34, duration: 0.4 }, at);
  });
  sceneOut(s, ch);

  // 5 · the result: numbers count up, the stack lands, then it holds
  ch = CH.impact;
  s = one(".cf-impact");
  sceneIn(s, ch.start);
  label(s.querySelector(".cf-label")!, ch.start + 0.1);
  const res = q(".cf-res");
  tl.fromTo(res, { autoAlpha: 0, rotationX: -90 }, { autoAlpha: 1, rotationX: 0, duration: 0.8, stagger: 0.18, ease: "back.out(1.3)" }, ch.start + 0.35);
  res.forEach((box, k) => {
    const to = box.querySelector<HTMLElement>(".cf-to")!;
    const from = box.querySelector<HTMLElement>(".cf-from");
    const m = /^([\d.]+)(.*)$/.exec(to.dataset.count ?? "");
    let at = ch.start + 0.5 + k * 0.18;
    if (from) {
      tl.fromTo(from, { "--strike": 0 }, { "--strike": 1, duration: 0.4, ease: "power2.inOut" }, at + 0.5).fromTo(to, { autoAlpha: 0, x: -12 }, { autoAlpha: 1, x: 0, duration: 0.5 }, at + 0.8);
      at += 0.8;
    }
    if (m) {
      const target = parseFloat(m[1]);
      const decimals = (m[1].split(".")[1] ?? "").length;
      const n = { v: 0 };
      tl.fromTo(n, { v: 0 }, {
        v: target,
        duration: 1.4,
        ease: "power2.out",
        onUpdate: () => {
          to.textContent = n.v.toFixed(decimals) + m[2];
        },
      }, at);
    }
  });
  tl.fromTo(q(".cf-impact .chip"), { autoAlpha: 0, y: 10, z: -60, rotationX: -40 }, { autoAlpha: 1, y: 0, z: 0, rotationX: 0, duration: 0.4, stagger: 0.06, ease: "back.out(1.8)" }, ch.start + 2.1)
    .fromTo(s.querySelector(".cf-replay"), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5 }, ch.start + 3.2)
    .set({}, {}, TOTAL); // hold the result until the case ends
  return tl;
}

export default function CaseFilm({ reduced }: { reduced: boolean }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlayingState] = useState(false);
  const [speed, setSpeed] = useState(1);
  const player = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const rig = useRef<HTMLDivElement>(null);
  const tlRef = useRef<gsap.core.Timeline | null>(null);
  const live = useRef({ playing: false, userPaused: false, inView: false, autoplayNext: false, speed: 1 });
  const nextCall = useRef<gsap.core.Tween | null>(null);
  const dragging = useRef<{ wasPlaying: boolean } | null>(null);
  const indexRef = useRef(0);
  indexRef.current = index;

  // Fast-changing UI (time, fills, playlist bars) is written straight to the DOM, not through state.
  const sync = useCallback(() => {
    const root = player.current;
    const tl = tlRef.current;
    if (!root || !tl) return;
    const time = tl.time();
    root.querySelectorAll<HTMLElement>(".cf-seg i").forEach((fill, i) => {
      const c = CHAPTERS[i];
      fill.style.transform = `scaleX(${Math.min(1, Math.max(0, (time - c.start) / c.dur))})`;
    });
    let current = 0;
    CHAPTERS.forEach((c, i) => {
      if (time >= c.start - 0.001) current = i;
    });
    root.querySelectorAll(".cf-chap").forEach((b, i) => b.classList.toggle("is-on", i === current));
    const hud = root.querySelector(".cf-hud__ch span:last-child");
    if (hud) hud.textContent = `Chapter ${current + 1} · ${CHAPTERS[current].name}`;
    const tc = root.querySelector(".cf-tc");
    if (tc) tc.textContent = `${clock(time)} / ${clock(TOTAL)}`;
    const track = root.querySelector(".cf-track");
    track?.setAttribute("aria-valuenow", String(Math.round((time / TOTAL) * 100)));
    track?.setAttribute("aria-valuetext", `${clock(time)} of ${clock(TOTAL)}, ${CHAPTERS[current].name}`);
    root.querySelectorAll<HTMLElement>(".cf-ep__bar i").forEach((bar, i) => {
      const p = i < indexRef.current ? 1 : i === indexRef.current ? time / TOTAL : 0;
      bar.style.transform = `scaleX(${p})`;
    });
  }, []);

  const setPlaying = useCallback((on: boolean) => {
    live.current.playing = on;
    setPlayingState(on);
    const tl = tlRef.current;
    if (!tl) return;
    if (on) {
      if (tl.progress() >= 1) tl.time(0);
      tl.timeScale(live.current.speed).play();
    } else {
      tl.pause();
    }
  }, []);

  const cancelNext = () => {
    nextCall.current?.kill();
    nextCall.current = null;
  };

  // build (and rebuild) the timeline whenever the case changes
  useLayoutEffect(() => {
    const scope = stage.current;
    if (!scope) return;
    let tl: gsap.core.Timeline | null = null;
    const ctx = gsap.context(() => {
      tl = buildTimeline(scope, sync, () => {
        setPlaying(false);
        if (reduced || indexRef.current >= caseStudies.length - 1) return;
        nextCall.current = gsap.delayedCall(1.4, () => {
          live.current.autoplayNext = true;
          setIndex((i) => i + 1);
        });
      });
    }, scope);
    tlRef.current = tl;
    const t = tl! as gsap.core.Timeline;
    if (reduced) {
      t.time(CHAPTERS[0].dur - 0.5);
      setPlaying(false);
    } else {
      t.time(0);
      const go = live.current.autoplayNext && live.current.inView && !live.current.userPaused;
      live.current.autoplayNext = false;
      setPlaying(go);
    }
    sync();
    return () => {
      cancelNext();
      ctx.revert();
      tlRef.current = null;
    };
  }, [index, reduced, setPlaying, sync]);

  // the stage tilts in 3D toward the pointer, with a soft light following it (mouse only)
  useEffect(() => {
    const el = stage.current;
    const r = rig.current;
    if (!el || !r || reduced || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const rx = gsap.quickTo(r, "rotationX", { duration: 0.8, ease: "power3.out" });
    const ry = gsap.quickTo(r, "rotationY", { duration: 0.8, ease: "power3.out" });
    const move = (e: globalThis.PointerEvent) => {
      const b = el.getBoundingClientRect();
      const px = (e.clientX - b.left) / b.width - 0.5;
      const py = (e.clientY - b.top) / b.height - 0.5;
      ry(px * 9);
      rx(-py * 7);
      el.style.setProperty("--gx", `${(px + 0.5) * 100}%`);
      el.style.setProperty("--gy", `${(py + 0.5) * 100}%`);
    };
    const leave = () => {
      rx(0);
      ry(0);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      gsap.set(r, { clearProps: "transform" });
    };
  }, [reduced]);

  // Development only: frame-exact control, used to render the preview video.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as Window & { __film?: unknown };
    w.__film = {
      total: TOTAL,
      cases: caseStudies.length,
      frame: (i: number, t: number, tilt: [number, number] = [0, 0]) =>
        new Promise<void>((done) => {
          live.current.userPaused = true;
          cancelNext();
          const apply = () => {
            tlRef.current?.pause();
            tlRef.current?.time(Math.min(TOTAL, t));
            if (rig.current) gsap.set(rig.current, { rotationX: tilt[1], rotationY: tilt[0] });
            player.current?.classList.add("is-playing");
            player.current?.classList.remove("is-paused");
            sync();
            done();
          };
          if (indexRef.current !== i) {
            setIndex(i);
            setTimeout(apply, 60);
          } else apply();
        }),
    };
    return () => {
      delete w.__film;
    };
  }, [sync]);

  // play while at least half of it is on screen
  useEffect(() => {
    const el = player.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        const visible = entry.isIntersecting && entry.intersectionRatio >= 0.5;
        live.current.inView = visible;
        if (reduced) return;
        const tl = tlRef.current;
        if (visible && !live.current.userPaused && !live.current.playing && tl && tl.progress() < 1) setPlaying(true);
        else if (!visible && live.current.playing) setPlaying(false);
      },
      { threshold: [0, 0.25, 0.5, 0.75] },
    );
    io.observe(el);
    const onHidden = () => {
      if (document.hidden && live.current.playing) setPlaying(false);
    };
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, [reduced, setPlaying]);

  const toggle = () => {
    cancelNext();
    live.current.userPaused = live.current.playing;
    setPlaying(!live.current.playing);
  };

  const seekChapter = (ci: number) => {
    const tl = tlRef.current;
    if (!tl) return;
    const c = CHAPTERS[Math.max(0, Math.min(CHAPTERS.length - 1, ci))];
    tl.time(reduced ? c.start + c.dur - 0.5 : c.start + 0.001);
    sync();
  };
  const currentChapter = () => {
    const time = tlRef.current?.time() ?? 0;
    let ci = 0;
    CHAPTERS.forEach((c, i) => {
      if (time >= c.start - 0.01) ci = i;
    });
    return ci;
  };

  const choose = (i: number) => {
    cancelNext();
    live.current.userPaused = false;
    live.current.autoplayNext = !reduced;
    // on phones the playlist sits below the player: bring the player into view,
    // and it starts as soon as it is on screen
    const box = player.current?.getBoundingClientRect();
    const shown = box ? (Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0)) / box.height : 1;
    if (box && shown < 0.5) {
      player.current?.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
    } else {
      live.current.inView = true; // already in front of the visitor
    }
    if (i === index) {
      tlRef.current?.time(0);
      if (!reduced) setPlaying(true);
    } else {
      setIndex(i);
    }
  };

  // timeline scrubbing
  const ratio = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  };
  const onTrackDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest(".cf-chap")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragging.current = { wasPlaying: live.current.playing };
    tlRef.current?.pause();
    tlRef.current?.time(ratio(e) * TOTAL);
    sync();
  };
  const onTrackMove = (e: PointerEvent<HTMLDivElement>) => {
    const p = ratio(e);
    const tip = e.currentTarget.querySelector<HTMLElement>(".cf-tip");
    if (tip) {
      tip.style.left = `${p * 100}%`;
      tip.textContent = clock(p * TOTAL);
    }
    if (dragging.current) {
      tlRef.current?.time(p * TOTAL);
      sync();
    }
  };
  const onTrackUp = () => {
    if (!dragging.current) return;
    const resume = dragging.current.wasPlaying;
    dragging.current = null;
    if (resume) setPlaying(true);
  };

  // shortcuts, only while focus is inside the player
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const tl = tlRef.current;
    if (!tl) return;
    const onTrack = (e.target as HTMLElement).classList.contains("cf-track");
    if (e.key === " " && !(e.target as HTMLElement).closest("button")) {
      e.preventDefault();
      toggle();
    } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      if (onTrack) tl.time(Math.min(TOTAL, Math.max(0, tl.time() + (e.key === "ArrowRight" ? 2 : -2))));
      else if (e.key === "ArrowRight") seekChapter(currentChapter() + 1);
      else seekChapter(tl.time() - CHAPTERS[currentChapter()].start > 1 ? currentChapter() : currentChapter() - 1);
      sync();
    } else if (e.key === "n" || e.key === "N") {
      choose((index + 1) % caseStudies.length);
    }
  };

  const c = caseStudies[index];

  return (
    <div className="cf">
      <div
        ref={player}
        className={`cf-player ${playing ? "is-playing" : "is-paused"}`}
        role="region"
        aria-roledescription="case film"
        aria-label={`Case study film: ${c.short}`}
        onKeyDown={onKeyDown}
      >
        <div
          ref={stage}
          className="cf-stage"
          aria-hidden="true"
          onClick={(e) => {
            const target = e.target as HTMLElement;
            if (target.closest("[data-replay]")) {
              live.current.userPaused = false;
              tlRef.current?.time(0);
              setPlaying(true);
              return;
            }
            if (target.closest(".cf-node")) return; // a node shows its role on hover/tap
            toggle();
          }}
        >
          <div className="cf-hud">
            <span className="cf-hud__ch"><span className="cf-hud__dot" /><span>Chapter 1 · Title</span></span>
            <span>Case {two(index + 1)} / {two(caseStudies.length)}</span>
          </div>
          <div className="cf-rig" ref={rig}>
            <div className="cf-scenes" key={c.id}>
              <Scenes c={c} index={index} />
            </div>
          </div>
          <span className="cf-glare" />
          <span className="cf-cue">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z" /></svg>
          </span>
        </div>

        {/* paging and seeking are not clicks worth a visitor email */}
        <div className="cf-ctrl" data-track="off">
          <button type="button" className="cf-btn" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <path d={playing ? "M7 5h4v14H7zM13 5h4v14h-4z" : "M8 5.5v13l11-6.5z"} />
            </svg>
          </button>
          <span className="cf-tc">0:00 / {clock(TOTAL)}</span>
          <div
            className="cf-track"
            role="slider"
            tabIndex={0}
            aria-label="Seek"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={0}
            onPointerDown={onTrackDown}
            onPointerMove={onTrackMove}
            onPointerUp={onTrackUp}
            onPointerCancel={onTrackUp}
          >
            <div className="cf-segs">
              {CHAPTERS.map((ch) => (
                <div className="cf-seg" style={{ flex: ch.dur }} key={ch.id}><i /></div>
              ))}
            </div>
            {CHAPTERS.map((ch, i) => (
              <button type="button" key={ch.id} className="cf-chap" style={{ left: `${(ch.start / TOTAL) * 100}%` }} onClick={() => seekChapter(i)}>
                {ch.name}
              </button>
            ))}
            <span className="cf-tip" aria-hidden="true">0:00</span>
          </div>
          <button
            type="button"
            className="cf-speed"
            aria-label={`Playback speed ${speed}×`}
            onClick={() => {
              const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
              live.current.speed = next;
              setSpeed(next);
              if (live.current.playing) tlRef.current?.timeScale(next);
            }}
          >
            {speed}×
          </button>
        </div>
      </div>

      <aside className="cf-side">
        <ol className="cf-playlist">
          {caseStudies.map((cs, i) => (
            <li key={cs.id}>
              <button type="button" className="cf-ep" aria-current={i === index ? "true" : undefined} aria-label={`Watch case study: ${cs.short}`} onClick={() => choose(i)}>
                <span className="cf-ep__top"><span>Case {two(i + 1)}</span><span>{clock(TOTAL)}</span></span>
                <b>{cs.short}</b>
                <small>{cs.tag}</small>
                <span className="cf-ep__bar"><i /></span>
              </button>
            </li>
          ))}
        </ol>
        <p className="cf-hint">
          <kbd>Space</kbd> play / pause · <kbd>←</kbd> <kbd>→</kbd> chapters · <kbd>N</kbd> next case
          <br />
          Hover a pipeline step to see its role.
        </p>
      </aside>

      {/* the same content as plain text, for screen readers */}
      <div className="sr-only">
        {caseStudies.map((cs) => (
          <article key={cs.id}>
            <h3>{cs.title}</h3>
            <p>{cs.summary}</p>
            <h4>The problem</h4>
            <p>{cs.problem}</p>
            <h4>What I built</h4>
            <ul>{cs.approach.map((a) => <li key={a}>{a}</li>)}</ul>
            <h4>How it flows</h4>
            <p>{cs.diagram.map((d) => d.label).join(" to ")}</p>
            <h4>The result</h4>
            <ul>{cs.result.map((r) => <li key={r.label}>{r.value} {r.label}</li>)}</ul>
            <p>Built with {cs.stack.join(", ")}.</p>
          </article>
        ))}
      </div>
    </div>
  );
}
