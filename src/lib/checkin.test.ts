import { describe, expect, it } from "vitest";
import { buildCheckOut, clockTime, dayLabel, nextAction, statusLabel } from "./checkin";
import type { CheckinRow } from "./types";

const row = (p: Partial<CheckinRow> = {}): CheckinRow => ({
  registrationId: "r", reference: "BB26-0001", personId: "p", name: "Tobi Egwu", age: 9, participationMode: "Day", status: "NotArrived",
  checkedInAt: null, checkedOutAt: null, collectedBy: null, hasHealthFlags: false, blocked: null, ...p,
});

describe("check-in", () => {
  it("names a camper's status as camp, not as a day", () => {
    expect(statusLabel("Camp", "CheckedIn")).toBe("At camp");
    expect(statusLabel("Camp", "CheckedOut")).toBe("Left camp");
    expect(statusLabel("Day", "LatePickup")).toBe("Late pick-up");
  });

  it("offers check-in only today, check-out while inside, and nothing for a blocked child", () => {
    expect(nextAction(row(), "2026-12-21", "2026-12-21")).toBe("in");
    expect(nextAction(row(), "2026-12-20", "2026-12-21")).toBeNull();
    expect(nextAction(row({ status: "LatePickup" }), "2026-12-20", "2026-12-21")).toBe("out");
    expect(nextAction(row({ status: "CheckedOut" }), "2026-12-21", "2026-12-21")).toBeNull();
    expect(nextAction(row({ blocked: "Camp request not reviewed yet." }), "2026-12-21", "2026-12-21")).toBeNull();
  });

  it("never builds a release without the identity check, and needs a reason for an unlisted adult", () => {
    expect(buildCheckOut({ kind: "listed", source: "Guardian", id: "g" }, false, "2026-12-21", "2026-12-21").body).toBeNull();
    expect(buildCheckOut(null, true, "2026-12-21", "2026-12-21").errors).toContain("Choose who is collecting the child.");
    expect(buildCheckOut({ kind: "listed", source: "Guardian", id: "g" }, true, "2026-12-21", "2026-12-21").body)
      .toEqual({ identityVerified: true, day: undefined, source: "Guardian", sourceId: "g" });
    expect(buildCheckOut({ kind: "listed", source: "Collector", id: "c" }, true, "2026-12-20", "2026-12-21").body).toMatchObject({ day: "2026-12-20" });
    const unlisted = buildCheckOut({ kind: "unlisted", name: " Bola Ade ", relationship: "Neighbour", reason: "" }, true, "2026-12-21", "2026-12-21");
    expect(unlisted.body).toBeNull();
    expect(unlisted.errors).toEqual(["Say why this adult may take the child."]);
    expect(buildCheckOut({ kind: "unlisted", name: " Bola Ade ", relationship: "Neighbour", reason: "Mum phoned" }, true, "2026-12-21", "2026-12-21").body)
      .toMatchObject({ source: "Unlisted", unlistedName: "Bola Ade", reason: "Mum phoned" });
  });

  it("formats times and days for the gate", () => {
    expect(clockTime(new Date(2026, 11, 21, 8, 42).toISOString())).toBe("8:42am");
    expect(clockTime(new Date(2026, 11, 21, 12, 5).toISOString())).toBe("12:05pm");
    expect(dayLabel("2026-12-21")).toBe("Mon 21 Dec");
  });
});
