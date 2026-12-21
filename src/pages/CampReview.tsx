import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { useSession } from "../lib/session";
import type { CampBulkDecisionResult, CampDecisionKind, CampQueue, CampQueueItem, CampResendResult } from "../lib/types";
import { parseNamedMessages, summariseEmailOutcomes } from "../lib/campEmail";
import { Empty, ErrorAlert, Forbidden, Loading, Pager as PagerBar, ReasonDialog } from "../components/ui";

const DECISION_BADGE: Record<CampDecisionKind, string> = { Approved: "b-ok", Waitlisted: "b-warn", Declined: "b-neutral" };
const PAGE = 25;
const VERB: Record<CampDecisionKind, string> = { Approved: "Approve", Waitlisted: "Waitlist", Declined: "Decline" };
const VERB_DONE: Record<CampDecisionKind, string> = { Approved: "approved", Waitlisted: "waitlisted", Declined: "declined" };
const KINDS: CampDecisionKind[] = ["Approved", "Waitlisted", "Declined"];
/** The API takes at most this many requests in one bulk decision. */
const BULK_MAX = 100;

type Pending = { rows: CampQueueItem[]; decision: CampDecisionKind };
type Notice = { headline: string; lines: string[] };
const fullName = (r: CampQueueItem) => `${r.givenName} ${r.familyName}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function CampReviewPage() {
  const { edition, editionId, can } = useSession();
  const qc = useQueryClient();
  const [pending, setPending] = useState<Pending | null>(null);
  // Kept by id so a selection survives moving between pages.
  const [selected, setSelected] = useState<Map<string, CampQueueItem>>(new Map());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [page, setPage] = useState(0);
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => { const t = setTimeout(() => { setSearch(text.trim()); setPage(0); }, 300); return () => clearTimeout(t); }, [text]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [resending, setResending] = useState<CampQueueItem[] | null>(null);
  useEffect(() => { setPage(0); setNotice(null); setSelected(new Map()); }, [editionId]);

  const q = useQuery({
    queryKey: ["camp", editionId, page, search], enabled: !!editionId && can("registrations:view"),
    queryFn: () => api.get<CampQueue>("admin/camp", { editionId, page, max: PAGE, q: search || undefined }),
    placeholderData: (prev) => prev,
  });

  const head = <div className="page-h"><div><h1>Camp review</h1><p>A person decides. The system never approves fitness to camp or assigns a bed on its own.</p></div></div>;
  if (!editionId) return <section>{head}<Empty title="Choose an edition">Use the switcher at the top.</Empty></section>;
  if (!can("registrations:view")) return <section>{head}<Forbidden need="registrations:view" /></section>;

  const canDecide = can("registrations:edit");
  const data = q.data;
  const full = !!data && data.capacity !== null && data.approved >= data.capacity;
  const blockedReason = (row: CampQueueItem): string | null => {
    if (data?.capacity == null) return "Set the camp capacity first";
    if (full && row.decision !== "Approved") return "Camp is full";
    return null;
  };

  const selectedRows = [...selected.values()];
  const pageRows = data?.rows ?? [];
  const pageAllSelected = pageRows.length > 0 && pageRows.every((r) => selected.has(r.registrationId));
  const pageSomeSelected = pageRows.some((r) => selected.has(r.registrationId));
  const toggle = (rows: CampQueueItem[], on: boolean) => setSelected((prev) => {
    const next = new Map(prev);
    for (const r of rows) { if (on) next.set(r.registrationId, r); else next.delete(r.registrationId); }
    return next;
  });
  // The API has the final say; this only disables the button and says why.
  const bulkBlockedReason = (decision: CampDecisionKind): string | null => {
    if (selectedRows.length > BULK_MAX) return `Select at most ${BULK_MAX} at a time`;
    if (decision !== "Approved" || !data) return null;
    if (data.capacity === null) return "Set the camp capacity first";
    const needed = selectedRows.filter((r) => r.decision !== "Approved").length;
    const left = Math.max(data.capacity - data.approved, 0);
    return needed > left ? `Only ${plural(left, "place")} left for ${needed} not yet approved` : null;
  };

  const decide = async (reason: string) => {
    if (!pending) return;
    const { rows, decision } = pending;
    setBusy(true); setError(null);
    try {
      if (rows.length === 1) {
        const result = await api.post<{ emailMessage: string | null }>(`admin/camp/${rows[0].registrationId}/decision`, { decision, reason });
        const name = fullName(rows[0]);
        setNotice({ headline: `${name}: ${VERB_DONE[decision]}.`, lines: result?.emailMessage ? [result.emailMessage] : [] });
      } else {
        const result = await api.post<CampBulkDecisionResult>("admin/camp/decisions", { editionId, registrationIds: rows.map((r) => r.registrationId), decision, reason });
        const headline = `${plural(result.decided, "request")} ${VERB_DONE[decision]}.`
          + (result.unchanged ? ` ${plural(result.unchanged, "was", "were")} already ${VERB_DONE[decision]} and left as they were.` : "");
        setNotice({ headline, lines: summariseEmailOutcomes(parseNamedMessages(result.emailMessages)) });
      }
      // Whatever was selected is decided now; a single-row decision only drops that row.
      toggle(rows, false);
      setPending(null);
      await qc.invalidateQueries({ queryKey: ["camp", editionId] });
    } catch (e) { setError(e); } finally { setBusy(false); }
  };

  const resend = async (reason: string) => {
    if (!resending) return;
    setBusy(true); setError(null);
    try {
      const result = await api.post<CampResendResult>("admin/camp/approval-emails", { editionId, registrationIds: resending.map((r) => r.registrationId), reason });
      const headline = result.sent || result.failed.length ? "Approval emails sent again." : "No approval emails were due.";
      const lines = summariseEmailOutcomes([
        ...Array.from({ length: result.sent }, () => ({ name: "", message: "Approval email sent" })),
        ...result.failed.map((f) => ({ name: f.name, message: f.message })),
      ]);
      if (result.notApproved) lines.push(`${plural(result.notApproved, "selected request is", "selected requests are")} not approved, so no email was due.`);
      setNotice({ headline, lines });
      setResending(null);
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  const approvedSelected = selectedRows.filter((r) => r.decision === "Approved");

  const bulkBar = canDecide && selectedRows.length > 0 && (
    <div className="card row" role="region" aria-label="Selected camp requests" style={{ marginBottom: "var(--space-4)", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
      <b>{plural(selectedRows.length, "child", "children")} selected</b>
      <span style={{ flex: 1 }} />
      {KINDS.map((k) => {
        const block = bulkBlockedReason(k);
        return <button key={k} className={`btn btn-sm ${k === "Approved" ? "btn-primary" : k === "Declined" ? "btn-danger" : "btn-secondary"}`} disabled={!!block} title={block ?? undefined}
          onClick={() => { setError(null); setPending({ rows: selectedRows, decision: k }); }}>{VERB[k]} {selectedRows.length}</button>;
      })}
      <button className="btn btn-sm btn-secondary" disabled={approvedSelected.length === 0 || approvedSelected.length > BULK_MAX}
        title={approvedSelected.length === 0 ? "None of the selected requests is approved" : undefined}
        onClick={() => { setError(null); setResending(approvedSelected); }}>Resend approval email ({approvedSelected.length})</button>
      <button className="btn btn-sm btn-ghost" onClick={() => setSelected(new Map())}>Clear selection</button>
    </div>
  );

  return (
    <section>
      {head}
      <p className="muted sm" style={{ marginBottom: "var(--space-3)" }}>{edition?.name}</p>
      <div className="field" style={{ maxWidth: 420, marginBottom: "var(--space-4)" }}>
        <label htmlFor="camp-q">Search</label>
        <input id="camp-q" className="input" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Camper or parent's name, or reference" />
      </div>
      {notice && <div className="alert info" role="status" style={{ marginBottom: "var(--space-4)" }}><div>
        <b>{notice.headline}</b>
        {notice.lines.length > 0 && <ul style={{ margin: "var(--space-2) 0 0", paddingLeft: "1.1rem" }}>{notice.lines.map((l) => <li key={l}>{l}</li>)}</ul>}
      </div></div>}
      {q.error ? <ErrorAlert error={q.error} /> : q.isLoading || !data ? <Loading what="Loading camp requests" /> : (
        <>
          {data.capacity === null
            ? <div className="alert warn" style={{ marginBottom: "var(--space-4)" }}><div><b>Camp capacity is not set.</b>You can waitlist or decline, but approvals stay off until capacity is set under Event editions.</div></div>
            : <div className="alert info" style={{ marginBottom: "var(--space-4)" }}><div><b>{data.approved} of {data.capacity} places approved.</b>{full ? " Camp is full: new requests can only be waitlisted or declined." : ` ${data.capacity - data.approved} left.`}</div></div>}
          {bulkBar}
          {data.count === 0 ? (search
            ? <Empty title="No camper matches">Check the spelling, or search by the parent’s name or the reference.</Empty>
            : <Empty title="No camp requests">Nobody has asked for camp in this edition yet.</Empty>) : (
            <div className="card flush tbl-wrap"><table>
              <thead><tr>{canDecide && <th style={{ width: 32 }}><input type="checkbox" aria-label="Select everyone on this page" checked={pageAllSelected}
                ref={(el) => { if (el) el.indeterminate = !pageAllSelected && pageSomeSelected; }} onChange={(e) => toggle(pageRows, e.target.checked)} /></th>}<th className="num">S/N</th><th>Applicant</th><th>Age</th><th>Parent consent</th><th>Welfare flags</th><th>Decision</th>{canDecide && <th>Decide</th>}</tr></thead>
              <tbody>{data.rows.map((r, i) => {
                const block = blockedReason(r);
                return (
                  <tr key={r.registrationId} style={selected.has(r.registrationId) ? { background: "var(--surface-sunken)" } : undefined}>
                    {canDecide && <td><input type="checkbox" aria-label={`Select ${fullName(r)}`} checked={selected.has(r.registrationId)} onChange={(e) => toggle([r], e.target.checked)} /></td>}
                    <td className="num muted">{page * PAGE + i + 1}</td>
                    <td><b>{r.givenName} {r.familyName}</b><div className="xs muted mono">{r.reference}</div></td>
                    <td>{r.age ?? "—"}</td>
                    <td>{r.guardianConsentGiven ? <span className="badge b-ok">✓ Given</span> : <span className="badge b-warn">Missing</span>}</td>
                    <td>{r.hasHealthFlags === null ? <span className="badge b-lock">🔒 Welfare only</span> : r.hasHealthFlags ? <span className="badge b-warn">Flagged</span> : <span className="muted">None</span>}</td>
                    <td>{r.decision ? <><span className={`badge ${DECISION_BADGE[r.decision]}`}>{r.decision}</span>{r.decisionReason && <div className="xs muted">“{r.decisionReason}”{r.decidedAt ? ` · ${formatDateTime(r.decidedAt)}` : ""}</div>}</> : <span className="badge b-neutral">Pending</span>}</td>
                    {canDecide && <td><span className="row" style={{ gap: 6 }}>
                      {KINDS.map((k) => (
                        <button key={k} className={`btn btn-sm ${k === "Approved" ? "btn-secondary" : "btn-ghost"}`} disabled={r.decision === k || (k === "Approved" && !!block)}
                          title={k === "Approved" && block ? block : undefined} onClick={() => { setError(null); setPending({ rows: [r], decision: k }); }}>{VERB[k]}</button>))}
                      {r.decision === "Approved" && <button className="btn btn-sm btn-ghost" onClick={() => { setError(null); setResending([r]); }}>Resend email</button>}
                    </span></td>}
                  </tr>);
              })}</tbody></table>
              <PagerBar page={page} max={PAGE} count={data.count} onPage={setPage} /></div>
          )}
        </>
      )}
      <ReasonDialog open={!!pending} danger={pending?.decision === "Declined"}
        title={!pending ? "" : pending.rows.length === 1 ? `${VERB[pending.decision]} ${fullName(pending.rows[0])}?` : `${VERB[pending.decision]} ${plural(pending.rows.length, "child", "children")}?`}
        confirmLabel={!pending ? "Save" : pending.rows.length === 1 ? VERB[pending.decision] : `${VERB[pending.decision]} ${pending.rows.length}`}
        busy={busy} error={error} onCancel={() => setPending(null)} onConfirm={(r) => void decide(r)}
        description={!pending ? undefined : pending.rows.length === 1
          ? (pending.decision === "Approved" ? "This uses one camp place, and the parent or guardian is emailed that the place is confirmed. Say why you are confident they are ready for camp." : "No email is sent for this decision yet. Say why.")
          : (pending.decision === "Approved"
            ? "Each child not yet approved uses one camp place, and their parent or guardian is emailed that the place is confirmed. If they don’t all fit, nobody is approved. The same reason is recorded for each child."
            : "The same reason is recorded for each child. Nobody is emailed for this decision yet.")}>
        {pending && pending.rows.length > 1 && <ul className="sm" style={{ maxHeight: 160, overflow: "auto", margin: 0 }}>
          {pending.rows.map((r) => <li key={r.registrationId}>{fullName(r)} <span className="muted xs mono">{r.reference}</span>{r.decision && <span className="muted xs"> · now {r.decision}</span>}</li>)}
        </ul>}
      </ReasonDialog>
      <ReasonDialog open={!!resending} title={!resending ? "" : resending.length === 1 ? `Resend the approval email for ${fullName(resending[0])}?` : `Resend ${plural(resending.length, "approval email")}?`}
        confirmLabel={!resending ? "Send" : resending.length === 1 ? "Send email" : `Send ${resending.length} emails`}
        busy={busy} error={error} onCancel={() => setResending(null)} onConfirm={(r) => void resend(r)}
        description="The parent or guardian gets the camp place confirmation again. Nothing about the decision changes. Say why, for example that the first email did not go.">
        {resending && resending.length > 1 && <ul className="sm" style={{ maxHeight: 160, overflow: "auto", margin: 0 }}>
          {resending.map((r) => <li key={r.registrationId}>{fullName(r)} <span className="muted xs mono">{r.reference}</span></li>)}
        </ul>}
      </ReasonDialog>
    </section>
  );
}
