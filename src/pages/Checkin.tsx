import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, download } from "../lib/api";
import { SOURCE_LABEL, STATUS_BADGE, buildCheckOut, clockTime, dayLabel, filterOnSite, nextAction, statusLabel, type CheckOutChoice, type OnSiteFilter } from "../lib/checkin";
import { useSession } from "../lib/session";
import type { CheckinChild, CheckinRoster, CheckinRow, CheckinSummary, CustodyActionResult } from "../lib/types";
import { Empty, ErrorAlert, Forbidden, Loading, ReasonDialog } from "../components/ui";

type Mode = "All" | "Day" | "Camp";

/** Child check-in and check-out at the gate. Walk-in children are checked in and out every event day; campers arrive once and leave once. */
export function CheckinPage() {
  const { edition, editionId, can } = useSession();
  const [tab, setTab] = useState<"gate" | "summary">("gate");
  const [day, setDay] = useState<string | null>(null);

  const header = (
    <div className="page-h"><div><h1>Child check-in</h1><p>Check children in when they arrive and out when they are collected. {edition?.name ?? ""}</p></div></div>
  );
  if (!editionId) return <section>{header}<Empty title="Choose an edition">Use the switcher at the top.</Empty></section>;
  if (!can("custody:scan")) return <section>{header}<Forbidden need="custody:scan" /></section>;

  return (
    <section>
      {header}
      <div className="row" role="tablist" aria-label="View" style={{ marginBottom: "var(--space-4)" }}>
        <button role="tab" aria-selected={tab === "gate"} className={`btn ${tab === "gate" ? "btn-primary" : "btn-secondary"}`} onClick={() => setTab("gate")}>Gate</button>
        {can("custody:act") && (
          <button role="tab" aria-selected={tab === "summary"} className={`btn ${tab === "summary" ? "btn-primary" : "btn-secondary"}`} onClick={() => setTab("summary")}>Who is on site</button>)}
      </div>
      {tab === "gate"
        ? <Gate key={editionId} editionId={editionId} day={day} onDay={setDay} />
        : <Summary key={editionId} editionId={editionId} day={day} onDay={setDay} />}
    </section>
  );
}

function DayPicker({ days, day, today, onDay }: { days: string[]; day: string; today: string; onDay: (d: string) => void }) {
  return (
    <div className="row" role="group" aria-label="Event day">
      {days.map((d) => (
        <button key={d} className={`btn btn-sm ${d === day ? "btn-primary" : "btn-secondary"}`} aria-pressed={d === day} onClick={() => onDay(d)}>
          {dayLabel(d)}{d === today ? " (today)" : ""}
        </button>))}
    </div>
  );
}

