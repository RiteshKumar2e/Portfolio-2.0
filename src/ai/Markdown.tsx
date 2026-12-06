import type { ReactNode } from "react";

/* A tiny markdown renderer for the AI's answers. It builds React elements, never
   HTML strings, so model output cannot inject markup. Handles the subset the
   model uses: paragraphs, bullet/numbered lists, headings, code, bold, italic, links. */

const INLINE = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\)|https?:\/\/[^\s<>()]+)/g;

function inline(text: string, key: string): ReactNode[] {
  return text.split(INLINE).filter(Boolean).map((part, i) => {
    const k = `${key}-${i}`;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <strong key={k}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) return <code key={k}>{part.slice(1, -1)}</code>;
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) return <em key={k}>{part.slice(1, -1)}</em>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) return <a key={k} href={link[2]} target="_blank" rel="noopener noreferrer">{link[1]}</a>;
    if (/^https?:\/\//.test(part)) return <a key={k} href={part} target="_blank" rel="noopener noreferrer">{part.replace(/^https?:\/\//, "")}</a>;
    return part;
  });
}

type Block = { type: "p" | "h"; text: string } | { type: "list"; ordered: boolean; items: string[] } | { type: "code"; lines: string[] };

function blocks(md: string): Block[] {
  const out: Block[] = [];
  let list: Extract<Block, { type: "list" }> | null = null;
  let code: Extract<Block, { type: "code" }> | null = null;
  const flush = () => { if (list) { out.push(list); list = null; } };
  for (const line of md.split("\n")) {
    if (line.trimStart().startsWith("```")) {
      if (code) { out.push(code); code = null; } else { flush(); code = { type: "code", lines: [] }; }
      continue;
    }
    if (code) { code.lines.push(line); continue; }
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const num = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const head = /^\s*#{1,4}\s+(.*)$/.exec(line);
    if (bullet || num) {
      const ordered = !!num;
      if (!list || list.ordered !== ordered) { flush(); list = { type: "list", ordered, items: [] }; }
      list.items.push((bullet ?? num)![1]);
    } else if (head) { flush(); out.push({ type: "h", text: head[1] }); }
    else if (!line.trim()) flush();
    else {
      const last = out[out.length - 1];
      if (!list && last?.type === "p") last.text += " " + line.trim();
      else { flush(); out.push({ type: "p", text: line.trim() }); }
    }
  }
  if (code) out.push(code);
  flush();
  return out;
}

export default function Markdown({ text }: { text: string }) {
  return (
    <div className="md">
      {blocks(text).map((b, i) => {
        if (b.type === "code") return <pre key={i}><code>{b.lines.join("\n")}</code></pre>;
        if (b.type === "h") return <p key={i} className="md__h">{inline(b.text, `h${i}`)}</p>;
        if (b.type === "list") {
          const Tag = b.ordered ? "ol" : "ul";
          return <Tag key={i}>{b.items.map((it, j) => <li key={j}>{inline(it, `l${i}-${j}`)}</li>)}</Tag>;
        }
        return <p key={i}>{inline(b.text, `p${i}`)}</p>;
      })}
    </div>
  );
}
