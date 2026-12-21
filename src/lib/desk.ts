// The registration desk form: its state, and the request body it becomes. Kept free of React so it can be tested on its own.
import type { ParticipationMode } from "./types";

export type ConsentCapture = "Verbal" | "Paper";
export type Gender = "Male" | "Female";
export type GuardianRelationship = "Parent" | "LegalGuardian" | "Grandparent" | "OtherRelative";

export const RELATIONSHIP_LABEL: Record<GuardianRelationship, string> = {
  Parent: "Parent", LegalGuardian: "Legal guardian", Grandparent: "Grandparent", OtherRelative: "Other relative",
};

/** The health questions as the desk asks them: "none", or what to look out for. */
export type HealthDraft = { none: boolean | null; conditions: string[]; allergies: string; notes: string };
export const emptyHealth = (): HealthDraft => ({ none: null, conditions: [], allergies: "", notes: "" });

export type PersonDraft = { name: string; relationship: string; phone: string };
export const emptyPerson = (): PersonDraft => ({ name: "", relationship: "", phone: "" });

/** A child on the form: one of the adult's dependants (`personId`) or a new one (the name fields). */
export type ChildDraft = {
  key: string;
  personId: string | null;
  label: string;
  givenName: string;
  familyName: string;
  dateOfBirth: string;
  gender: Gender | "";
  /** An existing child with no gender on file: the desk must fill it in. */
  needsGender: boolean;
  relationship: GuardianRelationship | "";
  mode: ParticipationMode;
  health: HealthDraft;
  media: "" | "yes" | "no";
  collectors: PersonDraft[];
};

export type NewContactDraft = { givenName: string; familyName: string; middleName: string; dateOfBirth: string; gender: Gender | ""; email: string; phone: string };
export const emptyContact = (): NewContactDraft => ({ givenName: "", familyName: "", middleName: "", dateOfBirth: "", gender: "", email: "", phone: "" });

export type DeskForm = {
  editionId: string;
  /** An existing person, or null for a new one described by `contact`. */
  contactPersonId: string | null;
  contactName: string;
  contact: NewContactDraft;
  /** Only for an existing person who has no date of birth on file. */
  contactDateOfBirth: string;
  /** True when the existing person has no date of birth on file. */
  contactNeedsDateOfBirth?: boolean;
  selfAttending: boolean;
  selfMode: ParticipationMode;
  selfHealth: HealthDraft;
  children: ChildDraft[];
  emergencyContacts: PersonDraft[];
  capture: ConsentCapture | "";
  consentsGiven: boolean;
};

export const isPhysical = (mode: ParticipationMode) => mode === "Day" || mode === "Camp";

let seq = 0;
export const newChild = (familyName = ""): ChildDraft => ({
  key: `new-${++seq}`, personId: null, label: "", givenName: "", familyName, dateOfBirth: "", gender: "", needsGender: false, relationship: "Parent",
  mode: "Day", health: emptyHealth(), media: "", collectors: [],
});

export const existingChild = (personId: string, label: string, needsGender = false): ChildDraft => ({ ...newChild(), key: personId, personId, label, needsGender });

/** Whole years on `on` (both ISO dates), the same convention as the API. Null when either date is missing or invalid. */
export function ageOn(dob: string, on: string): number | null {
  const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
  const o = /^(\d{4})-(\d{2})-(\d{2})$/.exec(on);
  if (!b || !o) return null;
  const [by, bm, bd] = b.slice(1).map(Number);
  const [oy, om, od] = o.slice(1).map(Number);
  return oy - by - (om < bm || (om === bm && od < bd) ? 1 : 0);
}

const trimmed = (s: string) => s.trim() || null;