function Gate({ editionId, day, onDay }: { editionId: string; day: string | null; onDay: (d: string) => void }) {
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<Mode>("All");
  const [open, setOpen] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ name: string; text: string; email: string | null } | null>(null);

  useEffect(() => { const t = setTimeout(() => setSearch(q.trim()), 250); return () => clearTimeout(t); }, [q]);

  const roster = useQuery({
    queryKey: ["checkin-roster", editionId, day, search],
    queryFn: () => api.get<CheckinRoster>("admin/checkin/roster", { editionId, day, q: search }),
    refetchInterval: 30_000,
  });
  const r = roster.data;
  const rows = (r?.rows ?? []).filter((x) => mode === "All" || x.participationMode === mode);

  const done = (row: CheckinRow, text: string, email: string | null) => { setOpen(null); setNotice({ name: row.name, text, email }); };

  return (
    <div className="stack-3">
      {roster.isError && <ErrorAlert error={roster.error} />}
      {r && <DayPicker days={r.days} day={r.day} today={r.today} onDay={(d) => { setOpen(null); onDay(d); }} />}
      {r && !r.isEventDay && <div className="alert warn" role="status"><div><b>Not an event day</b>Children can be checked in only on an event day.</div></div>}
      {r && r.day !== r.today && <div className="alert info" role="status"><div><b>{dayLabel(r.day)}</b>You are looking at another day. You can only check out children left from that day.</div></div>}
      {notice && (
        <div className="alert ok" role="status" aria-live="polite">
          <div><b>{notice.name}: {notice.text}</b>{notice.email}</div>
          <button className="btn btn-sm btn-secondary" onClick={() => setNotice(null)}>Dismiss</button>
        </div>)}

      <div className="row">
        <div className="field" style={{ flex: "1 1 260px" }}>
          <label htmlFor="ck-q">Child, parent or reference</label>
          <input id="ck-q" className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Tobi, Egwu or BB26-0412" autoFocus />
        </div>
        <div className="row" role="group" aria-label="Show">
          {(["All", "Day", "Camp"] as Mode[]).map((m) => (
            <button key={m} className={`btn btn-sm ${m === mode ? "btn-primary" : "btn-secondary"}`} aria-pressed={m === mode} onClick={() => setMode(m)}>
              {m === "All" ? "Everyone" : m === "Day" ? "Walk-in" : "Camp"}
            </button>))}
        </div>
      </div>

      {roster.isLoading && <Loading what="Loading children" />}
      {r && rows.length === 0 && <Empty title={search ? "No child matches" : "No children yet"}>{search ? "Check the spelling, or search by the parent’s name or the reference." : "Walk-in and camp registrations of children appear here."}</Empty>}
      {r && rows.length > 0 && (
        <ul className="stack-2" style={{ listStyle: "none", padding: 0, margin: 0 }} aria-label="Children">
          {rows.map((row) => (
            <li key={row.registrationId} className="card">
              <ChildLine row={row} day={r.day} today={r.today} open={open === row.registrationId}
                onToggle={() => setOpen(open === row.registrationId ? null : row.registrationId)} onDone={done} />
            </li>))}
        </ul>)}
    </div>
  );
}

function ChildLine({ row, day, today, open, onToggle, onDone }: {
  row: CheckinRow; day: string; today: string; open: boolean; onToggle: () => void; onDone: (row: CheckinRow, text: string, email: string | null) => void;
}) {
  const { can } = useSession();
  const action = nextAction(row, day, today);
  const camp = row.participationMode === "Camp";
  const allowed = action === "in" ? can("custody:scan") : action === "out" ? can("custody:act") : false;
  return (
    <div className="stack-2">
      <div className="row between" style={{ flexWrap: "wrap", gap: "var(--space-3)" }}>
        <div>
          <div><b style={{ fontSize: "1.1rem" }}>{row.name}</b>{row.age !== null && <span className="muted"> · {row.age}</span>} · <span className="mono sm">{row.reference}</span></div>
          <div className="row sm" style={{ gap: "var(--space-2)", flexWrap: "wrap" }}>
            <span className="badge b-neutral">{camp ? "Camp" : "Walk-in"}</span>
            <span className={`badge ${STATUS_BADGE[row.status]}`}>{statusLabel(row.participationMode, row.status)}</span>
            {row.hasHealthFlags && <span className="badge b-warn" title="The family disclosed a health or welfare need. Ask the medical team for detail.">Health flag</span>}
            {row.checkedInAt && <span className="muted">In {clockTime(row.checkedInAt)}</span>}
            {row.checkedOutAt && <span className="muted">Out {clockTime(row.checkedOutAt)}{row.collectedBy ? ` with ${row.collectedBy}` : ""}</span>}
          </div>
          {row.blocked && <div className="sm" style={{ color: "var(--danger, #b91c1c)" }}>{row.blocked}</div>}
        </div>
        <div className="row">
          {action && allowed && (
            <button className={`btn ${open ? "btn-secondary" : "btn-primary"}`} style={{ minHeight: 48, minWidth: 140 }} onClick={onToggle} aria-expanded={open}>
              {open ? "Close" : action === "in" ? (camp ? "Arrived at camp" : "Check in") : (camp ? "Leaving camp" : "Check out")}
            </button>)}
          {action === "out" && !can("custody:act") && <span className="sm muted">A check-in officer checks children out.</span>}
          {can("custody:view") && row.status !== "NotArrived" && <Undo row={row} day={day} today={today} onDone={onDone} />}
        </div>
      </div>
      {open && action === "in" && <CheckInForm row={row} onDone={onDone} />}
      {open && action === "out" && <CheckOutForm row={row} day={day} today={today} onDone={onDone} />}
    </div>
  );
}

