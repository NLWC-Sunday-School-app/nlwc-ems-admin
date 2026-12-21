import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "../lib/api";
import { MODE_LABEL, STATE_BADGE } from "../lib/format";
import { useSession } from "../lib/session";
import type { DuplicatePair, Gender, MergeResult, Pager, PersonDetail, PersonSummary } from "../lib/types";
import { Empty, ErrorAlert, Forbidden, Loading, Pager as PagerBar, ReasonDialog } from "../components/ui";

const PAGE = 25;

function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => { const id = setTimeout(() => setV(value), ms); return () => clearTimeout(id); }, [value, ms]);
  return v;
}

const where = (p: PersonSummary) => [p.city, p.country].filter(Boolean).join(", ") || "—";

export function PeoplePage() {
  const { can } = useSession();
  const canView = can("people:view", false);
  const canEdit = can("people:edit", false);
  const canMerge = can("people:merge", false);
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const search = useDebounced(text.trim());
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [dismissing, setDismissing] = useState<DuplicatePair | null>(null);
  const [merging, setMerging] = useState<DuplicatePair | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => { setPage(0); }, [search]);

  const list = useQuery({
    queryKey: ["people", search, page], enabled: canView, placeholderData: (prev) => prev,
    queryFn: () => api.get<Pager<PersonSummary>>("admin/person", { q: search, page, max: PAGE }),
  });
  const dupes = useQuery({ queryKey: ["people-duplicates"], enabled: canView, queryFn: () => api.get<DuplicatePair[]>("admin/person/duplicates") });

  if (!canView) return <section><div className="page-h"><div><h1>People</h1></div></div><Forbidden need="people:view" /></section>;

  const dismiss = async (reason: string) => {
    if (!dismissing) return;
    setBusy(true); setError(null);
    try {
      await api.post("admin/person/duplicates/dismiss", { personAId: dismissing.a.id, personBId: dismissing.b.id, reason });
      setDismissing(null);
      await qc.invalidateQueries({ queryKey: ["people-duplicates"] });
    } catch (e) { setError(e); } finally { setBusy(false); }
  };

  const rows = list.data?.data ?? [];
  const pairs = dupes.data ?? [];

  return (
    <section>
      <div className="page-h"><div><h1>People</h1><p>Everyone with an account or a dependant record. Contact details and health answers are not shown here.</p></div></div>

      {pairs.length > 0 && (
        <div className="card" style={{ marginBottom: "var(--space-4)" }}>
          <div className="card-h"><h3>Possible duplicates</h3><span className="badge b-warn">{pairs.length}</span></div>
          <p className="sm muted">Same date of birth and family name, and a matching first name. Nothing is merged automatically: if they are different people, say so and the pair stops appearing.{canMerge && " If they are the same person, merge them into one record."}</p>
          <ul className="stack-3" style={{ listStyle: "none", padding: 0, margin: "var(--space-3) 0 0" }}>
            {pairs.map((p) => (
              <li key={`${p.a.id}-${p.b.id}`} className="row between" style={{ gap: "var(--space-3)", flexWrap: "wrap" }}>
                <span className="sm">
                  <button className="link-btn" onClick={() => setOpenId(p.a.id)}>{p.a.givenName} {p.a.familyName}</button> and{" "}
                  <button className="link-btn" onClick={() => setOpenId(p.b.id)}>{p.b.givenName} {p.b.familyName}</button>
                  <span className="muted"> · born {p.a.dateOfBirth}</span>
                </span>
                <span className="row" style={{ gap: "var(--space-2)" }}>
                  {canMerge && <button className="btn btn-secondary btn-sm" onClick={() => setMerging(p)}>Same person…</button>}
                  {canEdit && <button className="btn btn-secondary btn-sm" onClick={() => { setError(null); setDismissing(p); }}>Not the same person…</button>}
                </span>
              </li>))}
          </ul>
        </div>
      )}

      <div className="card flush">
        <div className="toolbar">
          <label className="sr" htmlFor="people-search">Search people</label>
          <input id="people-search" className="input" type="search" placeholder="Search by name" value={text} onChange={(e) => setText(e.target.value)} style={{ maxWidth: 280 }} />
          {list.isFetching && <span className="muted xs" role="status">Refreshing…</span>}
          {list.data && <span className="xs muted" style={{ marginLeft: "auto" }}>{list.data.count} {list.data.count === 1 ? "person" : "people"}</span>}
        </div>
        {list.error ? <div style={{ padding: "var(--space-4)" }}><ErrorAlert error={list.error} /></div> : list.isLoading ? <div style={{ padding: "var(--space-4)" }}><Loading what="Loading people" /></div> : rows.length === 0 ? (
          <Empty title="No people found">{search ? "Nobody matches that name." : "Nobody has signed up yet."}</Empty>
        ) : (
          <div className="tbl-wrap"><table>
            <thead><tr><th className="num">S/N</th><th>Name</th><th>Born</th><th>Location</th><th>Registrations</th></tr></thead>
            <tbody>{rows.map((p, i) => (
              <tr key={p.id} className="clickable" tabIndex={0} onClick={() => setOpenId(p.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpenId(p.id); } }} aria-label={`Open ${p.givenName} ${p.familyName}`}>
                <td className="num muted">{page * PAGE + i + 1}</td><td><b>{p.givenName} {p.familyName}</b></td><td>{p.dateOfBirth ?? "—"}</td><td>{where(p)}</td><td>{p.registrations}</td>
              </tr>))}</tbody></table></div>
        )}
        <PagerBar page={page} max={PAGE} count={list.data?.count ?? 0} onPage={setPage} />
      </div>

      {merging && <MergeDialog key={`${merging.a.id}-${merging.b.id}`} pair={merging} onClose={() => setMerging(null)}
        onMerged={(survivorId) => { setMerging(null); setOpenId(survivorId); }} />}
      {openId && <PersonDrawer key={openId} id={openId} canEdit={canEdit} onOpen={setOpenId} onClose={() => setOpenId(null)} />}
      <ReasonDialog open={!!dismissing} title="Not the same person?" confirmLabel="Mark as different" busy={busy} error={error}
        onCancel={() => setDismissing(null)} onConfirm={(r) => void dismiss(r)}
        description={dismissing && <>{dismissing.a.givenName} {dismissing.a.familyName} and {dismissing.b.givenName} {dismissing.b.familyName} will no longer be offered as a possible duplicate. Nothing is changed on either record.</>} />
    </section>
  );
}