function healthBody(h: HealthDraft, who: string, errors: string[]) {
  if (h.none === null) { errors.push(`${who}: answer the health questions.`); return null; }
  if (h.none) return { none: true };
  if (h.conditions.length === 0 && !h.allergies.trim() && !h.notes.trim()) errors.push(`${who}: choose the conditions, or give allergies or care notes.`);
  if (h.conditions.includes("other") && !h.notes.trim()) errors.push(`${who}: describe the other condition in the notes.`);
  return { none: false, conditions: h.conditions, allergies: trimmed(h.allergies), notes: trimmed(h.notes) };
}

function people(list: PersonDraft[], who: string, errors: string[]) {
  return list.filter((p) => p.name.trim() || p.phone.trim() || p.relationship.trim()).map((p) => {
    if (!p.name.trim() || !p.relationship.trim() || !p.phone.trim()) errors.push(`${who}: give each person's name, relationship and phone number.`);
    return { fullName: p.name.trim(), relationship: p.relationship.trim(), phone: p.phone.trim() };
  });
}

/** The API request for the form, and what is still missing. The API checks everything again; this only saves a round trip. */
export function buildDeskRequest(f: DeskForm): { body: unknown; errors: string[] } {
  const errors: string[] = [];
  let contact: Record<string, unknown>;
  if (f.contactPersonId) {
    contact = { personId: f.contactPersonId, dateOfBirth: trimmed(f.contactDateOfBirth) };
    if (f.selfAttending && f.contactNeedsDateOfBirth && !f.contactDateOfBirth) errors.push(`Enter ${f.contactName}'s date of birth to register them.`);
  } else {
    const c = f.contact;
    if (!c.givenName.trim() || !c.familyName.trim()) errors.push("Enter the adult's first name and family name.");
    // The adult's date of birth is needed only when they are attending too.
    if (f.selfAttending && !c.dateOfBirth) errors.push("Enter the adult's date of birth to register them.");
    contact = {
      givenName: c.givenName.trim(), familyName: c.familyName.trim(), middleName: trimmed(c.middleName), dateOfBirth: c.dateOfBirth || null,
      gender: c.gender || null, email: trimmed(c.email), phone: trimmed(c.phone),
    };
  }

  const adult = f.contactPersonId ? f.contactName : `${f.contact.givenName.trim()} ${f.contact.familyName.trim()}`.trim() || "The adult";
  const self = f.selfAttending
    ? { participationMode: f.selfMode, health: isPhysical(f.selfMode) ? healthBody(f.selfHealth, adult, errors) : null }
    : null;

  const children = f.children.map((c) => {
    const who = c.personId ? c.label : `${c.givenName.trim()} ${c.familyName.trim()}`.trim() || "A new child";
    if (!c.personId && (!c.givenName.trim() || !c.familyName.trim() || !c.dateOfBirth || !c.relationship))
      errors.push(`${who}: enter the first name, family name, date of birth and relationship.`);
    if ((!c.personId || c.needsGender) && !c.gender) errors.push(`${who}: select male or female.`);
    return {
      personId: c.personId,
      ...(c.personId ? (c.needsGender ? { gender: c.gender || null } : {}) : { givenName: c.givenName.trim(), familyName: c.familyName.trim(), dateOfBirth: c.dateOfBirth || null, gender: c.gender || null, relationship: c.relationship || null }),
      participationMode: c.mode,
      health: isPhysical(c.mode) ? healthBody(c.health, who, errors) : null,
      mediaConsent: c.media === "" ? null : c.media === "yes",
      collectors: people(c.collectors, `${who}'s pick-up persons`, errors),
    };
  });

  if (!self && children.length === 0) errors.push("Choose who is attending: the adult, their children, or both.");
  if (!f.capture) errors.push("Say how the permissions were given (verbally or on paper).");
  if (!f.consentsGiven) errors.push("Confirm that the adult agreed to the permissions.");

  return {
    body: {
      editionId: f.editionId, contact, self, children,
      emergencyContacts: people(f.emergencyContacts, "Emergency contacts", errors),
      consentCapture: f.capture || null, consentsGiven: f.consentsGiven,
    },
    errors: [...new Set(errors)],
  };
}