function useRefresh() {
  const qc = useQueryClient();
  return () => { qc.invalidateQueries({ queryKey: ["checkin-roster"] }); qc.invalidateQueries({ queryKey: ["checkin-summary"] }); };
}

function CheckInForm({ row, onDone }: { row: CheckinRow; onDone: (row: CheckinRow, text: string, email: string | null) => void }) {
  const refresh = useRefresh();
  const [broughtBy, setBroughtBy] = useState("");
  const camp = row.participationMode === "Camp";
  const go = useMutation({
    mutationFn: () => api.post<CustodyActionResult>(`admin/checkin/${row.registrationId}/in`, { broughtBy: broughtBy.trim() || null }),
    onSuccess: (r) => { refresh(); onDone(r.child, camp ? "arrived at camp" : "checked in", r.emailMessage); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); go.mutate(); };
  return (
    <form onSubmit={submit} className="stack-2" style={{ borderTop: "1px solid var(--border, #e4e4e7)", paddingTop: "var(--space-3)" }}>
      <div className="field" style={{ maxWidth: 360 }}>
        <label htmlFor={`ck-b-${row.registrationId}`}>Brought by <span className="muted">(optional)</span></label>
        <input id={`ck-b-${row.registrationId}`} className="input" maxLength={200} value={broughtBy} onChange={(e) => setBroughtBy(e.target.value)} placeholder="Name of the adult" />
      </div>
      <ErrorAlert error={go.error} />
      <div><button type="submit" className="btn btn-primary" style={{ minHeight: 48 }} disabled={go.isPending}>
        {go.isPending ? "Saving…" : camp ? `Confirm ${row.name} arrived` : `Confirm check-in`}
      </button></div>
    </form>
  );
}

function CheckOutForm({ row, day, today, onDone }: { row: CheckinRow; day: string; today: string; onDone: (row: CheckinRow, text: string, email: string | null) => void }) {
  const { can } = useSession();
  const refresh = useRefresh();
  const supervisor = can("custody:view");
  const camp = row.participationMode === "Camp";
  const detail = useQuery({
    queryKey: ["checkin-child", row.registrationId, day],
    queryFn: () => api.get<CheckinChild>(`admin/checkin/${row.registrationId}`, { day }),
  });
  const [choice, setChoice] = useState<CheckOutChoice | null>(null);
  const [verified, setVerified] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const go = useMutation({
    mutationFn: (body: object) => api.post<CustodyActionResult>(`admin/checkin/${row.registrationId}/out`, body),
    onSuccess: (r) => { refresh(); onDone(r.child, camp ? "left camp" : "checked out", r.emailMessage); },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { body, errors } = buildCheckOut(choice, verified, day, today);
    setErrors(errors);
    if (body) go.mutate(body);
  };
  const unlisted = choice?.kind === "unlisted" ? choice : null;
  const d = detail.data;

  return (
    <form onSubmit={submit} className="stack-3" style={{ borderTop: "1px solid var(--border, #e4e4e7)", paddingTop: "var(--space-3)" }}>
      {detail.isLoading && <Loading what="Loading who may collect" />}
      <ErrorAlert error={detail.error} />
      {d && (
        <>
          {d.broughtBy && <p className="sm muted">Brought by {d.broughtBy}{d.checkedInByName ? `, checked in by ${d.checkedInByName}` : ""}.</p>}
          <fieldset className="stack-2" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend><b>Who is collecting {row.name.split(" ")[0]}?</b></legend>
            {d.collectors.length === 0 && <p className="sm muted">Nobody is on the list for this day.</p>}
            {d.collectors.map((c) => {
              const picked = choice?.kind === "listed" && choice.source === c.source && choice.id === c.id;
              return (
                <label key={`${c.source}-${c.id}`} className="row" style={{ minHeight: 48, alignItems: "center", gap: "var(--space-3)" }}>
                  <input type="radio" name={`ck-c-${row.registrationId}`} checked={picked}
                    onChange={() => setChoice({ kind: "listed", source: c.source as Exclude<typeof c.source, "Unlisted">, id: c.id })} />
                  <span><b>{c.name}</b> <span className="muted">· {c.relationship} · {SOURCE_LABEL[c.source]}</span>{c.phone && <span className="mono xs"> · {c.phone}</span>}</span>
                </label>);
            })}
            {supervisor
              ? <label className="row" style={{ minHeight: 48, alignItems: "center", gap: "var(--space-3)" }}>
                  <input type="radio" name={`ck-c-${row.registrationId}`} checked={!!unlisted} onChange={() => setChoice({ kind: "unlisted", name: "", relationship: "", reason: "" })} />
                  <span><b>Someone not on the list</b> <span className="muted">· you are releasing as a supervisor</span></span>
                </label>
              : <div className="alert warn" role="note"><div><b>Adult not on the list?</b>Do not release the child. Call a child safety supervisor.</div></div>}
          </fieldset>
          {unlisted && (
            <div className="form-grid">
              <div className="field"><label htmlFor={`ck-un-${row.registrationId}`}>Their full name</label>
                <input id={`ck-un-${row.registrationId}`} className="input" maxLength={200} value={unlisted.name} onChange={(e) => setChoice({ ...unlisted, name: e.target.value })} /></div>
              <div className="field"><label htmlFor={`ck-ur-${row.registrationId}`}>Relationship to the child</label>
                <input id={`ck-ur-${row.registrationId}`} className="input" maxLength={100} value={unlisted.relationship} onChange={(e) => setChoice({ ...unlisted, relationship: e.target.value })} /></div>
              <div className="field" style={{ gridColumn: "1 / -1" }}><label htmlFor={`ck-uw-${row.registrationId}`}>Why they may take the child <span className="muted">(recorded in the audit log)</span></label>
                <textarea id={`ck-uw-${row.registrationId}`} className="textarea" rows={2} maxLength={500} value={unlisted.reason} onChange={(e) => setChoice({ ...unlisted, reason: e.target.value })} /></div>
            </div>)}
          <label className="row" style={{ minHeight: 48, alignItems: "center", gap: "var(--space-3)" }}>
            <input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} />
            <b>I checked this adult’s identity against their ID or photo.</b>
          </label>
          {errors.length > 0 && <div className="alert bad" role="alert"><div><b>Before releasing the child</b><ul>{errors.map((e) => <li key={e}>{e}</li>)}</ul></div></div>}
          <ErrorAlert error={go.error} />
          <div><button type="submit" className="btn btn-primary" style={{ minHeight: 48 }} disabled={go.isPending}>
            {go.isPending ? "Saving…" : camp ? `Release ${row.name} from camp` : `Check out ${row.name}`}
          </button></div>
        </>)}
    </form>
  );
}

function Undo({ row, day, today, onDone }: { row: CheckinRow; day: string; today: string; onDone: (row: CheckinRow, text: string, email: string | null) => void }) {
  const refresh = useRefresh();
  const [open, setOpen] = useState(false);
  const out = row.status === "CheckedOut";
  const camp = row.participationMode === "Camp";
  const what = out ? (camp ? "the departure from camp" : "the check-out") : (camp ? "the arrival at camp" : "the check-in");
  const go = useMutation({
    mutationFn: (reason: string) => api.post<CheckinRow>(`admin/checkin/${row.registrationId}/reverse`, { reason, day: day === today ? undefined : day }),
    onSuccess: (r) => { setOpen(false); refresh(); onDone(r, `${what} was undone`, null); },
  });
  return (
    <>
      <button className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>Undo</button>
      <ReasonDialog open={open} title={`Undo ${what} for ${row.name}?`} confirmLabel="Undo" danger busy={go.isPending} error={go.error}
        description="Use this only to correct a mistake. What it removes stays in the audit log. The parent is not emailed."
        onCancel={() => { setOpen(false); go.reset(); }} onConfirm={(reason) => go.mutate(reason)} />
    </>
  );
}

const NO_FILTER: OnSiteFilter = { q: "", mode: "All", status: "All" };

/** Children still inside: filter by type, status, name or reference, and export what the filter shows (audited, with a reason). */
function NotYetCollected({ editionId, day, rows }: { editionId: string; day: string; rows: CheckinRow[] }) {
  const [f, setF] = useState<OnSiteFilter>(NO_FILTER);
  const [exporting, setExporting] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState<unknown>(null);
  const shown = filterOnSite(rows, f);
  const filtered = f.q.trim() !== "" || f.mode !== "All" || f.status !== "All";
  const lateCount = rows.filter((x) => x.status === "LatePickup").length;

  const exportCsv = async (reason: string) => {
    setExportBusy(true);
    setExportError(null);
    try {
      await download("admin/checkin/onsite/export", {
        editionId, day, reason, q: f.q.trim(), mode: f.mode === "All" ? undefined : f.mode, status: f.status === "All" ? undefined : f.status,
      });
      setExporting(false);
    } catch (e) { setExportError(e); }
    finally { setExportBusy(false); }
  };

  return (
    <div className="card">
      <div className="card-h row between" style={{ flexWrap: "wrap", gap: "var(--space-2)" }}>
        <h3>Not yet collected ({filtered ? `${shown.length} of ${rows.length}` : rows.length})</h3>
        <button className="btn btn-secondary" disabled={shown.length === 0} onClick={() => { setExportError(null); setExporting(true); }}>Export CSV…</button>
      </div>
      <div className="row" style={{ flexWrap: "wrap", gap: "var(--space-2)", marginBottom: "var(--space-3)" }}>
        <input className="input" type="search" style={{ maxWidth: 280 }} placeholder="Name or reference" aria-label="Search not yet collected"
          value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
        <div className="row" role="group" aria-label="Type">
          {(["All", "Day", "Camp"] as const).map((m) => (
            <button key={m} className={`btn btn-sm ${f.mode === m ? "btn-primary" : "btn-secondary"}`} aria-pressed={f.mode === m} onClick={() => setF({ ...f, mode: m })}>
              {m === "All" ? "All types" : m === "Day" ? "Walk-in" : "Camp"}</button>))}
        </div>
        <label className="sr" htmlFor="onsite-status">Status</label>
        <select id="onsite-status" className="select" style={{ maxWidth: 220 }} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as OnSiteFilter["status"] })}>
          <option value="All">All statuses</option>
          <option value="CheckedIn">Checked in / at camp</option>
          <option value="LatePickup">Late pick-up ({lateCount})</option>
        </select>
        {filtered && <button className="btn btn-sm btn-secondary" onClick={() => setF(NO_FILTER)}>Clear</button>}
      </div>
      {shown.length === 0 ? <Empty title={rows.length === 0 ? "Nobody on site" : "Nobody matches these filters"} /> : (
        <div className="tbl-wrap"><table>
          <thead><tr><th className="num">#</th><th>Child</th><th>Reference</th><th>Type</th><th>Status</th><th>In since</th></tr></thead>
          <tbody>{shown.map((x, i) => (
            <tr key={x.registrationId}><td className="num muted">{i + 1}</td><td><b>{x.name}</b></td><td className="mono">{x.reference}</td><td>{x.participationMode === "Camp" ? "Camp" : "Walk-in"}</td>
              <td><span className={`badge ${STATUS_BADGE[x.status]}`}>{statusLabel(x.participationMode, x.status)}</span></td><td>{clockTime(x.checkedInAt)}</td></tr>))}</tbody>
        </table></div>)}
      <ReasonDialog open={exporting} title="Export not yet collected" confirmLabel="Download CSV" busy={exportBusy} error={exportError}
        onCancel={() => setExporting(false)} onConfirm={(r) => void exportCsv(r)}
        description={<>Downloads the {shown.length} {shown.length === 1 ? "child" : "children"} shown{filtered ? " with these filters" : ""} for {dayLabel(day)}, including names and references. The export is recorded in the audit log.</>} />
    </div>
  );
}

