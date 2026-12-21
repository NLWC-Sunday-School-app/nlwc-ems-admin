import { Fragment, useEffect, useRef, useState } from "react";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ApiError, api, download } from "../lib/api";
import { CAMP_ROOMS, campRooms, checkinTrend, clockTime, dayLabel, type TrendBreakdown } from "../lib/checkin";
import { CAPABILITY_LABEL, MODE_LABEL, STAGES, STAGE_LABEL, formatDateRange, stageBadge } from "../lib/format";
import { useSession } from "../lib/session";
import type { AgeGenderCount, CampRoomList, CheckinSummary, CheckinTrends, Edition, ParticipationMode, RegistrationState, StaffDashboard } from "../lib/types";
import { Empty, ErrorAlert, Forbidden, Loading, ReasonDialog } from "../components/ui";

const COUNTED: { state: RegistrationState; label: string; hint: string }[] = [
  { state: "Draft", label: "Drafts", hint: "Started, not submitted" },
  { state: "Confirmed", label: "Confirmed", hint: "Complete" },
  { state: "Cancelled", label: "Cancelled", hint: "Slot released" },
];

export function Dashboard() {
  const { edition: summary, editionId, can, editions } = useSession();
  const canView = can("registrations:view");
  // The full edition (capabilities, timezone) needs config:view; other roles still get the header from the summary.
  const detail = useQuery({ queryKey: ["edition", editionId], enabled: !!editionId && can("config:view"), retry: false, queryFn: () => api.get<Edition>(`edition/${editionId}`) });
  const edition = detail.data;

  const counts = useQuery({
    queryKey: ["dashboard", editionId],
    enabled: !!editionId && canView,
    queryFn: () => api.get<StaffDashboard>("admin/registration/dashboard", { editionId }),
  });

  if (!summary) {
    return (
      <section>
        <div className="page-h"><div><h1>Dashboard</h1></div></div>
        {editions.length === 0
          ? <Empty title="No editions yet">{can("config:edit", false) ? <>Create the first edition under <Link to="/editions">Event editions</Link>.</> : "You have no editions yet."}</Empty>
          : <Empty title="Choose an edition">Use the switcher at the top.</Empty>}
      </section>
    );
  }
  if (!edition) {
    return (
      <section>
        <div className="page-h"><div><h1>{summary.name}</h1></div></div>
        {can("config:view") ? <p className="muted">Loading…</p> : <Forbidden need="config:view" />}
        {canView && <Counts counts={counts} />}
        {can("custody:act") && <CheckinPanel editionId={summary.id} />}
      </section>
    );
  }

  const stageIndex = edition.stage ? STAGES.indexOf(edition.stage) : -1;
  const enabled = edition.capabilities.filter((c) => c.enabled);

  return (
    <section>
      <div className="page-h">
        <div><h1>{edition.name}</h1><p>{formatDateRange(edition.startsOn, edition.endsOn)} · {edition.timezone}</p></div>
        <span className={`badge ${stageBadge(edition.stage)}`}>{edition.stage ? STAGE_LABEL[edition.stage] : "Unknown stage"}</span>
      </div>

      {!canView ? <Forbidden need="registrations:view" /> : <Counts counts={counts} />}
      {can("custody:act") && <CheckinPanel editionId={edition.id} />}

      <div className="grid g2" style={{ marginTop: "var(--space-4)" }}>
        <div className="card">
          <div className="card-h"><h3>Lifecycle</h3><Link to="/editions/$editionId" params={{ editionId: edition.id }} className="btn btn-secondary btn-sm">Manage</Link></div>
          <ol className="stepper">
            {STAGES.map((s, i) => <li key={s} className={i < stageIndex ? "done" : i === stageIndex ? "cur" : undefined}>{STAGE_LABEL[s]}</li>)}
          </ol>
        </div>
        <div className="card">
          <div className="card-h"><h3>Switched on for this edition</h3></div>
          {enabled.length === 0 ? <p className="muted sm">No capabilities are on. Turn them on under Event editions.</p>
            : <ul className="sm" style={{ margin: 0, paddingLeft: "1.1rem" }}>{enabled.map((c) => <li key={c.capability}>{CAPABILITY_LABEL[c.capability] ?? c.capability}</li>)}</ul>}
        </div>
      </div>
      <p className="xs muted" style={{ marginTop: "var(--space-4)" }}>
        Revenue and capacity figures appear here once those modules exist.
      </p>
    </section>
  );
}

