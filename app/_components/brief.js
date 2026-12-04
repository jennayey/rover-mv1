"use client";

// "Create project brief" page: a short form built from config/brief.js. Answers are placed
// under the template headings exactly as typed, and the result is copied in one click
// (as formatted text, so headings and tables paste into Google Docs). Nothing is saved
// on the server; a draft is kept in this browser only.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useDashboard } from "./dashboard.js";
import { BRIEF_SECTIONS, BRIEF_SERVICES, BRIEF_TITLE, choicesOf } from "../../config/brief.js";

const today = () => new Date().toISOString().slice(0, 10);
const draftKey = (id) => `brief-draft-${id}`;
const STATUS = { active: "Active", "on hold": "On hold", done: "Done" };
const TEAM_ROLES = { "Project lead": "General", "Webflow developer": "Webflow", Designer: "Design", "SEO specialist": "SEO", "GHL specialist": "GHL" };

function readDraft(id) {
  try { return JSON.parse(localStorage.getItem(draftKey(id)) || "null"); } catch { return null; }
}
function writeDraft(id, v) {
  try { v ? localStorage.setItem(draftKey(id), JSON.stringify(v)) : localStorage.removeItem(draftKey(id)); } catch {}
}

// Starting answers taken from the project. All of them can be changed in the form.
function prefill(p, general) {
  const has = (c) => p.categories.some((x) => x.name === c);
  const owner = (c) => p.categories.find((x) => x.name === c)?.owner || "";
  const a = {
    "overview.0": p.name,
    "overview.2": BRIEF_SERVICES.filter(has),
    "overview.3": STATUS[p.status] || "",
    "overview.7": p.driveFolderUrl || "",
    "overview.8": typeof window !== "undefined" ? `${window.location.origin}/projects/${p.id}` : "",
    "client.0": p.client || "",
    "links.0.1": p.driveFolderUrl || "",
    "history.0.0": today(),
  };
  Object.keys(TEAM_ROLES).forEach((role, i) => {
    const cat = TEAM_ROLES[role] === "General" ? general : TEAM_ROLES[role];
    a[`team.${i}.1`] = owner(cat);
  });
  return { answers: a, services: BRIEF_SERVICES.filter(has), date: today(), by: "" };
}

const shown = (sections, services) => sections.filter((s) => !s.service || services.includes(s.service));
const asText = (v) => (Array.isArray(v) ? v.join(", ") : String(v ?? "")).trim();

// ---------- output: one structure, written as HTML (for Google Docs) and as plain text ----------

