import { achievements, leadership, publications } from "../data";

/* Hackathons and awards, research papers and leadership, in the page's card style. */
export default function Achievements() {
  return (
    <section id="achievements" className="section achv">
      <div className="section__head">
        <span className="eyebrow">Achievements</span>
        <h2 className="fade-up">Wins, papers and people I lead.</h2>
      </div>

      <div className="achv__grid">
        {achievements.map((a, i) => (
          <article className={`achv__card fade-up ${a.feature ? "achv__card--feature" : ""}`} key={a.title}>
            <span className="achv__no">{String(i + 1).padStart(2, "0")}{a.year && ` · ${a.year}`}</span>
            <h3>{a.title}</h3>
            <p>{a.text}</p>
            {a.link && (
              <a className="btn btn--ghost btn--sm achv__link" href={a.link} target="_blank" rel="noopener">See the project ↗</a>
            )}
          </article>
        ))}
      </div>

      <div className="achv__cols">
        <div className="achv__papers fade-up">
          <h4>Research papers</h4>
          <ul>
            {publications.map((p) => (
              <li key={p.title}>
                <b>{p.title}</b>
                <span>
                  {p.venue} · {p.role} · <em>{p.status}</em>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="achv__lead fade-up">
          <h4>Leadership</h4>
          <ul>
            {leadership.map((l) => (
              <li key={l.org}>
                <b>{l.role}</b>
                <span>{l.org}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