function Summary({ editionId, day, onDay }: { editionId: string; day: string | null; onDay: (d: string) => void }) {
  const summary = useQuery({
    queryKey: ["checkin-summary", editionId, day],
    queryFn: () => api.get<CheckinSummary>("admin/checkin/summary", { editionId, day }),
    refetchInterval: 30_000,
  });
  const roster = useQuery({
    queryKey: ["checkin-roster", editionId, day, ""],
    queryFn: () => api.get<CheckinRoster>("admin/checkin/roster", { editionId, day }),
  });
  const s = summary.data;
  const r = roster.data;
  const kpi = (label: string, value: number, hint?: string) => (
    <div className="kpi"><div className="l">{label}</div><div className="v">{value}</div>{hint && <div className="s">{hint}</div>}</div>);

  return (
    <div className="stack-3">
      <ErrorAlert error={summary.error ?? roster.error} />
      {r && <DayPicker days={r.days} day={r.day} today={r.today} onDay={onDay} />}
      {summary.isLoading && <Loading what="Counting" />}
      {s && (
        <>
          <h2 className="sm">Walk-in children, {dayLabel(s.day)}</h2>
          <div className="grid g4">
            {kpi("Expected", s.walkIn.expected)}
            {kpi("Not arrived", s.walkIn.notArrived)}
            {kpi("On site", s.walkIn.onSite, s.walkIn.latePickup ? `${s.walkIn.latePickup} late pick-up` : undefined)}
            {kpi("Checked out", s.walkIn.checkedOut)}
          </div>
          <h2 className="sm">Campers</h2>
          <div className="grid g4">
            {kpi("Approved", s.camp.expected)}
            {kpi("Not arrived", s.camp.notArrived)}
            {kpi("At camp", s.camp.onSite)}
            {kpi("Left camp", s.camp.departed)}
          </div>
          <NotYetCollected editionId={editionId} day={s.day} rows={s.onSite} />
        </>)}
      {r && (
        <div className="card">
          <div className="card-h row between">
            <h3>Printed list for {dayLabel(r.day)}</h3>
            <button className="btn btn-secondary" onClick={() => window.print()}>Print</button>
          </div>
          <p className="sm muted">The paper fallback if the network is down: every child expected, with space to record times and who collected them.</p>
          <div className="tbl-wrap"><table>
            <thead><tr><th>Child</th><th>Reference</th><th>Type</th><th>Status now</th><th>In</th><th>Out</th><th>Collected by</th></tr></thead>
            <tbody>{r.rows.filter((x) => !x.blocked).map((x) => (
              <tr key={x.registrationId}><td><b>{x.name}</b>{x.hasHealthFlags ? " ⚑" : ""}</td><td className="mono">{x.reference}</td><td>{x.participationMode === "Camp" ? "Camp" : "Walk-in"}</td>
                <td>{statusLabel(x.participationMode, x.status)}</td><td>{clockTime(x.checkedInAt)}</td><td>{clockTime(x.checkedOutAt)}</td><td>{x.collectedBy ?? ""}</td></tr>))}</tbody>
          </table></div>
        </div>)}
    </div>
  );
}
