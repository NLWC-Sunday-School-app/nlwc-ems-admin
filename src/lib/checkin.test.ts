import { describe, expect, it } from "vitest";
import { buildCheckOut, campRooms, checkinTrend, clockTime, dayLabel, filterOnSite, nextAction, statusLabel } from "./checkin";
import type { CamperPlace, CheckinTrendRow } from "./types";
import type { CheckinRow } from "./types";

const row = (p: Partial<CheckinRow> = {}): CheckinRow => ({
  registrationId: "r", reference: "BB26-0001", personId: "p", name: "Tobi Egwu", age: 9, participationMode: "Day", status: "NotArrived",
  checkedInAt: null, checkedOutAt: null, collectedBy: null, hasHealthFlags: false, blocked: null, ...p,
});

describe("check-in", () => {
  it("filters the not-yet-collected list by type, status and name or reference", () => {
    const rows = [
      row({ registrationId: "a", name: "Tobi Egwu", reference: "BB26-0001-A1", status: "CheckedIn" }),
      row({ registrationId: "b", name: "Ada Obi", reference: "BB26-0002-B2", participationMode: "Camp", status: "CheckedIn" }),
      row({ registrationId: "c", name: "Kemi Ade", reference: "BB26-0003-C3", status: "LatePickup" }),
    ];
    const ids = (f: Partial<Parameters<typeof filterOnSite>[1]>) => filterOnSite(rows, { q: "", mode: "All", status: "All", ...f }).map((r) => r.registrationId);
    expect(ids({})).toEqual(["a", "b", "c"]);
    expect(ids({ mode: "Camp" })).toEqual(["b"]);
    expect(ids({ mode: "Day", status: "LatePickup" })).toEqual(["c"]);
    expect(ids({ q: "  egwu " })).toEqual(["a"]);
    expect(ids({ q: "bb26-0002" })).toEqual(["b"]);
  });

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

describe("check-in trends", () => {
  const t = (p: Partial<CheckinTrendRow>): CheckinTrendRow => ({ mode: "Day", day: "2026-12-21", leftOn: null, latePickup: false, gender: "Male", age: 8, ageBand: "3-9", ...p });
  const trends = {
    today: "2026-12-22", days: ["2026-12-21", "2026-12-22", "2026-12-23"], campers: [],
    rows: [
      t({ leftOn: "2026-12-21" }), t({ gender: "Female", latePickup: true }), t({ day: "2026-12-22", age: 12, ageBand: "10-16" }), t({ day: "2026-12-22", gender: null }),
      t({ mode: "Camp", age: 13, ageBand: "10-16" }), t({ mode: "Camp", gender: "Female", leftOn: "2026-12-22" }), t({ mode: "Camp", day: "2026-12-22" }),
    ],
  };

  it("counts walk-ins each day, collected and late pick-ups, split by gender", () => {
    const { groups, lines, total } = checkinTrend(trends, "Day", "Gender");
    expect(groups.map((g) => g.key)).toEqual(["Male", "Female"]);
    expect(lines.map((l) => [l.day, l.main, l.groups.Male, l.groups.Female, l.left, l.late, l.future])).toEqual([
      ["2026-12-21", 2, 1, 1, 1, 1, false], ["2026-12-22", 2, 1, 0, 0, 0, false], ["2026-12-23", 0, 0, 0, 0, 0, true]]);
    expect(total).toMatchObject({ main: 4, groups: { Male: 2, Female: 1 }, left: 1, late: 1 });
  });

  it("counts campers at camp at the end of each day, split by age group", () => {
    const { groups, lines, total } = checkinTrend(trends, "Camp", "Age");
    expect(groups.map((g) => g.label)).toEqual(["3 to 9", "10 to 16"]);
    expect(lines.slice(0, 2).map((l) => [l.main, l.arrived, l.left, l.groups["10-16"]])).toEqual([[2, 2, 0, 1], [2, 1, 1, 1]]);
    expect(total).toMatchObject({ main: 2, arrived: 3, left: 1 });
  });
});

describe("camp rooms", () => {
  const roomFor = (age: number) => (age <= 11 ? 1 : age <= 13 ? 2 : age <= 15 ? 3 : 4);
  const c = (p: Partial<CamperPlace>): CamperPlace => { const x = { gender: "Male" as const, age: 12, arrivedOn: "2026-12-21", leftOn: null, ...p }; return { room: roomFor(x.age!), ...x }; };
  const campers = [
    c({ age: 9 }), c({ age: 11, arrivedOn: null }), c({ age: 13 }), c({ age: 17, leftOn: "2026-12-22" }), c({ age: 16, arrivedOn: "2026-12-22" }),
    c({ gender: "Female", age: 14 }), c({ gender: "Female", age: 15, arrivedOn: null }), c({ gender: null }),
  ];

  it("puts each camper in a room by side and age, counting who is in it now", () => {
    const { sides, total, unplaced } = campRooms(campers, "now");
    const male = sides.find((s) => s.gender === "Male")!;
    expect(male.rooms.map((r) => [r.label, r.inRoom, r.approved, r.notArrived, r.left])).toEqual([
      ["11 and under", 1, 2, 1, 0], ["12 to 13", 1, 1, 0, 0], ["14 to 15", 0, 0, 0, 0], ["16 and over", 1, 2, 0, 1]]);
    expect(sides.find((s) => s.gender === "Female")!.rooms[2]).toMatchObject({ inRoom: 1, approved: 2, notArrived: 1 });
    expect(total).toMatchObject({ inRoom: 4, approved: 7 });
    expect(unplaced).toEqual({ approved: 1, inRoom: 1 });
  });

  it("counts the rooms as they were at the end of an earlier day", () => {
    const male = campRooms(campers, "2026-12-21").sides[0];
    expect(male.rooms.map((r) => r.inRoom)).toEqual([1, 1, 0, 1]);
  });
});
