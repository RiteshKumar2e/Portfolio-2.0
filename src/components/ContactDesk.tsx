import { useRef, useState, type ReactNode } from "react";
import { copy, profile } from "../data";
import { sig } from "../signature";

type Item = { id: string; x: number; y: number; r: number; z: number };

function Draggable({
  item,
  onMove,
  onFront,
  label,
  className,
  children,
  onActivate,
}: {
  item: Item;
  onMove: (id: string, x: number, y: number) => void;
  onFront: (id: string) => void;
  label: string;
  className: string;
  children: ReactNode;
  onActivate?: () => void;
}) {
  const start = useRef<{ px: number; py: number; x: number; y: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  return (
    <div
      className={`desk-item ${className}`}
      role="button"
      tabIndex={0}
      aria-label={label}
      style={{ left: `${item.x}%`, top: `${item.y}%`, transform: `rotate(${item.r}deg)`, zIndex: item.z }}
      onPointerDown={(e) => {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        start.current = { px: e.clientX, py: e.clientY, x: item.x, y: item.y, moved: false };
        onFront(item.id);
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (!s) return;
        const parent = (e.currentTarget as HTMLElement).parentElement!.getBoundingClientRect();
        const dx = ((e.clientX - s.px) / parent.width) * 100;
        const dy = ((e.clientY - s.py) / parent.height) * 100;
        if (Math.abs(dx) + Math.abs(dy) > 0.6) s.moved = true;
        onMove(item.id, Math.min(88, Math.max(-4, s.x + dx)), Math.min(82, Math.max(-4, s.y + dy)));
      }}
      onPointerUp={() => {
        dragged.current = !!start.current?.moved;
        start.current = null;
      }}
      onClick={() => {
        if (dragged.current) {
          dragged.current = false;
          return;
        }
        onActivate?.();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onActivate?.();
        }
      }}
    >
      {children}
    </div>
  );
}

export default function ContactDesk({ onOpenResume }: { onOpenResume: () => void }) {
  // phones get a taller desk, so the items are laid out for it
  const [items, setItems] = useState<Item[]>(() =>
    window.matchMedia("(max-width: 820px)").matches
      ? [
          { id: "resume", x: 6, y: 5, r: -5, z: 3 },
          { id: "photo", x: 56, y: 4, r: 6, z: 2 },
          { id: "card", x: 34, y: 42, r: -3, z: 5 },
          { id: "linkedin", x: 6, y: 72, r: 8, z: 6 },
          { id: "github", x: 8, y: 47, r: -9, z: 4 },
          { id: "note", x: 52, y: 68, r: 4, z: 7 },
        ]
      : [
          { id: "resume", x: 6, y: 10, r: -5, z: 3 },
          { id: "photo", x: 34, y: 2, r: 6, z: 2 },
          { id: "card", x: 50, y: 40, r: -3, z: 5 },
          { id: "linkedin", x: 38, y: 64, r: 8, z: 6 },
          { id: "github", x: 74, y: 8, r: -9, z: 4 },
          { id: "note", x: 70, y: 66, r: 4, z: 7 },
        ]
  );
  const [copied, setCopied] = useState(false);
  const top = useRef(10);
  const get = (id: string) => items.find((i) => i.id === id)!;
  const move = (id: string, x: number, y: number) => setItems((s) => s.map((i) => (i.id === id ? { ...i, x, y } : i)));
  const front = (id: string) => {
    top.current += 1;
    const z = top.current;
    setItems((s) => s.map((i) => (i.id === id ? { ...i, z } : i)));
  };
  const open = (url: string) => window.open(url, "_blank", "noopener");
  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(profile.links.email);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.location.href = `mailto:${profile.links.email}`;
    }
  };

  return (
    <div className="desk-surface" aria-label="Contact desk: drag the items, click one to open it">
      <Draggable item={get("resume")} onMove={move} onFront={front} label="Open résumé book" className="dbook" onActivate={onOpenResume}>
        <div className="dbook__body">
          <span className="dbook__pages" aria-hidden="true" />
          <span className="dbook__spine" aria-hidden="true">
            <i>RÉSUMÉ · {copy.year}</i>
          </span>
          <span className="dbook__cover">
            <span className="dbook__label">Résumé · {copy.year}</span>
            <img src={sig.gold} alt="" draggable={false} />
            <span className="dbook__role">{profile.role}</span>
            <span className="dbook__cta">Open the book ↗</span>
          </span>
          <span className="dbook__ribbon" aria-hidden="true" />
        </div>
      </Draggable>

      <Draggable item={get("photo")} onMove={move} onFront={front} label={`Photo of ${profile.first}`} className="polaroid">
        <div className="polaroid__img">
          <img src="/images/profile.png" alt={profile.name} draggable={false} />
        </div>
        <span>{copy.photoCaption}</span>
      </Draggable>

      <Draggable item={get("card")} onMove={move} onFront={front} label="Copy email address" className="biz" onActivate={copyEmail}>
        <img src={sig.white} alt="" className="biz__sig" draggable={false} />
        <span className="biz__role">{profile.role}</span>
        <span className="biz__mail">{copied ? "Email copied ✓" : profile.links.email}</span>
      </Draggable>

      <Draggable item={get("linkedin")} onMove={move} onFront={front} label="Open LinkedIn profile" className="stamp" onActivate={() => open(profile.links.linkedin)}>
        <span className="stamp__in">in</span>
        <span className="stamp__txt">LinkedIn</span>
      </Draggable>

      <Draggable item={get("github")} onMove={move} onFront={front} label="Open GitHub profile" className="sticker" onActivate={() => open(profile.links.github)}>
        <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true">
          <path
            fill="currentColor"
            d="M12 .5a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.4-4-1.4-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 0-.8.4-1.3.7-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.2.5-2.3 1.3-3.1-.2-.4-.6-1.6 0-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0C17.3 4.7 18.3 5 18.3 5c.6 1.6.2 2.8.1 3.2.8.8 1.3 1.9 1.3 3.1 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .5Z"
          />
        </svg>
        <span>GitHub</span>
      </Draggable>

      <Draggable item={get("note")} onMove={move} onFront={front} label="Note: roles I'm open to" className="note">
        <p>{copy.deskNote}</p>
        <p className="note__small">{copy.deskNoteSmall}</p>
      </Draggable>
    </div>
  );
}
