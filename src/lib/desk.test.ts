import { describe, expect, it } from "vitest";
import { ageOn, buildDeskRequest, emptyContact, emptyHealth, existingChild, newChild, type DeskForm } from "./desk";

const base = (): DeskForm => ({
  editionId: "ed-1", contactPersonId: null, contactName: "", contact: { ...emptyContact(), givenName: " Chioma ", familyName: "Egwu", dateOfBirth: "1985-05-17", email: " c@example.com " },
  contactDateOfBirth: "", selfAttending: false, selfMode: "Day", selfHealth: emptyHealth(), children: [], emergencyContacts: [], capture: "Verbal", consentsGiven: true,
});

describe("ageOn", () => {
  it("counts whole years, like the API", () => {
    expect(ageOn("2017-05-01", "2026-12-21")).toBe(9);
    expect(ageOn("2016-12-21", "2026-12-21")).toBe(10);
    expect(ageOn("2016-12-22", "2026-12-21")).toBe(9);
    expect(ageOn("", "2026-12-21")).toBeNull();
  });
});

describe("buildDeskRequest", () => {
  it("builds a new adult with a new child and trims what was typed", () => {
    const child = { ...newChild("Egwu"), givenName: "Tobi", dateOfBirth: "2017-05-01", gender: "Male" as const, health: { ...emptyHealth(), none: true }, media: "yes" as const };
    const { body, errors } = buildDeskRequest({ ...base(), children: [child] });
    expect(errors).toEqual([]);
    expect(body).toMatchObject({
      editionId: "ed-1", self: null, consentCapture: "Verbal", consentsGiven: true,
      contact: { givenName: "Chioma", familyName: "Egwu", email: "c@example.com", phone: null },
      children: [{ personId: null, givenName: "Tobi", familyName: "Egwu", gender: "Male", relationship: "Parent", participationMode: "Day", health: { none: true }, mediaConsent: true, collectors: [] }],
    });
  });

  it("sends only the id for an existing adult and child, and no health for online attendance", () => {
    const child = { ...existingChild("kid-1", "Tobi Obi"), mode: "Online" as const };
    const { body, errors } = buildDeskRequest({ ...base(), contactPersonId: "p-1", contactName: "Ada Obi", children: [child], selfAttending: true, selfMode: "Online" });
    expect(errors).toEqual([]);
    expect(body).toMatchObject({ contact: { personId: "p-1" }, self: { participationMode: "Online", health: null }, children: [{ personId: "kid-1", health: null, mediaConsent: null }] });
    expect((body as { children: object[] }).children[0]).not.toHaveProperty("givenName");
  });

  it("needs the adult's date of birth only when the adult is attending too", () => {
    const child = { ...existingChild("kid-1", "Tobi Obi"), mode: "Online" as const };
    const contact = { ...emptyContact(), givenName: "Ada", familyName: "Obi" };
    expect(buildDeskRequest({ ...base(), contact, children: [child] }).errors).toEqual([]);
    expect(buildDeskRequest({ ...base(), contact, children: [child], selfAttending: true, selfMode: "Online" }).errors)
      .toEqual(["Enter the adult's date of birth to register them."]);
    const existing = { ...base(), contactPersonId: "p-1", contactName: "Ada Obi", contactNeedsDateOfBirth: true, children: [child] };
    expect(buildDeskRequest(existing).errors).toEqual([]);
    expect(buildDeskRequest({ ...existing, selfAttending: true, selfMode: "Online" as const }).errors).toEqual(["Enter Ada Obi's date of birth to register them."]);
  });

  it("lists what is missing, naming whose it is", () => {
    const child = { ...newChild("Egwu"), givenName: "Tobi", collectors: [{ name: "Ngozi", relationship: "", phone: "" }] };
    const { errors } = buildDeskRequest({ ...base(), contact: emptyContact(), children: [child], capture: "", consentsGiven: false });
    expect(errors).toEqual([
      "Enter the adult's first name and family name.",
      "Tobi Egwu: enter the first name, family name, date of birth and relationship.",
      "Tobi Egwu: select male or female.",
      "Tobi Egwu: answer the health questions.",
      "Tobi Egwu's pick-up persons: give each person's name, relationship and phone number.",
      "Say how the permissions were given (verbally or on paper).",
      "Confirm that the adult agreed to the permissions.",
    ]);
  });

  it("needs a gender for an existing child who has none on file, and sends it", () => {
    const missing = existingChild("kid-1", "Tobi Obi", true);
    const base1 = { ...base(), contactPersonId: "p-1", contactName: "Ada Obi" };
    expect(buildDeskRequest({ ...base1, children: [{ ...missing, mode: "Online" }] }).errors).toEqual(["Tobi Obi: select male or female."]);
    const { body, errors } = buildDeskRequest({ ...base1, children: [{ ...missing, mode: "Online", gender: "Female" }] });
    expect(errors).toEqual([]);
    expect(body).toMatchObject({ children: [{ personId: "kid-1", gender: "Female" }] });
  });

  it("needs someone attending, and a full health answer for day and camp", () => {
    expect(buildDeskRequest(base()).errors).toContain("Choose who is attending: the adult, their children, or both.");
    const errors = buildDeskRequest({ ...base(), selfAttending: true, selfMode: "Camp", selfHealth: { none: false, conditions: ["other"], allergies: "", notes: "" } }).errors;
    expect(errors).toEqual(["Chioma Egwu: describe the other condition in the notes."]);
  });

  it("drops blank emergency-contact rows", () => {
    const { body } = buildDeskRequest({ ...base(), selfAttending: true, selfMode: "Online", emergencyContacts: [{ name: "", relationship: "", phone: "" }, { name: "Emeka", relationship: "Uncle", phone: "080" }] });
    expect((body as { emergencyContacts: unknown[] }).emergencyContacts).toEqual([{ fullName: "Emeka", relationship: "Uncle", phone: "080" }]);
  });
});