function PersonDrawer({ id, canEdit, onOpen, onClose }: { id: string; canEdit: boolean; onOpen: (id: string) => void; onClose: () => void }) {
  const qc = useQueryClient();
  const detail = useQuery({ queryKey: ["person", id], queryFn: () => api.get<PersonDetail>(`admin/person/${id}`) });
  const [mode, setMode] = useState<"pair" | "unpair" | null>(null);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const query = useDebounced(find.trim());
  const [chosen, setChosen] = useState<PersonSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const candidates = useQuery({
    queryKey: ["people-find", query], enabled: mode === "pair" && query.length >= 2,
    queryFn: () => api.get<Pager<PersonSummary>>("admin/person", { q: query, max: 6 }),
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !mode && !editing) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, mode, editing]);

  const d = detail.data;
  const spouse = d?.relations.find((r) => r.relation === "Spouse");

  const close = () => { setMode(null); setFind(""); setChosen(null); setError(null); };
  const run = async (reason: string) => {
    if (mode === "pair" && !chosen) { setError(new ApiError(400, null, "Pick the spouse from the list first.")); return; }
    setBusy(true); setError(null);
    try {
      if (mode === "pair" && chosen) await api.post(`admin/person/${id}/spouse`, { spousePersonId: chosen.id, reason });
      else if (mode === "unpair") await api.post(`admin/person/${id}/spouse/remove`, { reason });
      const other = mode === "pair" ? chosen?.id : spouse?.personId;
      close();
      await Promise.all([qc.invalidateQueries({ queryKey: ["person", id] }), other ? qc.invalidateQueries({ queryKey: ["person", other] }) : Promise.resolve()]);
    } catch (e) { setError(e); } finally { setBusy(false); }
  };

  return (
    <aside className="drawer on" role="dialog" aria-modal="false" aria-labelledby="person-h" style={{ overflow: "auto", padding: "var(--space-5)" }}>
      <div className="row between"><h2 id="person-h">{d ? `${d.person.givenName} ${d.person.familyName}` : "Person"}</h2><button className="btn btn-secondary btn-sm" onClick={onClose} autoFocus>Close</button></div>
      {detail.error ? <ErrorAlert error={detail.error} /> : !d ? <Loading what="Loading person" /> : (
        <div className="stack-4" style={{ marginTop: "var(--space-4)" }}>
          {d.mergedInto && (
            <div className="alert info" role="status">
              This record was merged into <button className="link-btn" onClick={() => onOpen(d.mergedInto!.personId)}>{d.mergedInto.name}</button>. Everything it held is on that record now.
            </div>)}
          {saved && <div className="alert ok" role="status"><div><b>Details saved.</b>{saved}</div></div>}
          <dl className="kv">
            {d.middleName && <><dt>Middle name</dt><dd>{d.middleName}</dd></>}
            <dt>Born</dt><dd>{d.person.dateOfBirth ?? "—"}</dd>
            <dt>Gender</dt><dd>{d.gender ?? "—"}</dd>
            <dt>{d.hasAccount ? "Sign-in email" : "Email"}</dt>
            <dd>{d.email ?? "—"}{d.email && !d.emailVerified && <span className="badge b-neutral" style={{ marginLeft: 6 }}>Not confirmed</span>}</dd>
            <dt>Phone</dt><dd>{d.phone ?? "—"}</dd>
            <dt>Location</dt><dd>{where(d.person)}</dd>
          </dl>
          {canEdit && !d.mergedInto && <p><button className="btn btn-secondary btn-sm" onClick={() => { setSaved(null); setEditing(true); }}>Edit details…</button></p>}
          <section aria-labelledby="p-family"><h3 id="p-family" className="sm">Family</h3>
            {d.relations.length === 0 ? <p className="sm muted">No relatives on record.</p> : (
              <ul className="sm" style={{ margin: 0, paddingLeft: "1.1rem" }}>{d.relations.map((r) => (
                <li key={`${r.relation}-${r.personId}`}><span className="muted">{r.relation}: </span><button className="link-btn" onClick={() => onOpen(r.personId)}>{r.name}</button></li>))}</ul>)}
            {canEdit && !d.mergedInto && (spouse
              ? <p style={{ marginTop: "var(--space-2)" }}><button className="btn btn-secondary btn-sm" onClick={() => { setError(null); setMode("unpair"); }}>Remove spouse link…</button></p>
              : <p style={{ marginTop: "var(--space-2)" }}><button className="btn btn-secondary btn-sm" onClick={() => { setError(null); setMode("pair"); }}>Pair with a spouse…</button></p>)}
          </section>
          <section aria-labelledby="p-regs"><h3 id="p-regs" className="sm">Registrations</h3>
            {d.registrations.length === 0 ? <p className="sm muted">None yet.</p> : (
              <ul className="sm" style={{ margin: 0, paddingLeft: "1.1rem" }}>{d.registrations.map((r) => (
                <li key={r.id}><span className="mono">{r.reference}</span> · {r.editionName} · {MODE_LABEL[r.mode]} <span className={`badge ${STATE_BADGE[r.state]}`}>{r.state}</span></li>))}</ul>)}
          </section>
        </div>
      )}

      {d && editing && (
        <EditPersonDialog detail={d} onCancel={() => setEditing(false)}
          onSaved={async (message) => {
            setEditing(false); setSaved(message ?? "");
            await Promise.all([qc.invalidateQueries({ queryKey: ["person", id] }), qc.invalidateQueries({ queryKey: ["people"] })]);
          }} />)}

      <ReasonDialog open={mode !== null} title={mode === "pair" ? "Pair with a spouse" : "Remove spouse link"} confirmLabel={mode === "pair" ? "Pair spouses" : "Remove link"}
        danger={mode === "unpair"} busy={busy} error={error} onCancel={close} onConfirm={(r) => void run(r)}
        description={mode === "pair" ? <>Both people must be adults and not already paired. For example, say you saw the marriage certificate.</> : <>{d?.person.givenName} and {spouse?.name} will no longer be recorded as spouses.</>}>
        {mode === "pair" && (
          <div className="field">
            <label htmlFor="spouse-find">Find the spouse</label>
            <input id="spouse-find" className="input" type="search" value={find} onChange={(e) => { setFind(e.target.value); setChosen(null); }} placeholder="Type at least two letters of their name" />
            {chosen ? <p className="sm" role="status">Pairing with <b>{chosen.givenName} {chosen.familyName}</b> (born {chosen.dateOfBirth ?? "unknown"})</p> : (
              <ul className="sm" style={{ listStyle: "none", padding: 0, margin: "var(--space-2) 0 0" }}>
                {(candidates.data?.data ?? []).filter((p) => p.id !== id).map((p) => (
                  <li key={p.id}><button type="button" className="link-btn" onClick={() => setChosen(p)}>{p.givenName} {p.familyName}</button> <span className="muted">· born {p.dateOfBirth ?? "unknown"} · {where(p)}</span></li>))}
              </ul>)}
          </div>
        )}
      </ReasonDialog>
    </aside>
  );
}