const AGE_LABEL: Record<string, string> = { "under-3": "Under 3", "3-9": "3 to 9", "10-16": "10 to 16", "17+": "17 and over" };

function Counts({ counts }: { counts: UseQueryResult<StaffDashboard> }) {
  const d = counts.data;
  const value = (n: number | undefined) => (counts.isLoading ? "…" : counts.isError ? "—" : n ?? 0);
  return (
    <>
      <div className="grid g3" aria-label="Registrations by state">
        {COUNTED.map((c) => (
          <div className="kpi" key={c.state}>
            <div className="l">{c.label}</div>
            <div className="v">{value(d?.byState[c.state])}</div>
            <div className="s">{counts.isError ? "Could not load" : c.hint}</div>
          </div>
        ))}
      </div>
      {d && (
        <div className="grid g3" style={{ marginTop: "var(--space-4)" }}>
          <div className="card">
            <div className="card-h"><h3>Needs attention</h3></div>
            {d.needsAction === 0 && d.staleDrafts === 0 ? <p className="muted sm">Nothing is waiting on you.</p> : (
              <ul className="sm" style={{ margin: 0, paddingLeft: "1.1rem" }}>
                {d.needsAction > 0 && <li><b>{d.needsAction}</b> waiting on the family. <Link to="/registrations">Open the queue</Link></li>}
                {d.staleDrafts > 0 && <li><b>{d.staleDrafts}</b> {d.staleDrafts === 1 ? "draft" : "drafts"} untouched for over a week</li>}
              </ul>
            )}
          </div>
          <div className="card">
            <div className="card-h"><h3>How people attend</h3></div>
            <dl className="kv">{(Object.keys(MODE_LABEL) as ParticipationMode[]).map((m) => <Fragment key={m}><dt>{MODE_LABEL[m]}</dt><dd>{d.byMode[m] ?? 0}</dd></Fragment>)}</dl>
          </div>
          <div className="card">
            <div className="card-h"><h3>Age bands</h3></div>
            {Object.keys(d.byAgeBand).length === 0 ? <p className="muted sm">No registrations yet.</p> : (
              <dl className="kv">{Object.keys(AGE_LABEL).filter((b) => d.byAgeBand[b]).map((b) => <Fragment key={b}><dt>{AGE_LABEL[b]}</dt><dd>{d.byAgeBand[b]}</dd></Fragment>)}</dl>
            )}
          </div>
        </div>
      )}
      {d && <AgesByGender rows={d.byAgeAndGender ?? []} />}
      <p className="xs muted" style={{ marginTop: "var(--space-3)" }}>Cancelled, rejected and expired registrations are left out of the attendance and age counts. The age table also leaves out anyone with no gender on file.</p>
    </>
  );
}

/** Everyone 17 or older shares one row: the table is for counting children by age. */
const ADULT_FROM = 17;
type AgeView = ParticipationMode | "All";
const AGE_VIEWS: { key: AgeView; label: string }[] = [
  { key: "Camp", label: "Campers" }, { key: "Day", label: "Walk-in (day)" }, { key: "Online", label: "Online" }, { key: "All", label: "Everyone" },
];

