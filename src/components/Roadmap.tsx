import { useEffect, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { copy, journey } from "../data";

const WIDE = {
  view: "0 0 1600 560",
  d: "M 40 400 C 200 400, 210 150, 380 150 S 560 420, 760 400 S 960 130, 1160 150 S 1360 420, 1560 280",
};
const TALL = {
  view: "0 0 200 900",
  d: "M 100 20 C 185 110, 185 220, 100 300 S 15 470, 100 560 S 185 740, 100 880",
};

type Pt = { x: number; y: number };

export default function Roadmap({ compact, reduced }: { compact: boolean; reduced: boolean }) {
  const shape = compact ? TALL : WIDE;
  const section = useRef<HTMLElement>(null);
  const base = useRef<SVGPathElement>(null);
  const lit = useRef<SVGPathElement>(null);
  const dot = useRef<SVGGElement>(null);
  const [points, setPoints] = useState<Pt[]>([]);
  const [active, setActive] = useState(reduced ? journey.length - 1 : 0);
  const n = journey.length;
  const stops = journey.map((_, i) => 0.03 + (i / (n - 1)) * 0.94);

  // place the milestones along the road
  useLayoutEffect(() => {
    const p = base.current;
    if (!p) return;
    const len = p.getTotalLength();
    setPoints(stops.map((t) => {
      const q = p.getPointAtLength(t * len);
      return { x: q.x, y: q.y };
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact]);

  useEffect(() => {
    const p = base.current;
    const l = lit.current;
    const d = dot.current;
    if (!p || !l || !d || !section.current) return;
    const len = p.getTotalLength();
    l.style.strokeDasharray = `${len}`;
    const render = (prog: number) => {
      l.style.strokeDashoffset = `${len * (1 - prog)}`;
      const q = p.getPointAtLength(Math.max(0.001, prog) * len);
      d.setAttribute("transform", `translate(${q.x} ${q.y})`);
      let idx = 0;
      stops.forEach((s, i) => {
        if (prog >= s - 0.005) idx = i;
      });
      setActive((a) => (a === idx ? a : idx));
    };
    if (reduced) {
      render(1);
      return;
    }
    render(0);
    const ctx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: section.current,
        start: "top top",
        end: () => "+=" + window.innerHeight * (compact ? 3.2 : 4),
        pin: true,
        scrub: 1,
        refreshPriority: -1,
        anticipatePin: 1,
        onUpdate: (self) => render(self.progress),
      });
      gsap.fromTo(".roadmap__svg", { scale: 0.9, opacity: 0.4 }, { scale: 1, opacity: 1, ease: "none", scrollTrigger: { trigger: section.current, start: "top 90%", end: "top top", scrub: true, refreshPriority: -1 } });
    }, section);
    ScrollTrigger.refresh();
    return () => ctx.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact, reduced]);

  const m = journey[active];
  return (
    <section id="experience" className="roadmap" ref={section} aria-label="Career roadmap">
      <div className="roadmap__inner">
        <header className="roadmap__head">
          <span className="eyebrow">The roadmap</span>
          <h2>{copy.roadmapHeading}</h2>
        </header>

        <div className="roadmap__detail" aria-live="polite">
          <div className="roadmap__year" key={"y" + active}>{m.year}</div>
          <div className="roadmap__copy" key={"c" + active}>
            <span className="roadmap__tag">{m.tag}</span>
            <h3>{m.title}</h3>
            <p className="roadmap__place">{m.place}</p>
            <p>{m.text}</p>
          </div>
          <div className="roadmap__count">
            <span>{String(active + 1).padStart(2, "0")}</span>
            <i style={{ transform: `scaleX(${(active + 1) / n})` }} />
            <span>{String(n).padStart(2, "0")}</span>
          </div>
        </div>

        <svg className="roadmap__svg" viewBox={shape.view} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            <linearGradient id="roadGrad" x1="0" x2="1" y1="0" y2="1">
              <stop offset="0" stopColor="#f2a65a" />
              <stop offset="0.6" stopColor="#ffcf8f" />
              <stop offset="1" stopColor="#7aa8ff" />
            </linearGradient>
            <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="6" result="b" />
              <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>
          <path d={shape.d} className="road road--bed" />
          <path ref={base} d={shape.d} className="road road--dash" />
          <path ref={lit} d={shape.d} className="road road--lit" stroke="url(#roadGrad)" filter="url(#glow)" />
          {points.map((pt, i) => (
            <g key={i} className={`stop ${i <= active ? "stop--on" : ""} ${i === active ? "stop--now" : ""}`} transform={`translate(${pt.x} ${pt.y})`}>
              <circle r="22" className="stop__halo" />
              <circle r="9" className="stop__dot" />
              <text y={compact ? 5 : i % 2 ? 50 : -36} x={compact ? (i % 2 ? -34 : 34) : 0} textAnchor={compact ? (i % 2 ? "end" : "start") : "middle"} className="stop__year">
                {journey[i].year}
              </text>
            </g>
          ))}
          <g ref={dot} className="traveller">
            <circle r="16" className="traveller__glow" />
            <circle r="7" className="traveller__core" />
          </g>
        </svg>
        <p className="roadmap__hint" aria-hidden="true">Keep scrolling to travel the road</p>
      </div>
    </section>
  );
}
