import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FaArrowLeft, FaArrowRight, FaChevronDown, FaExternalLinkAlt, FaGithub, FaTimes } from "react-icons/fa";
import { coursework, interests, projectDetails, skillGroups, type Skill } from "../skillsData";

/* Skills: logo tiles grouped by area. Click one to see how well I know it and
   where I used it, then open a project for the step-by-step story. */

type Picked = Skill & { group: string };
const PREVIEW = 10; // long groups show this many tiles, then "+N more"

export default function SkillsExplorer({ onOpenChange }: { onOpenChange?: (open: boolean) => void }) {
  const [picked, setPicked] = useState<Picked | null>(null);

  useEffect(() => {
    onOpenChange?.(!!picked);
  }, [picked, onOpenChange]);

  return (
    <section id="skills" className="section skx" aria-label="Skills">
      <div className="section__head">
        <span className="eyebrow">Tech stack</span>
        <h2 className="fade-up">Skills &amp; tools.</h2>
        <p className="fade-up">Click any skill to see how well I know it and exactly where I've used it.</p>
      </div>

      <div className="skx__grid">
        {skillGroups.map((g) => (
          <Group key={g.title} title={g.title} Icon={g.icon} skills={g.skills} onPick={(s) => setPicked({ ...s, group: g.title })} />
        ))}
      </div>

      <div className="skx__strips">
        <Strip label="Core coursework" skills={coursework} onPick={(s) => setPicked({ ...s, group: "Core coursework" })} />
        <Strip label="Key interests" skills={interests} onPick={(s) => setPicked({ ...s, group: "Key interest" })} />
      </div>

      {picked && createPortal(<SkillModal skill={picked} onClose={() => setPicked(null)} />, document.body)}
    </section>
  );
}

function Group({ title, Icon, skills, onPick }: { title: string; Icon: Skill["icon"]; skills: Skill[]; onPick: (s: Skill) => void }) {
  const [open, setOpen] = useState(false);
  const hidden = skills.length - PREVIEW;
  const shown = open ? skills : skills.slice(0, PREVIEW);
  return (
    <article className="skx__card fade-up">
      <header className="skx__head">
        <span className="skx__badge"><Icon /></span>
        <h3>{title}</h3>
        <span className="skx__count">{skills.length}</span>
      </header>
      <div className="skx__tiles">
        {shown.map((s) => <Tile key={s.name} skill={s} onPick={onPick} />)}
      </div>
      {hidden > 0 && (
        <button type="button" className="skx__more" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {open ? "Show less" : `+${hidden} more`} <FaChevronDown className={open ? "is-up" : ""} />
        </button>
      )}
    </article>
  );
}

function Tile({ skill, onPick }: { skill: Skill; onPick: (s: Skill) => void }) {
  const Icon = skill.icon;
  return (
    <button type="button" className="skx__tile" onClick={() => onPick(skill)} aria-label={`${skill.name}: details`} style={{ color: skill.color }}>
      <Icon aria-hidden="true" />
      <span className="skx__dot" aria-hidden="true" />
      <span className="skx__tip" role="presentation">
        {skill.name}
        <small>Click for details</small>
      </span>
    </button>
  );
}

function Strip({ label, skills, onPick }: { label: string; skills: Skill[]; onPick: (s: Skill) => void }) {
  return (
    <div className="skx__strip fade-up">
      <span>{label}</span>
      <div className="skx__tiles">
        {skills.map((s) => <Tile key={s.name} skill={s} onPick={onPick} />)}
      </div>
    </div>
  );
}

function SkillModal({ skill, onClose }: { skill: Picked; onClose: () => void }) {
  const [project, setProject] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const story = project ? projectDetails[project] : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (project) setProject(null);
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [project, onClose]);

  // each view starts at the top, with focus inside the dialog
  useEffect(() => {
    panel.current?.scrollTo({ top: 0 });
    panel.current?.focus();
  }, [project]);

  const Icon = skill.icon;
  return (
    <div className="skx-modal" onClick={onClose}>
      <div
        ref={panel}
        className="skx-modal__panel"
        role="dialog"
        aria-modal="true"
        aria-label={story ? project! : skill.name}
        tabIndex={-1}
        data-lenis-prevent
        onClick={(e) => e.stopPropagation()}
      >
        {story ? (
          <>
            <div className="skx-modal__bar">
              <button type="button" className="skx-modal__back" onClick={() => setProject(null)}>
                <FaArrowLeft /> Back to {skill.name}
              </button>
              <button type="button" className="skx-modal__x" onClick={onClose} aria-label="Close"><FaTimes /></button>
            </div>
            <span className="skx-modal__eyebrow">{story.role}</span>
            <h3 className="skx-modal__title">{project}</h3>
            <p className="skx-modal__lead">{story.summary}</p>
            <ol className="skx-steps">
              {story.steps.map((st, i) => (
                <li key={st.title}>
                  <span className="skx-steps__n">{String(i + 1).padStart(2, "0")}</span>
                  <div>
                    <b>{st.title}</b>
                    <p>{st.text}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="skx-modal__links">
              {story.live && (
                <a className="btn btn--sm" href={story.live} target="_blank" rel="noopener">
                  Live demo <FaExternalLinkAlt />
                </a>
              )}
              {story.code && (
                <a className="btn btn--sm btn--ghost" href={story.code} target="_blank" rel="noopener">
                  <FaGithub /> Source
                </a>
              )}
            </div>
          </>
        ) : (
          <>
            <button type="button" className="skx-modal__x skx-modal__x--corner" onClick={onClose} aria-label="Close"><FaTimes /></button>
            <div className="skx-modal__top">
              <span className="skx-modal__icon" style={{ color: skill.color }}><Icon /></span>
              <div>
                <h3 className="skx-modal__title">{skill.name}</h3>
                <div className="skx-modal__tags">
                  <span className="skx-tag">{skill.group}</span>
                  {skill.level && <span className={`skx-tag skx-tag--${skill.level.toLowerCase()}`}>{skill.level}</span>}
                  <span className="skx-tag skx-tag--exploring"><i /> Still exploring</span>
                </div>
              </div>
            </div>
            {skill.level && <Meter level={skill.level} />}
            <p className="skx-modal__lead">{skill.description}</p>
            {!!skill.usedIn?.length && (
              <>
                <span className="skx-modal__eyebrow">Where I've used it</span>
                <div className="skx-uses">
                  {skill.usedIn.map((u) => {
                    const clickable = !!projectDetails[u.project];
                    return (
                      <button
                        key={u.project}
                        type="button"
                        className={`skx-use ${clickable ? "is-link" : ""}`}
                        onClick={clickable ? () => setProject(u.project) : undefined}
                        disabled={!clickable}
                      >
                        <span className="skx-use__name">
                          {u.project}
                          {clickable && <FaArrowRight />}
                        </span>
                        <span className="skx-use__detail">{u.detail}</span>
                        {clickable && <span className="skx-use__cta">Read how it was built →</span>}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* how well I know it, as a small 3-step meter */
function Meter({ level }: { level: NonNullable<Skill["level"]> }) {
  const steps = { Decent: 1, Good: 2, Proficient: 3 } as Record<string, number>;
  const n = steps[level];
  if (!n) return null;
  return (
    <div className="skx-meter" aria-label={`Comfort level: ${level}`}>
      <span>How well I know it</span>
      <div>{[1, 2, 3].map((i) => <i key={i} className={i <= n ? "is-on" : ""} />)}</div>
      <em>{level}</em>
    </div>
  );
}