function AgesByGender({ rows }: { rows: AgeGenderCount[] }) {
  const [view, setView] = useState<AgeView>("Camp");
  // Only people with a gender on file are counted, so every total is male plus female.
  const shown = rows.filter((r) => (view === "All" || r.mode === view) && (r.gender === "Male" || r.gender === "Female"));
  const byAge = new Map<number, { male: number; female: number }>();
  for (const r of shown) {
    const age = Math.min(r.age, ADULT_FROM);
    const cell = byAge.get(age) ?? { male: 0, female: 0 };
    if (r.gender === "Male") cell.male += r.count; else cell.female += r.count;
    byAge.set(age, cell);
  }
  const ages = [...byAge.keys()].sort((a, b) => a - b);
  const total = { male: 0, female: 0 };
  for (const c of byAge.values()) { total.male += c.male; total.female += c.female; }
  const cells = (c: { male: number; female: number }) => (
    <><td className="num">{c.male}</td><td className="num">{c.female}</td><td className="num"><b>{c.male + c.female}</b></td></>
  );

  return (
    <div className="card" style={{ marginTop: "var(--space-4)" }}>
      <div className="card-h"><h3>Ages and gender</h3></div>
      <div className="tabs" role="tablist" aria-label="Who to count">
        {AGE_VIEWS.map((v) => (
          <a key={v.key} role="tab" href={`#ages-${v.key}`} className={view === v.key ? "on" : ""} aria-selected={view === v.key}
            onClick={(e) => { e.preventDefault(); setView(v.key); }}>{v.label}</a>))}
      </div>
      {ages.length === 0 ? <p className="muted sm" style={{ marginTop: "var(--space-3)" }}>Nobody to count here yet.</p> : (
        <div className="tbl-wrap" style={{ marginTop: "var(--space-3)" }}><table>
          <thead><tr><th>Age at the event</th><th className="num">Male</th><th className="num">Female</th><th className="num">Total</th></tr></thead>
          <tbody>
            {ages.map((a) => <tr key={a}><td>{a >= ADULT_FROM ? `${ADULT_FROM} and over` : a}</td>{cells(byAge.get(a)!)}</tr>)}
            <tr><td><b>All ages</b></td>{cells(total)}</tr>
          </tbody>
        </table></div>
      )}
    </div>
  );
}

/** Today's gate figures and the day-by-day trend. Hidden when child check-in is off for the edition. */
function CheckinPanel({ editionId }: { editionId: string }) {
  const off = (e: unknown) => e instanceof ApiError && e.code === "checkin_off";
  const today = useQuery({
    queryKey: ["checkin-summary", editionId, null], retry: false, refetchInterval: 60_000,
    queryFn: () => api.get<CheckinSummary>("admin/checkin/summary", { editionId }),
  });
  const trends = useQuery({
    queryKey: ["checkin-trends", editionId], retry: false, refetchInterval: 60_000,
    queryFn: () => api.get<CheckinTrends>("admin/checkin/trends", { editionId }),
  });
  if (off(today.error) || off(trends.error)) return null;
  const s = today.data;
  const kpi = (label: string, value: number | string, hint?: string) => (
    <div className="kpi"><div className="l">{label}</div><div className="v">{value}</div>{hint && <div className="s">{hint}</div>}</div>);

  return (
    <>
      <div className="row between" style={{ marginTop: "var(--space-5)", alignItems: "baseline" }}>
        <h2 style={{ margin: 0 }}>Check-in{s ? `, ${dayLabel(s.day)}` : ""}</h2>
        <Link to="/checkin" className="btn btn-secondary btn-sm">Open check-in</Link>
      </div>
      {(today.isError || trends.isError) && <p className="muted sm">Could not load the check-in figures.</p>}
      {s && (
        <>
          <h3 className="sm" style={{ marginTop: "var(--space-3)" }}>Walk-in children today</h3>
          <div className="grid g4">
            {kpi("Checked in", s.walkIn.onSite + s.walkIn.checkedOut, `of ${s.walkIn.expected} expected`)}
            {kpi("On site now", s.walkIn.onSite, s.walkIn.latePickup ? `${s.walkIn.latePickup} late pick-up` : undefined)}
            {kpi("Collected", s.walkIn.checkedOut)}
            {kpi("Not arrived", s.walkIn.notArrived)}
          </div>
          <h3 className="sm" style={{ marginTop: "var(--space-3)" }}>Campers</h3>
          <div className="grid g4">
            {kpi("At camp now", s.camp.onSite, `of ${s.camp.expected} approved`)}
            {kpi("Arrived", s.camp.onSite + s.camp.departed)}
            {kpi("Left camp", s.camp.departed)}
            {kpi("Not arrived", s.camp.notArrived)}
          </div>
        </>
      )}
      {trends.data && <CampRooms trends={trends.data} editionId={editionId} />}
      {trends.data && <CheckinTrend trends={trends.data} />}
    </>
  );
}

