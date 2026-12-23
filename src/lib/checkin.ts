import type { CamperPlace, CheckinRow, CheckinTrends, CollectorSource, CustodyStatus, ParticipationMode } from "./types";

/** What the gate calls each status. A camper is "at camp", not "checked in for the day". */
export function statusLabel(mode: ParticipationMode, status: CustodyStatus): string {
  if (mode === "Camp") return status === "NotArrived" ? "Not arrived" : status === "CheckedOut" ? "Left camp" : "At camp";
  return { NotArrived: "Not arrived", CheckedIn: "Checked in", CheckedOut: "Checked out", LatePickup: "Late pick-up" }[status];
}

export const STATUS_BADGE: Record<CustodyStatus, string> = { NotArrived: "b-neutral", CheckedIn: "b-ok", CheckedOut: "b-info", LatePickup: "b-bad" };

export const SOURCE_LABEL: Record<CollectorSource, string> = {
  Guardian: "Parent or guardian", PickupPerson: "Pick-up person", Collector: "Named collector", Unlisted: "Not on the list (supervisor)",
};

/** The one action the gate offers for a child on the chosen day, or null with nothing to do. Check-in only happens today. */
export function nextAction(row: CheckinRow, day: string, today: string): "in" | "out" | null {
  if (row.blocked) return null;
  if (row.status === "NotArrived") return day === today ? "in" : null;
  if (row.status === "CheckedIn" || row.status === "LatePickup") return "out";
  return null;
}

export type CheckOutChoice =
  | { kind: "listed"; source: Exclude<CollectorSource, "Unlisted">; id: string }
  | { kind: "unlisted"; name: string; relationship: string; reason: string };

/** Turns the checkout form into the API body, or the problems to fix first. Never a release without the identity check. */
export function buildCheckOut(choice: CheckOutChoice | null, identityVerified: boolean, day: string, today: string) {
  const errors: string[] = [];
  if (!choice) errors.push("Choose who is collecting the child.");
  if (choice?.kind === "unlisted") {
    if (!choice.name.trim()) errors.push("Enter the adult’s full name.");
    if (!choice.relationship.trim()) errors.push("Enter how they are related to the child.");
    if (!choice.reason.trim()) errors.push("Say why this adult may take the child.");
  }
  if (!identityVerified) errors.push("Check the adult’s identity and tick the box.");
  if (errors.length || !choice) return { body: null, errors };
  const base = { identityVerified: true, day: day === today ? undefined : day };
  const body = choice.kind === "listed"
    ? { ...base, source: choice.source, sourceId: choice.id }
    : { ...base, source: "Unlisted" as const, unlistedName: choice.name.trim(), unlistedRelationship: choice.relationship.trim(), reason: choice.reason.trim() };
  return { body, errors };
}

