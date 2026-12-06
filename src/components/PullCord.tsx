import { useRef, useState } from "react";

/** A lamp pull-cord. Drag it down (or press it) to pull. */
export default function PullCord({ on, onPull }: { on: boolean; onPull: () => void }) {
  const [drag, setDrag] = useState(0);
  const [springing, setSpringing] = useState(false);
  const start = useRef<number | null>(null);
  const moved = useRef(false);
  const lastPull = useRef(0);
  const MAX = 110;
  const THRESHOLD = 55;

  const pull = () => {
    if (Date.now() - lastPull.current < 450) return;
    lastPull.current = Date.now();
    onPull();
  };

  const release = () => {
    if (start.current === null) return;
    const pulled = drag > THRESHOLD || !moved.current;
    start.current = null;
    setSpringing(true);
    setDrag(0);
    if (pulled) pull();
    setTimeout(() => setSpringing(false), 700);
  };

  // a plain click (mouse, trackpad, assistive tech) also pulls, with a little tug animation
  const click = () => {
    if (Date.now() - lastPull.current < 450) return;
    setSpringing(true);
    setDrag(50);
    setTimeout(() => {
      setDrag(0);
      pull();
    }, 120);
    setTimeout(() => setSpringing(false), 800);
  };

  return (
    <div className={`cord ${springing ? "cord--spring" : ""}`} style={{ ["--pull" as string]: `${drag}px` }}>
      <span className="cord__line" aria-hidden="true" />
      <button
        className={`cord__knob ${on ? "" : "cord__knob--off"}`}
        aria-label={on ? "Pull the cord: lights off and open the menu" : "Pull the cord: lights on and close the menu"}
        aria-pressed={!on}
        onPointerDown={(e) => {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          start.current = e.clientY;
          moved.current = false;
          setSpringing(false);
        }}
        onPointerMove={(e) => {
          if (start.current === null) return;
          const d = Math.max(0, Math.min(MAX, e.clientY - start.current));
          if (d > 4) moved.current = true;
          setDrag(d * (1 - d / (MAX * 2.4)));
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onClick={click}
      >
        <span className="cord__bead" />
      </button>
      <span className="cord__hint" aria-hidden="true">{on ? "pull" : "pull again"}</span>
    </div>
  );
}
