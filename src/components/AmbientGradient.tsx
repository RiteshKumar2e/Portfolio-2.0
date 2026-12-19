import { useEffect, useRef } from "react";

/**
 * A slow, low-contrast gradient behind a section (Granim.js). Only the page's
 * own colours: the navy surfaces, with a faint warm and a faint cool tint, so it
 * reads as light shifting across the room, not as an effect.
 *
 * - Loaded lazily: Granim is fetched only when the section is near the screen.
 * - Paused whenever the section is off screen; destroyed on unmount.
 * - Painted on a 64px canvas the GPU stretches to the section: a two-colour
 *   gradient loses nothing at that size, and Granim's per-frame repaint stays
 *   tiny (full-size it cost ~70% of the frame budget on software rendering).
 * - Repainted ~7 times a second instead of every frame: over a 9 s colour
 *   transition that is indistinguishable, and it spares the compositor.
 * - With reduced motion, the static CSS gradient underneath is all there is.
 */
const STATES = {
  "default-state": {
    gradients: [
      ["#0c1222", "#04060d"],
      ["#17130f", "#070a14"], // a hint of the lamp's warm light
      ["#0a1330", "#04060d"], // a hint of the screen's cool light
    ],
    transitionSpeed: 9000,
    loop: true,
  },
};

const SIZE = 64; // CSS px of the canvas before it is scaled to the section
// Paint at most this often. Over a 9 s cross-fade between two dark colours each
// step is far below one colour unit, so the eye sees continuous motion.
const FRAME_MS = 150;

type GranimLike = {
  play(): void;
  pause(): void;
  destroy(): void;
  animation?: number;
  progress?: number;
  previousTimeStamp?: number | null;
  animateColors?: (ts: number) => void;
};

/**
 * Let Granim paint at most once per FRAME_MS (it reschedules itself through
 * this.animateColors). Granim treats any gap over 100 ms as "the tab was idle"
 * and drops that time, which would freeze it at this rate or on a slow device:
 * credit the elapsed time ourselves, and only treat gaps over 1.5 s as idle.
 */
function throttle(g: GranimLike) {
  const paint = g.animateColors;
  if (!paint) return;
  let last = 0;
  g.animateColors = function (this: GranimLike, ts: number) {
    if (ts - last < FRAME_MS) {
      this.animation = requestAnimationFrame((t) => this.animateColors?.(t));
      return;
    }
    last = ts;
    const prev = this.previousTimeStamp;
    if (prev != null) {
      const gap = ts - prev;
      if (gap > 100 && gap < 1500) {
        this.progress = (this.progress ?? 0) + (gap - 99);
        this.previousTimeStamp = ts - 99;
      }
    }
    paint.call(this, ts);
  };
}

export default function AmbientGradient({ reduced }: { reduced: boolean }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  // stretch the small canvas over the whole area
  useEffect(() => {
    const box = wrap.current;
    const el = canvas.current;
    if (!box || !el) return;
    const fit = () => {
      el.style.transform = `scale(${box.clientWidth / SIZE}, ${box.clientHeight / SIZE})`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = canvas.current;
    if (!el || reduced) return;
    let granim: GranimLike | null = null;
    let visible = false;
    let cancelled = false;

    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible && !granim && !cancelled) {
          import("granim").then(({ default: Granim }) => {
            if (cancelled || granim) return;
            granim = new Granim({ element: el, direction: "diagonal", isPausedWhenNotInView: false, opacity: [1, 1], states: STATES });
            throttle(granim);
            el.classList.add("is-live");
            if (!visible) granim.pause();
          });
        } else if (granim) {
          if (visible) granim.play();
          else granim.pause();
        }
      },
      { rootMargin: "200px 0px" },
    );
    io.observe(wrap.current ?? el);

    return () => {
      cancelled = true;
      io.disconnect();
      granim?.destroy();
      granim = null;
      el.classList.remove("is-live");
    };
  }, [reduced]);

  return (
    <div className="ambient" ref={wrap} aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}