/** "8:42am" in the browser's time (the gate's devices are in Lagos with the event). */
export function clockTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const h = d.getHours();
  return `${h % 12 === 0 ? 12 : h % 12}:${String(d.getMinutes()).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
}

/** "Mon 21 Dec" for a "2026-12-21" day. */
export function dayLabel(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

export type TrendBreakdown = "None" | "Gender" | "Age";
export const AGE_GROUP_LABEL: Record<string, string> = { "under-3": "Under 3", "3-9": "3 to 9", "10-16": "10 to 16", "17+": "17 and over" };

export type TrendDay = {
  day: string;
  /** After today: nothing to count yet. */
  future: boolean;
  /** Walk-in: checked in that day. Camp: at camp at the end of that day (now, for today). */
  main: number;
  /** The main figure split by the chosen breakdown. */
  groups: Record<string, number>;
  /** Walk-in: checked in that day. Camp: arrived that day. */
  arrived: number;
  /** Walk-in: collected. Camp: left camp that day. */
  left: number;
  /** Walk-in only: never collected that day. */
  late: number;
};

/** The dashboard's check-in table: one line per event day (and any other day someone was checked in), for walk-ins or campers,
 *  optionally split by gender or age group. Gender splits leave out anyone with no gender on file, like the age table. */
export function checkinTrend(t: CheckinTrends, mode: "Day" | "Camp", by: TrendBreakdown) {
  const rows = t.rows.filter((r) => r.mode === mode);
  const groupOf = (r: CheckinTrends["rows"][number]): string | null =>
    by === "Gender" ? r.gender : by === "Age" ? (r.ageBand ?? "unknown") : null;
  const order = by === "Gender" ? ["Male", "Female"] : by === "Age" ? [...Object.keys(AGE_GROUP_LABEL), "unknown"] : [];
  const present = new Set(rows.map(groupOf).filter((g): g is string => g !== null));
  const groups = order.filter((g) => by === "Gender" || present.has(g))
    .map((key) => ({ key, label: by === "Age" ? (AGE_GROUP_LABEL[key] ?? "Age not known") : key }));
  const split = (list: typeof rows) => {
    const out: Record<string, number> = Object.fromEntries(groups.map((g) => [g.key, 0]));
    for (const r of list) { const g = groupOf(r); if (g !== null && g in out) out[g]++; }
    return out;
  };

  const days = [...new Set([...t.days, ...rows.map((r) => r.day)])].sort();
  const lines: TrendDay[] = days.map((day) => {
    const arrivedRows = rows.filter((r) => r.day === day);
    const leftCount = rows.filter((r) => (mode === "Day" ? r.day === day : r.leftOn === day) && r.leftOn !== null).length;
    const mainRows = mode === "Day" ? arrivedRows : rows.filter((r) => r.day <= day && (r.leftOn === null || r.leftOn > day));
    return {
      day, future: day > t.today, main: mainRows.length, groups: split(mainRows), arrived: arrivedRows.length, left: leftCount,
      late: arrivedRows.filter((r) => r.latePickup).length,
    };
  });
  // Walk-ins add up over the days (child-days); for camp the last column is who is at camp now.
  const nowRows = mode === "Day" ? rows : rows.filter((r) => r.leftOn === null);
  const total = {
    main: nowRows.length, groups: split(nowRows), arrived: rows.length, left: rows.filter((r) => r.leftOn !== null).length,
    late: rows.filter((r) => r.latePickup).length,
  };
  return { groups, lines, total };
}

/** The camp's rooms: four on each side (male and female), by age at the event. The API places each camper (CustodyRules.CampRooms);
 *  these are the names. */
export const CAMP_ROOMS: { room: number; label: string }[] = [
  { room: 1, label: "11 and under" }, { room: 2, label: "12 to 13" }, { room: 3, label: "14 to 15" }, { room: 4, label: "16 and over" },
];
export const CAMP_SIDES = ["Male", "Female"] as const;

export type RoomCount = {
  /** In the room at that moment: arrived and not yet left. */
  inRoom: number;
  /** Every approved camper the room is for. */
  approved: number;
  notArrived: number;
  left: number;
};

/** How many campers are in each room at a moment: "now", or the end of a given day. Campers with no gender or age on file
 *  cannot be placed and are counted apart. */
export function campRooms(campers: CamperPlace[], at: "now" | string) {
  const inCamp = (c: CamperPlace) => at === "now"
    ? c.arrivedOn !== null && c.leftOn === null
    : c.arrivedOn !== null && c.arrivedOn <= at && (c.leftOn === null || c.leftOn > at);
  const count = (list: CamperPlace[]): RoomCount => ({
    inRoom: list.filter(inCamp).length, approved: list.length,
    notArrived: list.filter((c) => c.arrivedOn === null).length, left: list.filter((c) => c.leftOn !== null).length,
  });
  const placed = campers.filter((c) => c.gender !== null && c.room !== null);
  const sides = CAMP_SIDES.map((gender) => {
    const mine = placed.filter((c) => c.gender === gender);
    return {
      gender, total: count(mine),
      rooms: CAMP_ROOMS.map((room) => ({ ...room, ...count(mine.filter((c) => c.room === room.room)) })),
    };
  });
  const unplaced = campers.filter((c) => c.gender === null || c.room === null);
  return { sides, total: count(placed), unplaced: { approved: unplaced.length, inRoom: unplaced.filter(inCamp).length } };
}

export type OnSiteFilter = { q: string; mode: "All" | "Day" | "Camp"; status: "All" | "CheckedIn" | "LatePickup" };

/** The "not yet collected" filters: type, status, and text in the name or reference (case ignored). The API's export applies the same. */
export function filterOnSite(rows: CheckinRow[], f: OnSiteFilter): CheckinRow[] {
  const needle = f.q.trim().toLowerCase();
  return rows.filter((r) => (f.mode === "All" || r.participationMode === f.mode) && (f.status === "All" || r.status === f.status)
    && (!needle || r.name.toLowerCase().includes(needle) || r.reference.toLowerCase().includes(needle)));
}
