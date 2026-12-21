import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { api } from "../lib/api";
import {
  RELATIONSHIP_LABEL, ageOn, buildDeskRequest, emptyContact, emptyHealth, emptyPerson, existingChild, isPhysical, newChild,
  type ChildDraft, type ConsentCapture, type DeskForm, type Gender, type GuardianRelationship, type HealthDraft, type PersonDraft,
} from "../lib/desk";
import { CONDITION_LABEL, MODE_LABEL } from "../lib/format";
import { useSession } from "../lib/session";
import type { DeskFamily, DeskResult, Pager, ParticipationMode, PersonSummary } from "../lib/types";
import { Empty, ErrorAlert, Forbidden, Loading } from "../components/ui";

const MODES: ParticipationMode[] = ["Day", "Camp", "Online"];

const blankForm = (editionId: string): DeskForm => ({
  editionId, contactPersonId: null, contactName: "", contact: emptyContact(), contactDateOfBirth: "",
  selfAttending: false, selfMode: "Day", selfHealth: emptyHealth(), children: [], emergencyContacts: [], capture: "", consentsGiven: false,
});

/** On-site registration: staff register a walk-in party on behalf of the adult who is present. */
export function DeskPage() {
  const { edition, editionId, can } = useSession();
  const [result, setResult] = useState<DeskResult | null>(null);
  const [round, setRound] = useState(0);

  const header = <div className="page-h"><div><h1>Registration desk</h1><p>Register walk-ins on behalf of the parent or adult who is here. {edition?.name ?? ""}</p></div></div>;
  if (!editionId) return <section>{header}<Empty title="Choose an edition">Use the switcher at the top.</Empty></section>;
  if (!can("registrations:edit") || !can("people:edit")) return <section>{header}<Forbidden need="registrations:edit and people:edit" /></section>;

  return (
    <section>
      {header}
      {result
        ? <Done result={result} onNext={() => { setResult(null); setRound((r) => r + 1); }} />
        : <DeskFormView key={`${editionId}-${round}`} editionId={editionId} referenceDate={edition?.startsOn ?? ""} onDone={setResult} />}
    </section>
  );
}

function Done({ result, onNext }: { result: DeskResult; onNext: () => void }) {
  return (
    <div className="card stack-3" aria-live="polite">
      <div className="alert ok" role="status"><div><b>Registered</b>Give the family their reference numbers.</div></div>
      <div className="tbl-wrap"><table>
        <thead><tr><th>Name</th><th>Reference</th><th>Mode</th><th>State</th></tr></thead>
        <tbody>{result.registrations.map((r) => (
          <tr key={r.registrationId}><td><b>{r.name}</b></td><td className="mono" style={{ fontSize: "1.1rem" }}>{r.reference}</td><td>{MODE_LABEL[r.participationMode]}</td>
            <td>{r.state}{r.campApproved && <div><span className="badge b-ok">Camp place confirmed</span></div>}
              {r.holdsPass && <div className="xs muted">Pass held until photo permission is answered</div>}</td></tr>))}</tbody>
      </table></div>
      {result.emailMessage && <p className="sm muted">{result.emailMessage}</p>}
      <div className="row">
        <button className="btn btn-primary" onClick={onNext} autoFocus>Register the next party</button>
        <button className="btn btn-secondary" onClick={() => window.print()}>Print</button>
        <Link to="/registrations" className="btn btn-secondary">Go to registrations</Link>
      </div>
    </div>
  );
}