/** Staff correct someone's details. The email of someone with an account is their sign-in name: changing it tells both addresses,
 * and only a Super Admin may change a staff member's. Every save needs a reason for the audit log. */
function EditPersonDialog({ detail, onCancel, onSaved }: { detail: PersonDetail; onCancel: () => void; onSaved: (message: string | null) => void }) {
  const { can } = useSession();
  const p = detail.person;
  const [f, setF] = useState({
    givenName: p.givenName, middleName: detail.middleName ?? "", familyName: p.familyName, dateOfBirth: p.dateOfBirth ?? "",
    gender: (detail.gender ?? "") as Gender | "", email: detail.email ?? "", phone: detail.phone ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));
  const emailLocked = detail.isStaff && !can("staff:edit", false);
  const emailChanged = f.email.trim().toLowerCase() !== (detail.email ?? "").toLowerCase();

  const save = async (reason: string) => {
    setBusy(true); setError(null);
    try {
      const r = await api.put<{ emailMessage: string | null }>(`admin/person/${p.id}`, {
        givenName: f.givenName, middleName: f.middleName || null, familyName: f.familyName, dateOfBirth: f.dateOfBirth || null,
        gender: f.gender || null, email: f.email.trim() || null, phone: f.phone.trim() || null, reason,
      });
      onSaved(r?.emailMessage ?? null);
    } catch (e) { setError(e); } finally { setBusy(false); }
  };

  return (
    <ReasonDialog open wide title={`Edit ${p.givenName} ${p.familyName}`} confirmLabel="Save details" busy={busy} error={error} onCancel={onCancel} onConfirm={(r) => void save(r)}
      description={detail.hasAccount
        ? <>{p.givenName} signs in with their email. If you change it, they sign in with the new address from then on, and both addresses are told.</>
        : <>{p.givenName} has no sign-in account. The email is used for confirmations.</>}>
      <div className="form-grid">
        <div className="field"><label htmlFor="ep-gn">First name</label><input id="ep-gn" className="input" required maxLength={100} value={f.givenName} onChange={(e) => set({ givenName: e.target.value })} /></div>
        <div className="field"><label htmlFor="ep-mn">Middle name (optional)</label><input id="ep-mn" className="input" maxLength={100} value={f.middleName} onChange={(e) => set({ middleName: e.target.value })} /></div>
        <div className="field"><label htmlFor="ep-fn">Family name</label><input id="ep-fn" className="input" required maxLength={100} value={f.familyName} onChange={(e) => set({ familyName: e.target.value })} /></div>
        <div className="field"><label htmlFor="ep-dob">Date of birth</label><input id="ep-dob" className="input" type="date" required={!!p.dateOfBirth} value={f.dateOfBirth} onChange={(e) => set({ dateOfBirth: e.target.value })} /></div>
        <div className="field"><label htmlFor="ep-g">Gender</label>
          <select id="ep-g" className="select" value={f.gender} onChange={(e) => set({ gender: e.target.value as Gender | "" })}>
            <option value="">Not given</option><option value="Male">Male</option><option value="Female">Female</option>
          </select></div>
        <div className="field"><label htmlFor="ep-em">{detail.hasAccount ? "Sign-in email" : "Email (optional)"}</label>
          <input id="ep-em" className="input" type="email" maxLength={254} required={detail.hasAccount} disabled={emailLocked} value={f.email} onChange={(e) => set({ email: e.target.value })} />
          {emailLocked && <span className="xs muted">{p.givenName} holds a staff role, so only a Super Admin can change their sign-in email.</span>}
          {!emailLocked && detail.hasAccount && emailChanged && <span className="xs muted">They will sign in with this address from now on.</span>}</div>
        <div className="field"><label htmlFor="ep-ph">Phone (optional)</label><input id="ep-ph" className="input" type="tel" maxLength={30} value={f.phone} onChange={(e) => set({ phone: e.target.value })} /></div>
      </div>
    </ReasonDialog>
  );
}

