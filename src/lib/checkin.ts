import type { CheckinRow, CollectorSource, CustodyStatus, ParticipationMode } from "./types";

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