function DeskFormView({ editionId, referenceDate, onDone }: { editionId: string; referenceDate: string; onDone: (r: DeskResult) => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<DeskForm>(() => blankForm(editionId));
  const [creatingNew, setCreatingNew] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [apiError, setApiError] = useState<unknown>(null);
  const patch = (p: Partial<DeskForm>) => setF((s) => ({ ...s, ...p }));

  const family = useQuery({
    queryKey: ["desk-family", editionId, f.contactPersonId], enabled: !!f.contactPersonId,
    queryFn: () => api.get<DeskFamily>(`admin/registration/desk/family/${f.contactPersonId}`, { editionId }),
  });
  const fam = family.data;
  const chosen = !!f.contactPersonId || creatingNew;
  const adultFamilyName = fam?.familyName ?? f.contact.familyName;

  const choose = (p: PersonSummary) => { setCreatingNew(false); setF({ ...blankForm(editionId), contactPersonId: p.id, contactName: `${p.givenName} ${p.familyName}`, contactNeedsDateOfBirth: !p.dateOfBirth }); };
  const startNew = () => { setCreatingNew(true); setF(blankForm(editionId)); };
  const reset = () => { setCreatingNew(false); setF(blankForm(editionId)); setErrors([]); setApiError(null); };

  const toggleDependant = (d: DeskFamily["dependants"][number], on: boolean) => setF((s) => ({
    ...s, children: on ? [...s.children, existingChild(d.personId, `${d.givenName} ${d.familyName}`, !d.gender)] : s.children.filter((c) => c.personId !== d.personId),
  }));
  const updateChild = (key: string, p: Partial<ChildDraft>) => setF((s) => ({ ...s, children: s.children.map((c) => (c.key === key ? { ...c, ...p } : c)) }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const { body, errors: missing } = buildDeskRequest(f);
    setErrors(missing);
    setApiError(null);
    if (missing.length) return;
    setBusy(true);
    try {
      const result = await api.post<DeskResult>("admin/registration/desk", body);
      await Promise.all([qc.invalidateQueries({ queryKey: ["registrations"] }), qc.invalidateQueries({ queryKey: ["dashboard"] }), qc.invalidateQueries({ queryKey: ["desk-family"] })]);
      onDone(result);
    } catch (err) { setApiError(err); }
    finally { setBusy(false); }
  };

  const childrenNames = f.children.map((c) => (c.personId ? c.label : `${c.givenName} ${c.familyName}`.trim() || "the new child"));

  return (
    <form className="stack-4" onSubmit={submit} noValidate>
      {/* 1. Who is registering */}
      <div className="card stack-3">
        <div className="card-h row between"><h3>1. The adult who is here</h3>{chosen && <button type="button" className="btn btn-secondary btn-sm" onClick={reset}>Start again</button>}</div>
        {!chosen ? <FindPerson onChoose={choose} onNew={startNew} /> : f.contactPersonId ? (
          family.error ? <ErrorAlert error={family.error} /> : !fam ? <Loading what="Loading the family" /> : (
            <div className="stack-2">
              <p><b>{fam.givenName} {fam.familyName}</b> <span className="muted sm">· born {fam.dateOfBirth ?? "not recorded"} · {fam.hasEmail ? "has an email address" : "no email address, so no confirmation email"}</span></p>
              {!fam.dateOfBirth && <div className="field" style={{ maxWidth: 240 }}><label htmlFor="dk-cdob">Date of birth{f.selfAttending ? "" : " (optional)"}</label>
                <input id="dk-cdob" className="input" type="date" value={f.contactDateOfBirth} onChange={(e) => patch({ contactDateOfBirth: e.target.value })} /></div>}
              {fam.emergencyContacts.length > 0 && <p className="sm muted">Emergency contacts on file: {fam.emergencyContacts.map((c) => `${c.fullName} (${c.relationship})`).join(", ")}</p>}
            </div>)
        ) : (
          <div className="form-grid">
            <Text id="dk-gn" label="First name" value={f.contact.givenName} onChange={(v) => patch({ contact: { ...f.contact, givenName: v } })} />
            <Text id="dk-fn" label="Family name" value={f.contact.familyName} onChange={(v) => patch({ contact: { ...f.contact, familyName: v } })} />
            <Text id="dk-mn" label="Middle name (optional)" value={f.contact.middleName} onChange={(v) => patch({ contact: { ...f.contact, middleName: v } })} />
            <Text id="dk-dob" label={f.selfAttending ? "Date of birth" : "Date of birth (optional unless they are attending too)"} type="date" value={f.contact.dateOfBirth} onChange={(v) => patch({ contact: { ...f.contact, dateOfBirth: v } })} />
            <GenderSelect id="dk-g" value={f.contact.gender} onChange={(v) => patch({ contact: { ...f.contact, gender: v } })} />
            <Text id="dk-em" label="Email (optional, for the confirmation)" type="email" value={f.contact.email} onChange={(v) => patch({ contact: { ...f.contact, email: v } })} />
            <Text id="dk-ph" label="Phone (optional)" type="tel" value={f.contact.phone} onChange={(v) => patch({ contact: { ...f.contact, phone: v } })} />
          </div>
        )}
      </div>

      {chosen && (f.contactPersonId ? !!fam : true) && <>
        {/* 2. Who is attending */}
        <div className="card stack-3">
          <div className="card-h"><h3>2. Who is attending</h3></div>
          {fam?.reference
            ? <p className="sm">{f.contactName} is already registered (<span className="mono">{fam.reference}</span>).</p>
            : <label className="row sm"><input type="checkbox" checked={f.selfAttending} onChange={(e) => patch({ selfAttending: e.target.checked })} /> {f.contactPersonId ? f.contactName : "The adult"} is attending</label>}
          {f.selfAttending && (
            <div className="stack-2" style={{ paddingLeft: "var(--space-4)" }}>
              <ModeSelect id="dk-sm" value={f.selfMode} onChange={(m) => patch({ selfMode: m })} />
              {isPhysical(f.selfMode) && <HealthFields id="dk-sh" value={f.selfHealth} onChange={(h) => patch({ selfHealth: h })} />}
            </div>
          )}

          {fam && fam.dependants.length > 0 && <div className="stack-2"><b className="sm">Their children</b>
            {fam.dependants.map((d) => {
              const included = f.children.some((c) => c.personId === d.personId);
              const age = d.dateOfBirth && referenceDate ? ageOn(d.dateOfBirth, referenceDate) : null;
              return d.reference
                ? <p key={d.personId} className="sm muted">{d.givenName} {d.familyName} is already registered (<span className="mono">{d.reference}</span>).</p>
                : <label key={d.personId} className="row sm"><input type="checkbox" checked={included} onChange={(e) => toggleDependant(d, e.target.checked)} /> {d.givenName} {d.familyName}{age !== null && <span className="muted">· {age} at the event</span>}</label>;
            })}</div>}

          {f.children.map((c, i) => <ChildCard key={c.key} child={c} index={i} referenceDate={referenceDate}
            onChange={(p) => updateChild(c.key, p)} onRemove={c.personId ? undefined : () => setF((s) => ({ ...s, children: s.children.filter((x) => x.key !== c.key) }))} />)}
          <div><button type="button" className="btn btn-secondary btn-sm" onClick={() => setF((s) => ({ ...s, children: [...s.children, newChild(adultFamilyName)] }))}>Add a new child</button></div>
        </div>

        {/* 3. Emergency contacts */}
        <div className="card stack-3">
          <div className="card-h"><h3>3. Emergency contacts <span className="muted sm">optional</span></h3></div>
          <PeopleList id="dk-ec" list={f.emergencyContacts} onChange={(l) => patch({ emergencyContacts: l })} addLabel="Add an emergency contact" />
        </div>

        {/* 4. Permissions */}
        <div className="card stack-3">
          <div className="card-h"><h3>4. Permissions</h3></div>
          <p className="sm">Read these to the adult, or have them sign the paper form:</p>
          <ul className="sm" style={{ margin: 0, paddingLeft: "1.1rem" }}>
            <li>The event terms and pick-up notice{f.selfAttending ? `, for ${f.contactPersonId ? f.contactName : "themself"}` : ""}{childrenNames.length ? ` and for ${childrenNames.join(", ")}` : ""}.</li>
            {childrenNames.length > 0 && <li>As parent or guardian, they allow {childrenNames.join(", ")} to take part, and allow emergency medical treatment if they cannot be reached.</li>}
          </ul>
          <fieldset className="row" style={{ border: 0, padding: 0 }}><legend className="sm">How were they given?</legend>
            {(["Verbal", "Paper"] as ConsentCapture[]).map((c) => (
              <label key={c} className="row sm"><input type="radio" name="dk-cap" checked={f.capture === c} onChange={() => patch({ capture: c })} /> {c === "Verbal" ? "Said yes out loud" : "Signed the paper form"}</label>))}
          </fieldset>
          <label className="row sm"><input type="checkbox" checked={f.consentsGiven} onChange={(e) => patch({ consentsGiven: e.target.checked })} /> <b>The adult agreed to all of the above.</b></label>
          <p className="xs muted">Recorded with your name, as given by the adult.</p>
        </div>

        {errors.length > 0 && <div className="alert bad" role="alert"><div><b>Before registering</b><ul style={{ margin: 0, paddingLeft: "1.1rem" }}>{errors.map((m) => <li key={m}>{m}</li>)}</ul></div></div>}
        <ErrorAlert error={apiError} />
        <div className="row"><button className="btn btn-primary" disabled={busy}>{busy ? "Registering…" : "Register"}</button>
          <span className="xs muted">Everyone is registered together, or nobody is.</span></div>
      </>}
    </form>
  );
}

function FindPerson({ onChoose, onNew }: { onChoose: (p: PersonSummary) => void; onNew: () => void }) {
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => { const id = setTimeout(() => setQuery(text.trim()), 300); return () => clearTimeout(id); }, [text]);
  const found = useQuery({ queryKey: ["desk-find", query], enabled: query.length >= 2, queryFn: () => api.get<Pager<PersonSummary>>("admin/person", { q: query, max: 8 }) });
  return (
    <div className="stack-2">
      <p className="sm">Search first, so nobody gets a second record.</p>
      <div className="row">
        <label className="sr" htmlFor="dk-find">Search by name</label>
        <input id="dk-find" className="input" type="search" placeholder="Search by name" value={text} onChange={(e) => setText(e.target.value)} style={{ maxWidth: 320 }} autoFocus />
        <button type="button" className="btn btn-secondary btn-sm" onClick={onNew}>New person</button>
      </div>
      {found.error ? <ErrorAlert error={found.error} /> : found.isFetching && !found.data ? <Loading what="Searching" /> : found.data && (
        found.data.data.length === 0 ? <p className="sm muted">Nobody found. Check the spelling, or add them as a new person.</p> : (
          <ul className="sm" style={{ margin: 0, paddingLeft: "1.1rem" }}>{found.data.data.map((p) => (
            <li key={p.id}><button type="button" className="link-btn" onClick={() => onChoose(p)}>{p.givenName} {p.familyName}</button>{" "}
              <span className="muted">· born {p.dateOfBirth ?? "unknown"}{p.city ? ` · ${p.city}` : ""}</span></li>))}</ul>))}
    </div>
  );
}

function ChildCard({ child: c, index, referenceDate, onChange, onRemove }: {
  child: ChildDraft; index: number; referenceDate: string; onChange: (p: Partial<ChildDraft>) => void; onRemove?: () => void;
}) {
  const id = `dk-c${index}`;
  const age = !c.personId && c.dateOfBirth && referenceDate ? ageOn(c.dateOfBirth, referenceDate) : null;
  return (
    <fieldset className="card stack-2" style={{ background: "var(--surface-2, transparent)" }}>
      <legend className="row between" style={{ width: "100%" }}><b>{c.personId ? c.label : `New child${c.givenName ? `: ${c.givenName}` : ""}`}</b>
        {onRemove && <button type="button" className="btn btn-secondary btn-sm" onClick={onRemove}>Remove</button>}</legend>
      {!c.personId && <div className="form-grid">
        <Text id={`${id}-gn`} label="First name" value={c.givenName} onChange={(v) => onChange({ givenName: v })} />
        <Text id={`${id}-fn`} label="Family name" value={c.familyName} onChange={(v) => onChange({ familyName: v })} />
        <Text id={`${id}-dob`} label={`Date of birth${age !== null ? ` (${age} at the event)` : ""}`} type="date" value={c.dateOfBirth} onChange={(v) => onChange({ dateOfBirth: v })} />
        <GenderSelect id={`${id}-g`} required value={c.gender} onChange={(v) => onChange({ gender: v })} />
        <div className="field"><label htmlFor={`${id}-rel`}>The adult is their</label>
          <select id={`${id}-rel`} className="select" value={c.relationship} onChange={(e) => onChange({ relationship: e.target.value as GuardianRelationship })}>
            {(Object.keys(RELATIONSHIP_LABEL) as GuardianRelationship[]).map((r) => <option key={r} value={r}>{RELATIONSHIP_LABEL[r]}</option>)}</select></div>
      </div>}
      {c.personId && c.needsGender && <div className="form-grid">
        <GenderSelect id={`${id}-g`} required value={c.gender} onChange={(v) => onChange({ gender: v })} hint="Not on file yet. Ask the adult." />
      </div>}
      <ModeSelect id={`${id}-m`} value={c.mode} onChange={(m) => onChange({ mode: m })} />
      {isPhysical(c.mode) && <HealthFields id={`${id}-h`} value={c.health} onChange={(h) => onChange({ health: h })} />}
      <fieldset className="row" style={{ border: 0, padding: 0 }}><legend className="sm">Photos and videos of this child may be used</legend>
        {([["yes", "Yes"], ["no", "No"], ["", "Ask later"]] as const).map(([v, l]) => (
          <label key={v} className="row sm"><input type="radio" name={`${id}-media`} checked={c.media === v} onChange={() => onChange({ media: v })} /> {l}</label>))}
      </fieldset>
      <div className="stack-2"><span className="sm">Who else may collect this child <span className="muted">(optional; the adult always may)</span></span>
        <PeopleList id={`${id}-col`} list={c.collectors} onChange={(l) => onChange({ collectors: l })} addLabel="Add a pick-up person" /></div>
    </fieldset>
  );
}

function HealthFields({ id, value: h, onChange }: { id: string; value: HealthDraft; onChange: (h: HealthDraft) => void }) {
  const toggle = (k: string, on: boolean) => onChange({ ...h, conditions: on ? [...h.conditions, k] : h.conditions.filter((x) => x !== k) });
  return (
    <div className="stack-2">
      <fieldset className="row" style={{ border: 0, padding: 0 }}><legend className="sm">Any health conditions, allergies or care needs?</legend>
        <label className="row sm"><input type="radio" name={`${id}-none`} checked={h.none === true} onChange={() => onChange({ ...emptyHealth(), none: true })} /> None</label>
        <label className="row sm"><input type="radio" name={`${id}-none`} checked={h.none === false} onChange={() => onChange({ ...h, none: false })} /> Yes</label>
      </fieldset>
      {h.none === false && <>
        <div className="row" style={{ flexWrap: "wrap", gap: "var(--space-2)" }}>{Object.entries(CONDITION_LABEL).map(([k, l]) => (
          <label key={k} className="row xs"><input type="checkbox" checked={h.conditions.includes(k)} onChange={(e) => toggle(k, e.target.checked)} /> {l}</label>))}</div>
        <div className="form-grid">
          <div className="field"><label htmlFor={`${id}-al`}>Allergies</label><textarea id={`${id}-al`} className="textarea" rows={2} maxLength={1000} value={h.allergies} onChange={(e) => onChange({ ...h, allergies: e.target.value })} /></div>
          <div className="field"><label htmlFor={`${id}-no`}>Care notes</label><textarea id={`${id}-no`} className="textarea" rows={2} maxLength={1000} value={h.notes} onChange={(e) => onChange({ ...h, notes: e.target.value })} /></div>
        </div>
      </>}
      <p className="xs muted">Health answers are saved for the medical team. You won't be able to see them again.</p>
    </div>
  );
}

function PeopleList({ id, list, onChange, addLabel }: { id: string; list: PersonDraft[]; onChange: (l: PersonDraft[]) => void; addLabel: string }) {
  const set = (i: number, p: Partial<PersonDraft>) => onChange(list.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <div className="stack-2">
      {list.map((p, i) => (
        <div key={i} className="row" style={{ flexWrap: "wrap", alignItems: "end" }}>
          <Text id={`${id}-${i}-n`} label="Full name" value={p.name} onChange={(v) => set(i, { name: v })} />
          <Text id={`${id}-${i}-r`} label="Relationship" value={p.relationship} onChange={(v) => set(i, { relationship: v })} />
          <Text id={`${id}-${i}-p`} label="Phone" type="tel" value={p.phone} onChange={(v) => set(i, { phone: v })} />
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onChange(list.filter((_, j) => j !== i))}>Remove</button>
        </div>))}
      {list.length < 5 && <div><button type="button" className="btn btn-secondary btn-sm" onClick={() => onChange([...list, emptyPerson()])}>{addLabel}</button></div>}
    </div>
  );
}

