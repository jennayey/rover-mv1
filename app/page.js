"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

const PASS_KEY = "dashboard-passcode";
const BATCH = 20;

function readPass() {
  try { return localStorage.getItem(PASS_KEY) || ""; } catch { return ""; }
}
function savePass(v) {
  try { v ? localStorage.setItem(PASS_KEY, v) : localStorage.removeItem(PASS_KEY); } catch {}
}

async function api(path, { method = "GET", body, pass } = {}) {
  const res = await fetch(path, {
    method,
    headers: { "content-type": "application/json", "x-passcode": pass ?? readPass() },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// Flattens the server's settings into what the screens use.
function toConfig(d) {
  const lists = d.settings.lists;
  return {
    board: d.board,
    driveEnabled: d.driveEnabled,
    settings: d.settings,
    team: d.settings.team,
    general: lists[0]?.name || "General",
    services: lists.slice(1).map((l) => l.name),
    checklists: Object.fromEntries(lists.map((l) => [l.name, l.tasks])),
  };
}

// ---------- small pieces ----------

function Bar({ percent }) {
  return (
    <div className={`bar ${percent === 100 ? "complete" : ""}`} role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${percent}%` }} />
    </div>
  );
}

function Chips({ options, value, onChange }) {
  const toggle = (o) => onChange(value.includes(o) ? value.filter((x) => x !== o) : [...value, o]);
  return (
    <div className="chips">
      {options.map((o) => (
        <span key={o} className={`chip ${value.includes(o) ? "on" : ""}`} onClick={() => toggle(o)} role="checkbox" aria-checked={value.includes(o)} tabIndex={0}
          onKeyDown={(e) => (e.key === " " || e.key === "Enter") && (e.preventDefault(), toggle(o))}>
          {o}
        </span>
      ))}
      {!options.length && <span className="muted small">No options set.</span>}
    </div>
  );
}

function StatusPill({ status }) {
  const cls = status === "done" ? "done" : status === "on hold" ? "hold" : "";
  return <span className={`pill ${cls}`}>{status}</span>;
}

function LinksEditor({ links, onChange }) {
  const set = (i, k, v) => onChange(links.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  return (
    <div>
      {links.map((l, i) => (
        <div className="row" key={i} style={{ marginBottom: 6 }}>
          <input type="text" placeholder="Label (e.g. Figma, Staging site)" value={l.label} onChange={(e) => set(i, "label", e.target.value)} style={{ flex: "1 1 140px" }} />
          <input type="url" placeholder="https://" value={l.url} onChange={(e) => set(i, "url", e.target.value)} style={{ flex: "2 1 220px" }} />
          <button type="button" className="btn small" onClick={() => onChange(links.filter((_, j) => j !== i))}>Remove</button>
        </div>
      ))}
      <button type="button" className="btn small" onClick={() => onChange([...links, { label: "", url: "" }])}>Add link</button>
    </div>
  );
}

// ---------- passcode gate ----------

function Gate({ onOk }) {
  const [pass, setPass] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      await api("/api/check", { pass });
      savePass(pass);
      onOk();
    } catch (e2) {
      setErr(e2.message);
    } finally { setBusy(false); }
  };
  return (
    <div className="wrap">
      <form className="panel gate" onSubmit={submit}>
        <h1 style={{ fontSize: 20, marginTop: 0 }}>Project Dashboard</h1>
        {err && <div className="error">{err}</div>}
        <label className="field"><span>Team passcode</span>
          <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoFocus />
        </label>
        <button className="btn primary" disabled={busy || !pass}>{busy ? "Checking..." : "Enter"}</button>
      </form>
    </div>
  );
}

// ---------- project card ----------

function ProjectCard({ p, config, onSaved }) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="panel card">
      <div className="spread">
        <h3>{p.name}</h3>
        <StatusPill status={p.status} />
      </div>
      {p.client && <div className="muted small">{p.client}</div>}

      <div className="svc">
        <div className="spread small"><strong>Overall</strong><span>{p.done}/{p.total} tasks, {p.percent}%</span></div>
        <Bar percent={p.percent} />
      </div>

      {p.services.map((s) => (
        <div className="svc" key={s.name}>
          <div className="spread small">
            <span>{s.name}{s.owner ? <span className="muted"> ({s.owner})</span> : null}</span>
            <span>{s.missing ? <span className="muted">list archived or deleted</span> : `${s.done}/${s.total}, ${s.percent}%`}</span>
          </div>
          <Bar percent={s.percent} />
        </div>
      ))}

      {p.team.length > 0 && <div className="small" style={{ marginTop: 10 }}><span className="muted">Team: </span>{p.team.join(", ")}</div>}
      {p.notes && <div className="small muted" style={{ marginTop: 6, whiteSpace: "pre-wrap" }}>{p.notes}</div>}

      <div className="links">
        {p.driveFolderUrl ? <a href={p.driveFolderUrl} target="_blank" rel="noreferrer">Drive folder</a> : <span className="muted">No Drive folder</span>}
        {p.briefUrl ? <a href={p.briefUrl} target="_blank" rel="noreferrer">Project brief</a> : <span className="muted">No brief yet</span>}
        {config.board?.url && <a href={config.board.url} target="_blank" rel="noreferrer">Trello board</a>}
        {p.links.map((l, i) => <a key={i} href={l.url} target="_blank" rel="noreferrer">{l.label}</a>)}
        <button className="btn link" onClick={() => setEditing((v) => !v)}>{editing ? "Close" : "Edit"}</button>
      </div>

      {editing && <EditProject p={p} config={config} onSaved={(x) => { setEditing(false); onSaved(x); }} />}
    </div>
  );
}

function EditProject({ p, config, onSaved }) {
  const teamOptions = useMemo(() => [...new Set([...config.team, ...p.team])], [config.team, p.team]);
  const [f, setF] = useState({
    client: p.client, status: p.status, team: p.team, notes: p.notes,
    briefUrl: p.briefUrl, driveFolderUrl: p.driveFolderUrl,
    owners: Object.fromEntries(p.services.map((s) => [s.name, s.owner || ""])),
    links: p.links.length ? p.links : [],
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    setBusy(true); setErr("");
    try {
      await api(`/api/projects/${p.id}`, { method: "PATCH", body: { ...f, links: f.links.filter((l) => l.url.trim()) } });
      onSaved();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const makeDrive = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api(`/api/projects/${p.id}/drive`, { method: "POST" });
      set("driveFolderUrl", r.driveFolderUrl);
      onSaved();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div>
      <hr className="sep" />
      {err && <div className="error">{err}</div>}
      <label className="field"><span>Client</span><input type="text" value={f.client} onChange={(e) => set("client", e.target.value)} /></label>
      <label className="field"><span>Status</span>
        <select value={f.status} onChange={(e) => set("status", e.target.value)}>
          <option value="active">active</option><option value="on hold">on hold</option><option value="done">done</option>
        </select>
      </label>
      <div className="field" style={{ marginBottom: 12 }}><span className="muted small">Team</span><Chips options={teamOptions} value={f.team} onChange={(v) => set("team", v)} /></div>
      {p.services.map((s) => (
        <label className="field" key={s.name}><span>{s.name === "General" ? "Project lead (General list)" : `${s.name} owner`}</span>
          <select value={f.owners[s.name]} onChange={(e) => set("owners", { ...f.owners, [s.name]: e.target.value })}>
            <option value="">Unassigned</option>
            {teamOptions.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
      ))}
      <label className="field"><span>Project brief (Google Doc link)</span><input type="url" value={f.briefUrl} onChange={(e) => set("briefUrl", e.target.value)} placeholder="https://docs.google.com/..." /></label>
      <label className="field"><span>Drive folder link</span>
        <div className="row">
          <input type="url" value={f.driveFolderUrl} onChange={(e) => set("driveFolderUrl", e.target.value)} placeholder="https://drive.google.com/..." style={{ flex: 1 }} />
          {!p.driveFolderUrl && config.driveEnabled && <button type="button" className="btn small" onClick={makeDrive} disabled={busy}>Create folder</button>}
        </div>
      </label>
      <div className="field" style={{ marginBottom: 12 }}><span className="muted small">Other links (logins doc, Figma, staging, GHL sub-account...)</span><LinksEditor links={f.links} onChange={(v) => set("links", v)} /></div>
      <label className="field"><span>Notes</span><textarea style={{ minHeight: 70 }} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></label>
      <button className="btn primary" onClick={save} disabled={busy}>{busy ? "Saving..." : "Save"}</button>
    </div>
  );
}

// ---------- new project ----------

function NewProject({ config, onCreated }) {
  const [f, setF] = useState({ name: "", client: "", services: [], team: [], owners: {}, briefUrl: "", createDrive: config.driveEnabled, links: [] });
  // list name -> textarea text. General is always included.
  const [lists, setLists] = useState({ [config.general]: (config.checklists[config.general] || []).join("\n") });
  const shownLists = [config.general, ...config.services.filter((s) => f.services.includes(s))];
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  const setServices = (v) => {
    set("services", v);
    setLists((cur) => {
      const next = { ...cur };
      for (const s of v) if (next[s] === undefined) next[s] = (config.checklists[s] || []).join("\n");
      return next;
    });
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr(""); setMsg(f.createDrive ? "Creating Drive folder and Trello lists..." : "Creating Trello lists...");
    try {
      const checklists = Object.fromEntries(shownLists.map((s) => [s, (lists[s] || "").split("\n").map((t) => t.trim()).filter(Boolean)]));
      const created = await api("/api/projects", {
        method: "POST",
        body: { ...f, links: f.links.filter((l) => l.url.trim()), checklists },
      });
      const tasks = created.tasks || [];
      for (let i = 0; i < tasks.length; i += BATCH) {
        setMsg(`Adding Trello cards: ${i}/${tasks.length}`);
        await api("/api/cards", { method: "POST", body: { cards: tasks.slice(i, i + BATCH) } });
      }
      setMsg("");
      onCreated(created.name);
    } catch (e2) {
      setErr(`${e2.message} If the project was partly created, check the Trello board before trying again.`);
      setMsg("");
    } finally { setBusy(false); }
  };

  return (
    <form className="panel" onSubmit={submit} style={{ maxWidth: 760 }}>
      <h2 style={{ marginTop: 0, fontSize: 18 }}>New project</h2>
      {err && <div className="error">{err}</div>}
      <label className="field"><span>Project name (used for the Drive folder and Trello lists)</span>
        <input type="text" value={f.name} onChange={(e) => set("name", e.target.value)} required maxLength={100} />
      </label>
      <label className="field"><span>Client</span><input type="text" value={f.client} onChange={(e) => set("client", e.target.value)} /></label>
      <div className="field" style={{ marginBottom: 12 }}><span className="muted small">Lists for this project (General is always added)</span><Chips options={config.services} value={f.services} onChange={setServices} /></div>
      <div className="field" style={{ marginBottom: 12 }}><span className="muted small">Team on this project</span><Chips options={config.team} value={f.team} onChange={(v) => set("team", v)} /></div>

      {shownLists.map((s) => (
        <div key={s} className="panel" style={{ marginBottom: 12, background: "var(--bg)" }}>
          <div className="spread"><strong>{s}</strong><span className="muted small">{(lists[s] || "").split("\n").filter((t) => t.trim()).length} cards</span></div>
          <label className="field" style={{ marginTop: 8 }}><span>{s === config.general ? "Project lead" : "Owner"}</span>
            <select value={f.owners[s] || ""} onChange={(e) => set("owners", { ...f.owners, [s]: e.target.value })}>
              <option value="">Unassigned</option>
              {config.team.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="field" style={{ marginBottom: 0 }}><span>To-do list (one task per line, edit for this project)</span>
            <textarea value={lists[s] || ""} onChange={(e) => setLists({ ...lists, [s]: e.target.value })} />
          </label>
        </div>
      ))}

      <label className="field"><span>Project brief (Google Doc link, optional, can add later)</span>
        <input type="url" value={f.briefUrl} onChange={(e) => set("briefUrl", e.target.value)} placeholder="https://docs.google.com/..." />
      </label>
      <div className="field" style={{ marginBottom: 12 }}><span className="muted small">Other links (optional)</span><LinksEditor links={f.links} onChange={(v) => set("links", v)} /></div>
      <label className="row panel" style={{ marginBottom: 14, background: "var(--bg)" }}>
        <input type="checkbox" checked={f.createDrive} disabled={!config.driveEnabled} onChange={(e) => set("createDrive", e.target.checked)} />
        <span>
          <strong>Create a Google Drive folder</strong> named after the project.
          {config.settings.subfolders.length > 0 && <span className="muted small"> Subfolders: {config.settings.subfolders.join(", ")}.</span>}
          {!config.driveEnabled && <span className="muted small"> (Drive is not connected yet, see the README)</span>}
        </span>
      </label>
      <div className="row">
        <button className="btn primary" disabled={busy || !f.name.trim()}>{busy ? "Working..." : f.createDrive ? "Create project and Drive folder" : "Create project"}</button>
        {msg && <span className="muted small">{msg}</span>}
      </div>
    </form>
  );
}

// ---------- settings ----------

function Settings({ config, onSaved }) {
  const toText = (a) => (a || []).join("\n");
  const [team, setTeam] = useState(toText(config.settings.team));
  const [subfolders, setSubfolders] = useState(toText(config.settings.subfolders));
  const [lists, setLists] = useState(config.settings.lists.map((l) => ({ name: l.name, tasks: toText(l.tasks) })));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const update = (i, k, v) => setLists(lists.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const move = (i, d) => {
    const j = i + d;
    if (j < 1 || j >= lists.length) return;
    const next = [...lists];
    [next[i], next[j]] = [next[j], next[i]];
    setLists(next);
  };
  // Nothing is saved until "Save settings", so no confirm step is needed.
  const remove = (i) => setLists(lists.filter((_, j) => j !== i));
  const count = (t) => t.split("\n").filter((x) => x.trim()).length;

  const save = async () => {
    setBusy(true); setErr("");
    try {
      await api("/api/settings", { method: "PUT", body: { team, subfolders, lists } });
      onSaved();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div style={{ maxWidth: 820 }}>
      {err && <div className="error">{err}</div>}
      <div className="panel" style={{ marginBottom: 14 }}>
        <h2 style={{ marginTop: 0, fontSize: 18 }}>Team</h2>
        <label className="field" style={{ marginBottom: 0 }}><span>One name per line. Used for assigning people and the Workload page.</span>
          <textarea style={{ minHeight: 120 }} value={team} onChange={(e) => setTeam(e.target.value)} />
        </label>
      </div>

      <div className="panel" style={{ marginBottom: 14 }}>
        <h2 style={{ marginTop: 0, fontSize: 18 }}>Lists and checklists</h2>
        <p className="muted small" style={{ marginTop: 0 }}>
          Each list becomes a Trello list on every project that uses it, and each line becomes a card.
          General is added to every project. Changes apply to new projects only.
        </p>
        {lists.map((l, i) => (
          <div key={i} className="panel" style={{ marginBottom: 12, background: "var(--bg)" }}>
            <div className="row" style={{ marginBottom: 8 }}>
              {i === 0 ? (
                <strong style={{ flex: 1 }}>{l.name} <span className="muted small">(every project)</span></strong>
              ) : (
                <input type="text" value={l.name} onChange={(e) => update(i, "name", e.target.value)} style={{ flex: "1 1 160px" }} aria-label="List name" maxLength={40} />
              )}
              <span className="muted small">{count(l.tasks)} tasks</span>
              {i > 0 && (
                <>
                  <button type="button" className="btn small" onClick={() => move(i, -1)} disabled={i === 1} aria-label="Move up">Up</button>
                  <button type="button" className="btn small" onClick={() => move(i, 1)} disabled={i === lists.length - 1} aria-label="Move down">Down</button>
                  <button type="button" className="btn small" onClick={() => remove(i)}>Remove</button>
                </>
              )}
            </div>
            <textarea value={l.tasks} onChange={(e) => update(i, "tasks", e.target.value)} aria-label={`${l.name} tasks`} />
          </div>
        ))}
        <button type="button" className="btn" onClick={() => setLists([...lists, { name: "", tasks: "" }])}>Add a list</button>
      </div>

      <div className="panel" style={{ marginBottom: 14 }}>
        <h2 style={{ marginTop: 0, fontSize: 18 }}>Drive subfolders</h2>
        <label className="field" style={{ marginBottom: 0 }}><span>Folders created inside each new project's Drive folder. One per line. Leave empty for none.</span>
          <textarea style={{ minHeight: 100 }} value={subfolders} onChange={(e) => setSubfolders(e.target.value)} />
        </label>
      </div>

      <button className="btn primary" onClick={save} disabled={busy}>{busy ? "Saving..." : "Save settings"}</button>
    </div>
  );
}

// ---------- workload ----------

function Workload({ workload }) {
  return (
    <div className="panel">
      <h2 style={{ marginTop: 0, fontSize: 18 }}>Team workload</h2>
      <p className="muted small" style={{ marginTop: 0 }}>Counts active and on hold projects. Open tasks are counted on lists the person owns.</p>
      <table>
        <thead><tr><th>Person</th><th>Projects</th><th>Lists owned</th><th>Open tasks</th><th>On</th></tr></thead>
        <tbody>
          {workload.map((w) => (
            <tr key={w.name}>
              <td>{w.name}</td>
              <td><span className="load">{w.activeProjects}</span></td>
              <td><span className="load">{w.ownedLists}</span></td>
              <td><span className="load">{w.openTasks}</span></td>
              <td className="small">{w.projectNames.join(", ") || <span className="muted">Nothing assigned</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------- main ----------

export default function Page() {
  const [authed, setAuthed] = useState(null);
  const [tab, setTab] = useState("projects");
  const [config, setConfig] = useState(null);
  const [data, setData] = useState({ projects: [], workload: [] });
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("open");
  const [person, setPerson] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setErr("");
    try {
      const d = await api("/api/dashboard");
      setConfig(toConfig(d)); setData({ projects: d.projects, workload: d.workload });
    } catch (e) {
      if (e.status === 401) { savePass(""); setAuthed(false); }
      setErr(e.message);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { setAuthed(Boolean(readPass())); }, []);
  useEffect(() => { if (authed) load(); }, [authed, load]);

  const shown = useMemo(() => data.projects.filter((p) => {
    if (status === "open" && p.status === "done") return false;
    if (status !== "open" && status !== "all" && p.status !== status) return false;
    if (person && !p.team.includes(person) && !p.services.some((s) => s.owner === person)) return false;
    const hay = `${p.name} ${p.client}`.toLowerCase();
    return !q || hay.includes(q.toLowerCase());
  }), [data.projects, q, status, person]);

  if (authed === null) return null;
  if (!authed) return <Gate onOk={() => setAuthed(true)} />;

  return (
    <div className="wrap">
      <div className="top">
        <h1>Project Dashboard</h1>
        <div className="tabs">
          {[["projects", "Projects"], ["workload", "Workload"], ["new", "New project"], ["settings", "Settings"]].map(([k, l]) => (
            <button key={k} className={`tab ${tab === k ? "on" : ""}`} onClick={() => { setTab(k); setNote(""); }}>{l}</button>
          ))}
          <button className="btn" onClick={load} disabled={loading}>{loading ? "Loading..." : "Refresh"}</button>
          <button className="btn" onClick={() => { savePass(""); setAuthed(false); }}>Lock</button>
        </div>
      </div>

      {err && <div className="error">{err}</div>}
      {note && <div className="panel ok" style={{ marginBottom: 14 }}>{note}</div>}
      {!config && !err && <p className="muted">Loading...</p>}

      {config && tab === "projects" && (
        <>
          <div className="toolbar">
            <input type="text" placeholder="Search projects or clients" value={q} onChange={(e) => setQ(e.target.value)} />
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="open">Active and on hold</option><option value="active">Active</option>
              <option value="on hold">On hold</option><option value="done">Done</option><option value="all">All</option>
            </select>
            <select value={person} onChange={(e) => setPerson(e.target.value)}>
              <option value="">Everyone</option>
              {data.workload.map((w) => <option key={w.name} value={w.name}>{w.name}</option>)}
            </select>
            <span className="muted small">{shown.length} shown</span>
          </div>
          {shown.length ? (
            <div className="grid">{shown.map((p) => <ProjectCard key={p.id} p={p} config={config} onSaved={load} />)}</div>
          ) : (
            <p className="muted">No projects yet. Use New project to add one.</p>
          )}
        </>
      )}
      {config && tab === "workload" && <Workload workload={data.workload} />}
      {config && tab === "settings" && (
        <Settings config={config} onSaved={() => { setNote("Settings saved. New projects will use them."); setTab("projects"); load(); }} />
      )}
      {config && tab === "new" && (
        <NewProject config={config} onCreated={(name) => { setNote(`Created "${name}". Its Trello lists and cards are ready.`); setTab("projects"); load(); }} />
      )}
    </div>
  );
}