function buildBrief(state, projectName) {
  const { answers: a, services } = state;
  const out = [];
  out.push({ t: "h1", text: `${BRIEF_TITLE}${asText(a["overview.0"]) || projectName}` });
  out.push({ t: "meta", items: [["Last updated:", state.date], ["Updated by:", state.by]] });
  for (const s of shown(BRIEF_SECTIONS, services)) {
    out.push({ t: s.service ? "h3" : "h2", text: s.title });
    for (const b of s.blocks) {
      if (b.kind === "sub") out.push({ t: "h3", text: b.text });
      else if (b.kind === "note") out.push({ t: "p", text: b.text });
      else if (b.kind === "para") out.push({ t: "para", label: b.label, text: asText(a[b.id]) || b.hint || "" });
      else if (b.kind === "bullets") out.push({ t: "ul", items: b.rows.map((r, i) => `${r} ${asText(a[`${b.id}.${i}`])}`.trim()) });
      else if (b.kind === "list") {
        const items = asText(a[b.id]).split("\n").map((x) => x.trim()).filter(Boolean);
        out.push({ t: "ul", items: items.length ? items : [""] });
      } else if (b.kind === "fields") {
        out.push({ t: "table", head: ["Field", "Details"], rows: b.rows.map(([label, ph], i) => [label, asText(a[`${b.id}.${i}`]) || (ph.startsWith("e.g.") ? "" : ph)]) });
      } else if (b.kind === "table") {
        out.push({
          t: "table", head: b.cols,
          rows: b.rows.map((label, r) => b.cols.map((_, c) => {
            if (c === 0 && !b.free) return label;
            return asText(a[`${b.id}.${r}.${c}`]) || b.fill?.[c] || "";
          })),
        });
      }
    }
  }
  return out;
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const escLines = (s) => esc(s).replace(/\n/g, "<br>");
const CELL = "border:1px solid #b7bcc6;padding:6px 8px;vertical-align:top;text-align:left";

function toHtml(nodes) {
  return nodes.map((n) => {
    switch (n.t) {
      case "h1": return `<h1>${esc(n.text)}</h1>`;
      case "h2": return `<h2>${esc(n.text)}</h2>`;
      case "h3": return `<h3>${esc(n.text)}</h3>`;
      case "p": return `<p>${escLines(n.text)}</p>`;
      case "meta": return `<p>${n.items.map(([k, v]) => `<b>${esc(k)}</b> ${esc(v)}`).join("&nbsp;&nbsp;&nbsp;")}</p>`;
      case "para": return `<p><b>${esc(n.label)}</b> ${escLines(n.text)}</p>`;
      case "ul": return `<ul>${n.items.map((i) => `<li>${escLines(i) || "&nbsp;"}</li>`).join("")}</ul>`;
      case "table":
        return `<table style="border-collapse:collapse;width:100%"><thead><tr>${n.head.map((h) => `<th style="${CELL};background:#eef0f4">${esc(h)}</th>`).join("")}</tr></thead><tbody>${
          n.rows.map((r) => `<tr>${r.map((c) => `<td style="${CELL}">${escLines(c) || "&nbsp;"}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
      default: return "";
    }
  }).join("\n");
}

function toText(nodes) {
  const cell = (c) => String(c).replace(/\n/g, " ").replace(/\|/g, "/");
  return nodes.map((n) => {
    switch (n.t) {
      case "h1": return `# ${n.text}`;
      case "h2": return `## ${n.text}`;
      case "h3": return `### ${n.text}`;
      case "p": return n.text;
      case "meta": return n.items.map(([k, v]) => `**${k}** ${v}`).join("   ");
      case "para": return `**${n.label}** ${n.text}`;
      case "ul": return n.items.map((i) => `- ${i}`).join("\n");
      case "table":
        return [`| ${n.head.map(cell).join(" | ")} |`, `|${n.head.map(() => "---").join("|")}|`, ...n.rows.map((r) => `| ${r.map(cell).join(" | ")} |`)].join("\n");
      default: return "";
    }
  }).join("\n\n");
}

async function copyBrief(nodes) {
  const html = toHtml(nodes);
  const text = toText(nodes);
  try {
    if (window.ClipboardItem && navigator.clipboard?.write) {
      await navigator.clipboard.write([new ClipboardItem({
        "text/html": new Blob([`<meta charset="utf-8">${html}`], { type: "text/html" }),
        "text/plain": new Blob([text], { type: "text/plain" }),
      })]);
      return "Copied. Paste it into a new Google Doc.";
    }
  } catch {}
  try { await navigator.clipboard.writeText(text); return "Copied as plain text. Paste it into a new Google Doc."; } catch {}
  return "Couldn't copy automatically. Select the preview below and copy it.";
}

// ---------- form ----------

function Field({ label, placeholder, multi, value, onChange }) {
  const choices = choicesOf(placeholder);
  if (choices && multi) {
    const v = Array.isArray(value) ? value : [];
    return (
      <div className="brief-field"><span>{label}</span>
        <div className="chips">
          {choices.map((c) => (
            <button type="button" key={c} className={`chip ${v.includes(c) ? "on" : ""}`}
              onClick={() => onChange(v.includes(c) ? v.filter((x) => x !== c) : choices.filter((x) => x === c || v.includes(x)))}>{c}</button>
          ))}
        </div>
      </div>
    );
  }
  if (choices) {
    return (
      <label className="brief-field"><span>{label}</span>
        <select value={value || ""} onChange={(e) => onChange(e.target.value)}>
          <option value="">Not set</option>
          {choices.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>
    );
  }
  return (
    <label className="brief-field"><span>{label}</span>
      <input type="text" value={value || ""} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function BlockForm({ b, a, set }) {
  if (b.kind === "fields") {
    return <div className="brief-grid">{b.rows.map(([label, ph, multi], i) => (
      <Field key={i} label={label} placeholder={ph} multi={multi === "multi"} value={a[`${b.id}.${i}`]} onChange={(v) => set(`${b.id}.${i}`, v)} />
    ))}</div>;
  }
  if (b.kind === "para") {
    return <label className="field"><span>{b.label.replace(/:$/, "")}</span>
      <textarea style={{ minHeight: 70 }} value={a[b.id] || ""} placeholder={b.hint} onChange={(e) => set(b.id, e.target.value)} /></label>;
  }
  if (b.kind === "bullets") {
    return <div className="brief-grid">{b.rows.map((r, i) => (
      <Field key={i} label={r.replace(/:$/, "")} placeholder="" value={a[`${b.id}.${i}`]} onChange={(v) => set(`${b.id}.${i}`, v)} />
    ))}</div>;
  }
  if (b.kind === "list") {
    return <label className="field"><span>{b.label}</span>
      <textarea style={{ minHeight: 70 }} value={a[b.id] || ""} onChange={(e) => set(b.id, e.target.value)} /></label>;
  }
  if (b.kind === "table") {
    const first = b.free ? 0 : 1;
    return (
      <div className="brief-table-wrap">
        <table className="brief-table">
          <thead><tr>{b.cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>{b.rows.map((label, r) => (
            <tr key={r}>
              {!b.free && <td className="muted small">{label}</td>}
              {b.cols.slice(first).map((col, ci) => {
                const c = ci + first;
                const k = `${b.id}.${r}.${c}`;
                const choices = choicesOf(b.fill?.[c]);
                return <td key={c}>{choices ? (
                  <select value={a[k] || ""} onChange={(e) => set(k, e.target.value)} aria-label={`${label || b.id} ${col}`}>
                    <option value="">Not set</option>{choices.map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                ) : (
                  <input type="text" value={a[k] || ""} placeholder={b.fill?.[c] || ""} onChange={(e) => set(k, e.target.value)} aria-label={`${label || b.id} ${col}`} />
                )}</td>;
              })}
            </tr>
          ))}</tbody>
        </table>
      </div>
    );
  }
  if (b.kind === "sub") return <h4 className="brief-sub">{b.text}</h4>;
  return null; // notes are template text only, shown in the brief
}

export function BriefPage() {
  const { config, data } = useDashboard();
  const { id } = useParams();
  const p = data.projects.find((x) => x.id === id);
  const [state, setState] = useState(null);
  const [note, setNote] = useState("");

  // Start from the saved draft in this browser, or from the project's details.
  useEffect(() => {
    if (p && !state) setState(readDraft(p.id) || prefill(p, config.general));
  }, [p, state, config.general]);
  useEffect(() => { if (p && state) writeDraft(p.id, state); }, [p, state]);

  const nodes = useMemo(() => (state && p ? buildBrief(state, p.name) : []), [state, p]);
  const html = useMemo(() => toHtml(nodes), [nodes]);

  if (!p) return <div className="panel"><p>That project wasn't found. It may have been removed.</p><Link href="/">Back to projects</Link></div>;
  if (!state) return <p className="muted">Loading...</p>;

  const set = (k, v) => setState((s) => ({ ...s, answers: { ...s.answers, [k]: v } }));
  const copy = async () => setNote(await copyBrief(nodes));
  const startOver = () => { setState(prefill(p, config.general)); setNote("Started over from the project's details."); };
  const toggleService = (svc) => setState((s) => ({
    ...s, services: s.services.includes(svc) ? s.services.filter((x) => x !== svc) : BRIEF_SERVICES.filter((x) => x === svc || s.services.includes(x)),
  }));

  return (
    <div className="brief-page">
      <div className="toolbar">
        <Link href={`/projects/${p.id}`} className="btn">Back to {p.name}</Link>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn" onClick={startOver}>Start over</button>
        <button type="button" className="btn primary" onClick={copy}>Copy brief</button>
      </div>
      {note && <div className="panel ok" style={{ marginBottom: 14 }}>{note}</div>}

      <div className="panel" style={{ marginBottom: 14 }}>
        <h2 style={{ marginTop: 0, fontSize: 20 }}>Project brief: {p.name}</h2>
        <p className="muted small" style={{ marginTop: 0 }}>
          Every field is optional. Answers go under the template headings exactly as you type them. Click Copy brief and paste it into a new Google Doc
          in the project's 01 Brief folder. No passwords and nothing financial. Your draft is kept in this browser until you start over.
        </p>
        <div className="brief-grid">
          <label className="brief-field"><span>Last updated</span><input type="date" value={state.date} onChange={(e) => setState({ ...state, date: e.target.value })} /></label>
          <label className="brief-field"><span>Updated by</span>
            <input type="text" list="brief-team" value={state.by} onChange={(e) => setState({ ...state, by: e.target.value })} />
            <datalist id="brief-team">{config.team.map((t) => <option key={t} value={t} />)}</datalist>
          </label>
        </div>
        <div className="brief-field" style={{ marginTop: 10 }}><span>Service sections to include</span>
          <div className="chips">{BRIEF_SERVICES.map((svc) => (
            <button type="button" key={svc} className={`chip ${state.services.includes(svc) ? "on" : ""}`} onClick={() => toggleService(svc)}>{svc}</button>
          ))}</div>
        </div>
      </div>

      {shown(BRIEF_SECTIONS, state.services).filter((s) => s.blocks.some((b) => !["note"].includes(b.kind))).map((s) => {
        const body = s.blocks.map((b, i) => <BlockForm key={i} b={b} a={state.answers} set={set} />);
        return s.optional ? (
          <details key={s.title} className="panel" style={{ marginBottom: 14 }}>
            <summary><strong>{s.title}</strong> <span className="muted small">(optional, click to fill in)</span></summary>
            <div style={{ marginTop: 12 }}>{body}</div>
          </details>
        ) : (
          <section key={s.title} className="panel" style={{ marginBottom: 14 }}>
            <h3 style={{ marginTop: 0 }}>{s.title}</h3>
            {body}
          </section>
        );
      })}

      <div className="panel" style={{ marginBottom: 14 }}>
        <div className="spread" style={{ marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>Brief preview</h3>
          <button type="button" className="btn primary" onClick={copy}>Copy brief</button>
        </div>
        <div className="brief-preview" dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </div>
  );
}