const BREAKDOWNS: { key: TrendBreakdown; label: string }[] = [{ key: "None", label: "Total" }, { key: "Gender", label: "By gender" }, { key: "Age", label: "By age group" }];

function CheckinTrend({ trends }: { trends: CheckinTrends }) {
  const [mode, setMode] = useState<"Day" | "Camp">("Day");
  const [by, setBy] = useState<TrendBreakdown>("None");
  const { groups, lines, total } = checkinTrend(trends, mode, by);
  const max = Math.max(1, ...lines.map((l) => l.main));
  const mainLabel = mode === "Day" ? "Checked in" : "At camp (end of day)";

  return (
    <div className="card" style={{ marginTop: "var(--space-4)" }}>
      <div className="card-h"><h3>Check-in by day</h3></div>
      <div className="row between" style={{ flexWrap: "wrap", gap: "var(--space-2)" }}>
        <div className="tabs" role="tablist" aria-label="Who to count">
          {(["Day", "Camp"] as const).map((m) => (
            <a key={m} role="tab" href={`#checkin-${m}`} className={mode === m ? "on" : ""} aria-selected={mode === m}
              onClick={(e) => { e.preventDefault(); setMode(m); }}>{m === "Day" ? "Walk-in (day)" : "Campers"}</a>))}
        </div>
        <div className="seg" role="group" aria-label="Split by">
          {BREAKDOWNS.map((b) => <button key={b.key} className={by === b.key ? "on" : ""} aria-pressed={by === b.key} onClick={() => setBy(b.key)}>{b.label}</button>)}
        </div>
      </div>
      <div className="tbl-wrap" style={{ marginTop: "var(--space-3)" }}><table>
        <thead><tr>
          <th>Day</th>
          {groups.map((g) => <th key={g.key} className="num">{g.label}</th>)}
          <th className="num">{mainLabel}</th>
          <th aria-hidden="true" style={{ width: "28%" }}></th>
          {mode === "Day" ? <><th className="num">Collected</th><th className="num">Late pick-up</th></> : <><th className="num">Arrived</th><th className="num">Left</th></>}
        </tr></thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.day} className={l.future ? "muted" : undefined}>
              <td>{dayLabel(l.day)}{l.day === trends.today ? " (today)" : ""}</td>
              {l.future ? <td colSpan={groups.length + 4} className="muted sm">Not yet</td> : (
                <>
                  {groups.map((g) => <td key={g.key} className="num">{l.groups[g.key]}</td>)}
                  <td className="num"><b>{l.main}</b></td>
                  <td aria-hidden="true"><div style={{ height: 10, borderRadius: 5, background: "var(--primary)", width: `${(l.main / max) * 100}%`, minWidth: l.main ? 4 : 0 }} /></td>
                  {mode === "Day" ? <><td className="num">{l.left}</td><td className="num">{l.late}</td></> : <><td className="num">{l.arrived}</td><td className="num">{l.left}</td></>}
                </>)}
            </tr>))}
          <tr>
            <td><b>{mode === "Day" ? "All days" : "Now"}</b></td>
            {groups.map((g) => <td key={g.key} className="num"><b>{total.groups[g.key]}</b></td>)}
            <td className="num"><b>{total.main}</b></td>
            <td></td>
            {mode === "Day" ? <><td className="num"><b>{total.left}</b></td><td className="num"><b>{total.late}</b></td></> : <><td className="num"><b>{total.arrived}</b></td><td className="num"><b>{total.left}</b></td></>}
          </tr>
        </tbody>
      </table></div>
      <p className="xs muted" style={{ marginTop: "var(--space-2)" }}>
        {mode === "Day" ? "Each day counts the walk-in children checked in that day; All days adds them up, so a child who came three times counts three times."
          : "At camp counts campers who had arrived and not yet left by the end of each day; today's figure is right now."}
        {by === "Gender" ? " The gender split leaves out anyone with no gender on file." : ""}
      </p>
    </div>
  );
}

