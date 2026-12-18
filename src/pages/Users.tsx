import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { useSession } from "../lib/session";
import type { Pager, StaffAccount, StaffAccountDetail } from "../lib/types";
import { Empty, ErrorAlert, Forbidden, Loading, Pager as PagerBar } from "../components/ui";

const PAGE = 25;

function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => { const id = setTimeout(() => setV(value), ms); return () => clearTimeout(id); }, [value, ms]);
  return v;
}

/** How the account signs in: password, Google, or both. */
export function signInMethods(a: Pick<StaffAccount, "hasPassword" | "hasGoogle">): string {
  return [a.hasPassword && "Password", a.hasGoogle && "Google"].filter(Boolean).join(" + ") || "None";
}

function StatusBadge({ a }: { a: StaffAccount }) {
  if (a.status === "Inactive") return <span className="badge b-bad">Disabled</span>;
  if (a.locked) return <span className="badge b-lock" title={a.lockedUntil ? `Until ${formatDateTime(a.lockedUntil)}` : undefined}>Locked</span>;
  if (!a.emailVerified) return <span className="badge b-warn">Unverified</span>;
  return <span className="badge b-ok">Active</span>;
}

export function UsersPage() {
  const { can } = useSession();
  const canView = can("staff:view", false);
  const [text, setText] = useState("");
  const search = useDebounced(text.trim());
  const [staffOnly, setStaffOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => { setPage(0); }, [search, staffOnly]);

  const list = useQuery({
    queryKey: ["accounts", search, staffOnly, page], enabled: canView, placeholderData: (prev) => prev,
    queryFn: () => api.get<Pager<StaffAccount>>("admin/account", { q: search, staffOnly, page, max: PAGE }),
  });

  if (!canView) return <section><div className="page-h"><div><h1>Users</h1></div></div><Forbidden need="staff:view" /></section>;

  const rows = list.data?.data ?? [];

  return (
    <section>
      <div className="page-h"><div><h1>Users</h1><p>Every account that can sign in, on the public site or here. Double-click a row for its full details. Roles are granted under Staff &amp; roles.</p></div></div>

      <div className="card flush">
        <div className="toolbar">
          <label className="sr" htmlFor="users-search">Search users</label>
          <input id="users-search" className="input" type="search" placeholder="Search by name or email" value={text} onChange={(e) => setText(e.target.value)} style={{ maxWidth: 280 }} />
          <label className="row sm"><input type="checkbox" checked={staffOnly} onChange={(e) => setStaffOnly(e.target.checked)} /> Staff only</label>
          {list.isFetching && <span className="muted xs" role="status">Refreshing…</span>}
          {list.data && <span className="xs muted" style={{ marginLeft: "auto" }}>{list.data.count} {list.data.count === 1 ? "account" : "accounts"}</span>}
        </div>
        {list.error ? <div style={{ padding: "var(--space-4)" }}><ErrorAlert error={list.error} /></div> : list.isLoading ? <div style={{ padding: "var(--space-4)" }}><Loading what="Loading users" /></div> : rows.length === 0 ? (
          <Empty title="No users found">{search ? "Nobody matches that name or email." : staffOnly ? "No account holds an active role." : "Nobody has signed up yet."}</Empty>
        ) : (
          <div className="tbl-wrap"><table>
            <thead><tr><th className="num">S/N</th><th>Name</th><th>Email</th><th>Sign-in</th><th>Roles</th><th>Status</th><th>Last seen</th><th>Joined</th></tr></thead>
            <tbody>{rows.map((a, i) => (
              <tr key={a.accountId} className="clickable" tabIndex={0} aria-label={`${a.givenName} ${a.familyName}: double-click or press Enter for details`}
                onDoubleClick={() => setOpenId(a.accountId)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setOpenId(a.accountId); } }}>
                <td className="num muted">{page * PAGE + i + 1}</td>
                <td><b>{a.givenName} {a.familyName}</b></td>
                <td className="mono sm">{a.email}</td>
                <td className="sm">{signInMethods(a)}{a.mfaEnabled && <span className="badge b-info" style={{ marginLeft: 6 }} title="Authenticator app set up">MFA</span>}</td>
                <td className="sm">{a.roles.length ? a.roles.join(", ") : <span className="muted">—</span>}</td>
                <td><StatusBadge a={a} /></td>
                <td className="sm">{a.lastSeenAt ? formatDateTime(a.lastSeenAt) : <span className="muted">Never</span>}</td>
                <td className="sm">{formatDateTime(a.dateCreated)}</td>
              </tr>))}</tbody></table></div>
        )}
        <PagerBar page={page} max={PAGE} count={list.data?.count ?? 0} onPage={setPage} />
      </div>

      {openId && <AccountDrawer key={openId} id={openId} onClose={() => setOpenId(null)} />}
    </section>
  );
}

const dt = (iso: string | null) => (iso ? formatDateTime(iso) : "—");

function AccountDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const detail = useQuery({ queryKey: ["account", id], queryFn: () => api.get<StaffAccountDetail>(`admin/account/${id}`) });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const d = detail.data;
  const a = d?.account;

  return (
    <aside className="drawer on" role="dialog" aria-modal="false" aria-labelledby="account-h" style={{ overflow: "auto", padding: "var(--space-5)" }}>
      <div className="row between"><h2 id="account-h">{a ? `${a.givenName} ${a.familyName}` : "Account"}</h2><button className="btn btn-secondary btn-sm" onClick={onClose} autoFocus>Close</button></div>
      {detail.error ? <ErrorAlert error={detail.error} /> : !d || !a ? <Loading what="Loading account" /> : (
        <div className="stack-4" style={{ marginTop: "var(--space-4)" }}>
          <section aria-labelledby="a-account"><h3 id="a-account" className="sm">Account</h3>
            <dl className="kv">
              <dt>Email</dt><dd className="mono">{a.email}</dd>
              <dt>Status</dt><dd><StatusBadge a={a} />{a.locked && a.lockedUntil && <span className="muted sm"> until {formatDateTime(a.lockedUntil)}</span>}</dd>
              <dt>Sign-in</dt><dd>{signInMethods(a)}</dd>
              <dt>MFA</dt><dd>{a.mfaEnabled ? `Set up ${dt(d.mfaConfirmedAt)}` : "Not set up"}</dd>
              <dt>Failed sign-ins</dt><dd>{d.failedLogins}</dd>
              <dt>Joined</dt><dd>{formatDateTime(a.dateCreated)}</dd>
              <dt>Last seen</dt><dd>{dt(a.lastSeenAt)}</dd>
            </dl>
          </section>

          <section aria-labelledby="a-profile"><h3 id="a-profile" className="sm">Profile</h3>
            <dl className="kv">
              <dt>Full name</dt><dd>{[a.givenName, d.middleName, a.familyName].filter(Boolean).join(" ")}</dd>
              <dt>Born</dt><dd>{d.dateOfBirth ?? "—"}</dd>
              <dt>Gender</dt><dd>{d.gender ?? "—"}</dd>
              <dt>Marital status</dt><dd>{d.maritalStatus ?? "—"}</dd>
              <dt>Location</dt><dd>{[d.city, d.country].filter(Boolean).join(", ") || "—"}</dd>
            </dl>
          </section>

          <section aria-labelledby="a-contacts"><h3 id="a-contacts" className="sm">Contacts</h3>
            {d.contacts.length === 0 ? <p className="sm muted">None on record.</p> : (
              <ul className="sm" style={{ margin: 0, paddingLeft: "1.1rem" }}>{d.contacts.map((c) => (
                <li key={`${c.kind}-${c.value}`}><span className="muted">{c.kind}: </span><span className="mono">{c.value}</span>{" "}
                  {c.verifiedAt ? <span className="badge b-ok">Verified</span> : <span className="badge b-warn">Unverified</span>}</li>))}</ul>)}
          </section>

          <section aria-labelledby="a-grants"><h3 id="a-grants" className="sm">Role grants</h3>
            {d.grants.length === 0 ? <p className="sm muted">No roles, now or before.</p> : (
              <ul className="sm stack-2" style={{ margin: 0, paddingLeft: "1.1rem" }}>{d.grants.map((g) => {
                const state = g.revokedAt ? <span className="badge b-neutral">Revoked {formatDateTime(g.revokedAt)}</span>
                  : g.expiresAt && new Date(g.expiresAt) <= new Date() ? <span className="badge b-neutral">Expired</span>
                  : <span className="badge b-ok">Active</span>;
                return (
                  <li key={g.id}><b>{g.role}</b> · {g.editionName ?? "Church-wide"} {state}
                    <div className="muted xs">Granted {formatDateTime(g.grantedAt)}{g.grantedByEmail && ` by ${g.grantedByEmail}`}{g.expiresAt && ` · expires ${formatDateTime(g.expiresAt)}`} · “{g.reason}”</div></li>);
              })}</ul>)}
          </section>

          <section aria-labelledby="a-sessions"><h3 id="a-sessions" className="sm">Recent sessions</h3>
            {d.sessions.length === 0 ? <p className="sm muted">Never signed in.</p> : (
              <div className="tbl-wrap"><table className="sm">
                <thead><tr><th>Where</th><th>Started</th><th>Last seen</th><th>State</th></tr></thead>
                <tbody>{d.sessions.map((s) => (
                  <tr key={s.startedAt + s.surface}><td>{s.surface}{s.mfaVerified && <span className="badge b-info" style={{ marginLeft: 6 }}>MFA</span>}</td>
                    <td>{formatDateTime(s.startedAt)}</td><td>{formatDateTime(s.lastSeenAt)}</td>
                    <td>{s.active ? <span className="badge b-ok">Active</span> : <span className="muted">Ended {dt(s.endedAt)}</span>}</td></tr>))}</tbody>
              </table></div>)}
          </section>
        </div>
      )}
    </aside>
  );
}
