import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { useSession } from "../lib/session";
import type { Pager, StaffAccount } from "../lib/types";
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

  useEffect(() => { setPage(0); }, [search, staffOnly]);

  const list = useQuery({
    queryKey: ["accounts", search, staffOnly, page], enabled: canView, placeholderData: (prev) => prev,
    queryFn: () => api.get<Pager<StaffAccount>>("admin/account", { q: search, staffOnly, page, max: PAGE }),
  });

  if (!canView) return <section><div className="page-h"><div><h1>Users</h1></div></div><Forbidden need="staff:view" /></section>;

  const rows = list.data?.data ?? [];

  return (
    <section>
      <div className="page-h"><div><h1>Users</h1><p>Every account that can sign in, on the public site or here. Roles are granted under Staff &amp; roles.</p></div></div>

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
            <thead><tr><th>Name</th><th>Email</th><th>Sign-in</th><th>Roles</th><th>Status</th><th>Last seen</th><th>Joined</th></tr></thead>
            <tbody>{rows.map((a) => (
              <tr key={a.accountId}>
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
    </section>
  );
}