/** Who is in each camp room: four rooms a side, by age. "Now", or as it stood at the end of an earlier event day. */
function CampRooms({ trends, editionId }: { trends: CheckinTrends; editionId: string }) {
  const [at, setAt] = useState<"now" | string>("now");
  const [open, setOpen] = useState<{ gender: "Male" | "Female"; room: number } | null>(null);
  const earlier = trends.days.filter((d) => d < trends.today);
  const { sides, total, unplaced } = campRooms(trends.campers, at);
  const max = Math.max(1, ...sides.flatMap((s) => s.rooms.map((r) => r.inRoom)));
  const when = at === "now" ? "now" : `at the end of ${dayLabel(at)}`;
  const sideName = (g: "Male" | "Female") => (g === "Male" ? "Boys' side (male)" : "Girls' side (female)");

  return (
    <div className="card" style={{ marginTop: "var(--space-4)" }}>
      <div className="card-h row between" style={{ flexWrap: "wrap", gap: "var(--space-2)" }}>
        <h3>Camp rooms</h3>
        <div className="row" style={{ flexWrap: "wrap", gap: 6 }} role="group" aria-label="When">
          <button className={`chip${at === "now" ? " on" : ""}`} aria-pressed={at === "now"} onClick={() => setAt("now")}>Now</button>
          {earlier.map((d) => <button key={d} className={`chip${at === d ? " on" : ""}`} aria-pressed={at === d} onClick={() => setAt(d)}>End of {dayLabel(d)}</button>)}
        </div>
      </div>
      <p className="sm muted" style={{ marginTop: 0 }}>
        <b>{total.inRoom}</b> of {total.approved} approved campers in their rooms {when}. Rooms are by age at the event.
      </p>

      <div className="grid g2">
        {sides.map((side) => {
          const busiest = Math.max(...side.rooms.map((r) => r.inRoom));
          return (
            <div key={side.gender} className="kpi" style={{ padding: "var(--space-3)" }}>
              <div className="row between" style={{ alignItems: "baseline" }}>
                <b>{sideName(side.gender)}</b>
                <span className="sm"><b>{side.total.inRoom}</b> <span className="muted">in rooms · {side.total.approved} approved</span></span>
              </div>
              <div className="tbl-wrap" style={{ marginTop: "var(--space-2)" }}><table>
                <thead><tr><th>Room (ages)</th><th className="num">In room</th><th aria-hidden="true" style={{ width: "30%" }}></th>
                  <th className="num">Approved</th><th className="num">Not arrived</th><th className="num">Left</th><th aria-label="Occupants"></th></tr></thead>
                <tbody>
                  {side.rooms.map((r, i) => (
                    <tr key={r.room}>
                      <td>Room {i + 1} <span className="muted">({r.label})</span>{busiest > 0 && r.inRoom === busiest && <> <span className="badge b-warn">Fullest</span></>}</td>
                      <td className="num"><b>{r.inRoom}</b></td>
                      <td aria-hidden="true"><div style={{ height: 10, borderRadius: 5, background: "var(--primary)", width: `${(r.inRoom / max) * 100}%`, minWidth: r.inRoom ? 4 : 0 }} /></td>
                      <td className="num">{r.approved}</td><td className="num">{r.notArrived}</td><td className="num">{r.left}</td>
                      <td><button className="btn btn-secondary btn-sm" disabled={r.approved === 0} onClick={() => setOpen({ gender: side.gender, room: r.room })}
                        aria-label={`View occupants of ${side.gender === "Male" ? "boys'" : "girls'"} room ${r.room}`}>View</button></td>
                    </tr>))}
                  <tr><td><b>Side total</b></td><td className="num"><b>{side.total.inRoom}</b></td><td></td>
                    <td className="num"><b>{side.total.approved}</b></td><td className="num"><b>{side.total.notArrived}</b></td><td className="num"><b>{side.total.left}</b></td><td></td></tr>
                </tbody>
              </table></div>
            </div>);
        })}
      </div>

      <div className="tbl-wrap" style={{ marginTop: "var(--space-3)" }}><table>
        <caption className="sm muted" style={{ textAlign: "left", captionSide: "top", paddingBottom: 6 }}>Boys and girls in each age room {when}</caption>
        <thead><tr><th>Ages</th><th className="num">Male</th><th className="num">Female</th><th className="num">Total</th><th className="num">Approved</th></tr></thead>
        <tbody>
          {CAMP_ROOMS.map((room, i) => {
            const [m, f] = sides.map((s) => s.rooms[i]);
            return <tr key={room.room}><td>{room.label}</td><td className="num">{m.inRoom}</td><td className="num">{f.inRoom}</td>
              <td className="num"><b>{m.inRoom + f.inRoom}</b></td><td className="num">{m.approved + f.approved}</td></tr>;
          })}
          <tr><td><b>All rooms</b></td>{sides.map((s) => <td key={s.gender} className="num"><b>{s.total.inRoom}</b></td>)}
            <td className="num"><b>{total.inRoom}</b></td><td className="num"><b>{total.approved}</b></td></tr>
        </tbody>
      </table></div>

      {unplaced.approved > 0 && (
        <div className="alert warn" role="status" style={{ marginTop: "var(--space-3)" }}>
          <div>{unplaced.approved} approved {unplaced.approved === 1 ? "camper has" : "campers have"} no gender or date of birth on file, so they are in no room
            ({unplaced.inRoom} at camp {when}). Add the missing details from People to place them.</div>
        </div>)}
      {open && <RoomOccupants editionId={editionId} gender={open.gender} room={open.room} at={at} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** "Mon 21 Dec, 8:42am" in the browser's time, like the gate's clock times. */
const stamp = (iso: string | null) => iso
  ? `${new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}, ${clockTime(iso)}` : "";

const OCCUPANT_STATUS: Record<"InRoom" | "NotArrived" | "Left", { label: string; badge: string }> = {
  InRoom: { label: "In room", badge: "b-ok" }, NotArrived: { label: "Not arrived", badge: "b-neutral" }, Left: { label: "Left camp", badge: "b-info" },
};

/** The campers of one room in a modal: who is in it (or everyone it is for), searchable, and exportable as an audited CSV. */
function RoomOccupants({ editionId, gender, room, at, onClose }: { editionId: string; gender: "Male" | "Female"; room: number; at: "now" | string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal?.(); }, []);
  const day = at === "now" ? null : at;
  const list = useQuery({
    queryKey: ["camp-room", editionId, gender, room, day],
    queryFn: () => api.get<CampRoomList>("admin/checkin/rooms", { editionId, gender, room, at: day }),
  });
  const [show, setShow] = useState<"InRoom" | "All">("InRoom");
  const [text, setText] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState<unknown>(null);

  const rows = list.data?.rows ?? [];
  const inRoom = rows.filter((r) => r.status === "InRoom").length;
  const needle = text.trim().toLowerCase();
  const shown = rows.filter((r) => (show === "All" || r.status === "InRoom")
    && (!needle || `${r.name} ${r.reference} ${r.parentName ?? ""}`.toLowerCase().includes(needle)));
  const flags = rows.some((r) => r.hasHealthFlags !== null);
  const roomName = `${gender === "Male" ? "Boys'" : "Girls'"} room ${room} (${CAMP_ROOMS[room - 1].label})`;
  const when = day ? `at the end of ${dayLabel(day)}` : "now";

  const exportCsv = async (reason: string) => {
    setExportBusy(true);
    setExportError(null);
    try {
      await download("admin/checkin/rooms/export", { editionId, gender, room, at: day, inRoomOnly: show === "InRoom", reason });
      setExporting(false);
    } catch (e) { setExportError(e); }
    finally { setExportBusy(false); }
  };

  return (
    <dialog ref={ref} className="dlg" style={{ width: "min(1040px, calc(100% - 32px))" }} aria-labelledby="room-occupants-title"
      onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div style={{ display: "grid", gap: "var(--space-3)" }}>
        <div className="row between" style={{ alignItems: "baseline", flexWrap: "wrap", gap: "var(--space-2)" }}>
          <h2 id="room-occupants-title" style={{ margin: 0 }}>{roomName}</h2>
          <span className="sm muted">{list.data ? <><b>{inRoom}</b> in the room {when} · {rows.length} approved</> : null}</span>
        </div>
        <div className="row between" style={{ flexWrap: "wrap", gap: "var(--space-2)" }}>
          <div className="seg" role="group" aria-label="Show">
            <button className={show === "InRoom" ? "on" : ""} aria-pressed={show === "InRoom"} onClick={() => setShow("InRoom")}>In the room ({inRoom})</button>
            <button className={show === "All" ? "on" : ""} aria-pressed={show === "All"} onClick={() => setShow("All")}>Everyone for this room ({rows.length})</button>
          </div>
          <input className="input" style={{ maxWidth: 280 }} type="search" placeholder="Name, reference or parent" aria-label="Search this room"
            value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <ErrorAlert error={list.error} />
        {list.isLoading && <Loading what="Loading the room" />}
        {list.data && (shown.length === 0 ? <Empty title={needle ? "Nobody matches" : show === "InRoom" ? `Nobody is in this room ${when}` : "No campers for this room"} /> : (
          <div className="tbl-wrap" style={{ maxHeight: "60vh", overflow: "auto" }}><table>
            <thead><tr><th className="num">#</th><th>Name</th><th>Reference</th><th className="num">Age</th><th>Status</th><th>Arrived</th><th>Left</th><th>Parent or guardian</th>{flags && <th>Health</th>}</tr></thead>
            <tbody>{shown.map((r, i) => (
              <tr key={r.registrationId}>
                <td className="num muted">{i + 1}</td><td><b>{r.name}</b></td><td className="mono">{r.reference}</td><td className="num">{r.age ?? ""}</td>
                <td><span className={`badge ${OCCUPANT_STATUS[r.status].badge}`}>{OCCUPANT_STATUS[r.status].label}</span></td>
                <td className="sm">{stamp(r.checkedInAt)}</td>
                <td className="sm">{stamp(r.checkedOutAt)}</td>
                <td>{r.parentName ?? ""}</td>
                {flags && <td>{r.hasHealthFlags ? <span className="badge b-warn">⚑ Flag</span> : ""}</td>}
              </tr>))}</tbody>
          </table></div>))}
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button className="btn btn-secondary" onClick={() => { setExportError(null); setExporting(true); }} disabled={!list.data || (show === "InRoom" ? inRoom === 0 : rows.length === 0)}>Export CSV…</button>
          <button className="btn btn-primary" onClick={onClose}>Close</button>
        </div>
      </div>
      <ReasonDialog open={exporting} title={`Export ${roomName}`} confirmLabel="Download CSV" busy={exportBusy} error={exportError}
        onCancel={() => setExporting(false)} onConfirm={(r) => void exportCsv(r)}
        description={<>Downloads {show === "InRoom" ? `the ${inRoom} ${inRoom === 1 ? "camper" : "campers"} in the room ${when}` : `all ${rows.length} campers for this room, with where each one is ${when}`}, including names and parents' names. The export is recorded in the audit log.</>} />
    </dialog>
  );
}