/** Side by side, so staff can see what each record holds before choosing the one to keep. */
function MergeDialog({ pair, onClose, onMerged }: { pair: DuplicatePair; onClose: () => void; onMerged: (survivorId: string) => void }) {
  const qc = useQueryClient();
  const a = useQuery({ queryKey: ["person", pair.a.id], queryFn: () => api.get<PersonDetail>(`admin/person/${pair.a.id}`) });
  const b = useQuery({ queryKey: ["person", pair.b.id], queryFn: () => api.get<PersonDetail>(`admin/person/${pair.b.id}`) });
  // The record with more registrations is the likelier one to keep; staff can switch.
  const [keepId, setKeepId] = useState(pair.b.registrations > pair.a.registrations ? pair.b.id : pair.a.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const keep = keepId === pair.a.id ? pair.a : pair.b;
  const drop = keepId === pair.a.id ? pair.b : pair.a;

  const merge = async (reason: string) => {
    setBusy(true); setError(null);
    try {
      const result = await api.post<MergeResult>("admin/person/duplicates/merge", { survivorPersonId: keep.id, mergedPersonId: drop.id, reason });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["people"] }), qc.invalidateQueries({ queryKey: ["people-duplicates"] }),
        qc.invalidateQueries({ queryKey: ["person", keep.id] }), qc.invalidateQueries({ queryKey: ["person", drop.id] }),
      ]);
      onMerged(result.survivorPersonId);
    } catch (e) { setError(e); } finally { setBusy(false); }
  };

  const column = (s: PersonSummary, q: typeof a) => {
    const d = q.data;
    const kept = s.id === keepId;
    return (
      <label key={s.id} className="card" style={{ cursor: "pointer", outline: kept ? "2px solid var(--primary)" : undefined, margin: 0 }}>
        <span className="row" style={{ gap: "var(--space-2)" }}>
          <input type="radio" name="merge-keep" checked={kept} onChange={() => setKeepId(s.id)} />
          <b>{s.givenName} {s.familyName}</b>
          <span className={`badge ${kept ? "b-ok" : "b-warn"}`}>{kept ? "Keep" : "Merge into the other"}</span>
        </span>
        {q.error ? <ErrorAlert error={q.error} /> : !d ? <Loading what="Loading" /> : (
          <dl className="kv sm" style={{ marginTop: "var(--space-2)" }}>
            <dt>Born</dt><dd>{d.person.dateOfBirth ?? "—"}</dd>
            <dt>Gender</dt><dd>{d.gender ?? "—"}</dd>
            <dt>Location</dt><dd>{where(d.person)}</dd>
            <dt>Family</dt><dd>{d.relations.length ? d.relations.map((r) => `${r.relation}: ${r.name}`).join("; ") : "—"}</dd>
            <dt>Registrations</dt><dd>{d.registrations.length ? d.registrations.map((r) => `${r.reference} (${r.editionName}, ${r.state})`).join("; ") : "None"}</dd>
          </dl>)}
      </label>
    );
  };

  return (
    <ReasonDialog open wide title="Merge into one record" confirmLabel={`Merge into ${keep.givenName} ${keep.familyName}`} danger busy={busy} error={error}
      onCancel={onClose} onConfirm={(r) => void merge(r)}
      description={<>Pick the record to keep. Everything recorded against the other one moves to it: registrations, consents, check-ins,
        family links and any sign-in. The other record is kept only as a pointer. A merge can't be undone here, so check both columns first.</>}>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="sr">Which record to keep</legend>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "var(--space-3)" }}>
          {column(pair.a, a)}{column(pair.b, b)}
        </div>
      </fieldset>
    </ReasonDialog>
  );
}
