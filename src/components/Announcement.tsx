import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { announcement } from "../data";

const KEY = "portfolio-announcement-seen";

/** A small card with the latest update. It turns in from depth once the page has
 *  loaded, shows once per browser, and stays out of the way of everything else. */
export default function Announcement({ reduced, onOpen }: { reduced: boolean; onOpen: (id: string) => void }) {
  const card = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState(() => {
    try {
      return localStorage.getItem(KEY) !== announcement.id;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const el = card.current;
    if (!show || !el) return;
    const reveal = () => {
      if (reduced) {
        gsap.set(el, { autoAlpha: 1 });
        return;
      }
      gsap.fromTo(
        el,
        { autoAlpha: 0, rotationX: -70, rotationY: 18, z: -260, y: 40 },
        { autoAlpha: 1, rotationX: 0, rotationY: 0, z: 0, y: 0, duration: 1.1, ease: "back.out(1.4)", delay: 1.4 },
      );
    };
    if ((window as Window & { __veilDone?: boolean }).__veilDone) reveal();
    else window.addEventListener("veil:done", reveal, { once: true });
    return () => {
      window.removeEventListener("veil:done", reveal);
      gsap.killTweensOf(el);
    };
  }, [show, reduced]);

  if (!show) return null;

  const close = (then?: () => void) => {
    try {
      localStorage.setItem(KEY, announcement.id);
    } catch {
      /* private mode: it just shows again next time */
    }
    const done = () => {
      setShow(false);
      then?.();
    };
    if (reduced || !card.current) return done();
    gsap.to(card.current, { autoAlpha: 0, rotationX: 60, z: -200, y: 30, duration: 0.45, ease: "power2.in", onComplete: done });
  };

  return (
    <div className="news" aria-live="polite">
      <div className="news__card" ref={card} role="dialog" aria-label={announcement.title}>
        <span className="news__glow" aria-hidden="true" />
        <div className="news__top">
          <span className="news__badge"><span className="pulse" /> {announcement.label}</span>
          <button className="news__x" onClick={() => close()} aria-label="Dismiss update">✕</button>
        </div>
        <h3>{announcement.title}</h3>
        <p>{announcement.text}</p>
        <button className="btn btn--sm" onClick={() => close(() => onOpen(announcement.target))}>
          {announcement.cta} →
        </button>
      </div>
    </div>
  );
}