function Text({ id, label, value, onChange, type = "text" }: { id: string; label: string; value: string; onChange: (v: string) => void; type?: string }) {
  return <div className="field"><label htmlFor={id}>{label}</label><input id={id} className="input" type={type} maxLength={254} value={value} onChange={(e) => onChange(e.target.value)} /></div>;
}

/** `required` is for a child: every child is recorded as male or female. An adult's gender stays optional. */
function GenderSelect({ id, value, onChange, required = false, hint }: { id: string; value: Gender | ""; onChange: (v: Gender | "") => void; required?: boolean; hint?: string }) {
  return (
    <div className="field"><label htmlFor={id}>Gender{hint && <span className="muted xs"> · {hint}</span>}</label>
      <select id={id} className="select" required={required} value={value} onChange={(e) => onChange(e.target.value as Gender | "")}>
        <option value="">{required ? "Choose…" : "Not given"}</option><option value="Female">Female</option><option value="Male">Male</option></select></div>
  );
}

function ModeSelect({ id, value, onChange }: { id: string; value: ParticipationMode; onChange: (m: ParticipationMode) => void }) {
  return (
    <div className="field" style={{ maxWidth: 260 }}><label htmlFor={id}>Attending as</label>
      <select id={id} className="select" value={value} onChange={(e) => onChange(e.target.value as ParticipationMode)}>
        {MODES.map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}</select></div>
  );
}
