// Shapes returned by nlwc-ems.api. Kept by hand next to the C# DTOs; regenerate from OpenAPI once a client generator is chosen.

export type Envelope<T> = { success: boolean; message: string | null; code: string | null; data: T };

export type EditionStage = "Draft" | "Preview" | "RegistrationOpen" | "Closed" | "Live" | "Completed" | "Archived";
export type RegistrationWindow = "NotOpen" | "Open" | "Closed";
export type RegistrationState =
  | "Draft" | "ProvisionalPendingClaim" | "Submitted" | "NeedsAction" | "Confirmed" | "Completed" | "Cancelled" | "Rejected" | "Expired";
export type ParticipationMode = "Day" | "Camp" | "Online";
export type Capability = "Accommodation" | "DailyCheckin" | "CampReview" | "StudioRequests" | "ParentForum" | "PaidRegistration" | "OnsiteRegistration";
export type RateKind = "Amount" | "Free";

export type Me = { personId: string; surface: string; mfaVerified: boolean; emailVerified: boolean; mfaEnrolled: boolean };

/** One row of `edition/mine`: what the switcher needs, for any role that holds a grant. */
export type EditionSummary = { id: string; slug: string; code: string; name: string; startsOn: string; endsOn: string; stage: EditionStage | null };
export type LoginResult = { csrfToken: string; mfaVerified: boolean; emailVerified: boolean };
export type Permission = { code: string; editionId: string | null };
export type AccessMe = { mfaVerified: boolean; permissions: Permission[] };

export type EditionCapability = { capability: Capability; enabled: boolean };
export type EventDay = { day: string; label: string | null };
export type Edition = {
  id: string;
  slug: string;
  code: string;
  name: string;
  timezone: string;
  startsOn: string;
  endsOn: string;
  ageReferenceDate: string;
  minAge?: number | null;
  maxAge?: number | null;
  campMinAge: number | null;
  campMaxAge: number | null;
  campCapacity: number | null;
  pickupWindowStart: string | null;
  pickupWindowEnd: string | null;
  visibility: string;
  registrationWindow: RegistrationWindow;
  liveState: string;
  stage: EditionStage | null;
  venue: { name: string; address: string | null } | null;
  days: EventDay[];
  capabilities: EditionCapability[];
};

export type CreateEditionInput = {
  templateCode: string;
  slug: string;
  code: string;
  name: string;
  startsOn: string;
  endsOn: string;
  venueName?: string;
  venueAddress?: string;
  minAge?: number | null;
  maxAge?: number | null;
  campMinAge?: number | null;
  campMaxAge?: number | null;
  campCapacity?: number | null;
  pickupWindowStart?: string | null;
  pickupWindowEnd?: string | null;
};

export type UpdateEditionInput = {
  name: string;
  slug?: string | null;
  startsOn?: string | null;
  endsOn?: string | null;
  venueName?: string | null;
  venueAddress?: string | null;
  minAge: number | null;
  maxAge: number | null;
  campMinAge: number | null;
  campMaxAge: number | null;
  campCapacity: number | null;
  pickupWindowStart: string | null;
  pickupWindowEnd: string | null;
};

export type RateVersion = {
  versionId: string;
  version: number;
  state: "Draft" | "Approved" | "Published" | "Retired";
  draftedBy: string;
  approvedBy: string | null;
  approvedAt: string | null;
  publishedAt: string | null;
  note: string | null;
  rules: RateRuleInput[];
};

export type StaffLookup = { accountId: string; email: string; givenName: string; familyName: string };

/** A sign-in account in the users list. `status` Inactive means disabled. */
export type StaffAccount = {
  accountId: string;
  personId: string;
  email: string;
  givenName: string;
  familyName: string;
  status: "Active" | "Inactive";
  locked: boolean;
  lockedUntil: string | null;
  hasPassword: boolean;
  hasGoogle: boolean;
  emailVerified: boolean;
  mfaEnabled: boolean;
  dateCreated: string;
  lastSeenAt: string | null;
  roles: string[];
};

export type StaffAccountDetail = {
  account: StaffAccount;
  middleName: string | null;
  dateOfBirth: string | null;
  gender: "Male" | "Female" | null;
  maritalStatus: string | null;
  city: string | null;
  country: string | null;
  failedLogins: number;
  mfaConfirmedAt: string | null;
  contacts: { kind: "Email" | "Phone"; value: string; verifiedAt: string | null }[];
  grants: { id: string; role: string; editionName: string | null; reason: string; grantedByEmail: string | null; grantedAt: string; expiresAt: string | null; revokedAt: string | null }[];
  sessions: { surface: "Web" | "Admin" | "Checkin"; startedAt: string; lastSeenAt: string; endedAt: string | null; active: boolean; mfaVerified: boolean }[];
};

export type RateRuleInput = {
  ageMin: number;
  ageMax: number | null;
  participationMode: ParticipationMode | null;
  accommodationCategory?: string | null;
  kind: RateKind;
  amountKobo: number | null;
};

export type Pager<T> = { page: number; max: number; count: number; data: T[] };

export type StaffRegistration = {
  id: string;
  reference: string;
  personId: string;
  givenName: string;
  familyName: string;
  gender: Gender | null;
  state: RegistrationState;
  participationMode: ParticipationMode;
  ageBand: string | null;
  hasHealthFlags: boolean | null;
  dateCreated: string;
  consents: { kind: string; accepted: boolean }[];
  registrantName: string | null;
};

export type StaffRegistrationDetail = {
  id: string;
  reference: string;
  editionId: string;
  state: RegistrationState;
  participationMode: ParticipationMode;
  ageBand: string | null;
  ageOnReferenceDate: number | null;
  dateCreated: string;
  hasHealthFlags: boolean | null;
  cancellable: boolean;
  person: { personId: string; givenName: string; familyName: string; dateOfBirth: string | null; gender: string | null; country: string | null; city: string | null };
  actors: { personId: string; name: string; role: string }[];
  /** `capturedVia` is set when staff recorded the answer at the registration desk. */
  consents: { kind: string; accepted: boolean; documentVersion: number; at: string; capturedVia: "Verbal" | "Paper" | null }[];
  emergencyContacts: { fullName: string; relationship: string }[];
  history: { from: RegistrationState | null; to: RegistrationState; actor: string | null; reason: string | null; at: string }[];
};

export type Gender = "Male" | "Female";
export type AgeGenderCount = { mode: ParticipationMode; age: number; gender: Gender | null; count: number };

export type StaffDashboard = {
  total: number;
  byState: Partial<Record<RegistrationState, number>>;
  byMode: Partial<Record<ParticipationMode, number>>;
  byAgeBand: Record<string, number>;
  byAgeAndGender: AgeGenderCount[];
  needsAction: number;
  staleDrafts: number;
};

export type Health = { none: boolean; conditions: string[]; allergies: string | null; notes: string | null } | null;

export type RolePermission = { resource: string; level: string };
export type Role = { id: string; key: string; name: string; permissions: RolePermission[] };
export type RoleGrant = {
  id: string;
  accountId: string;
  roleId: string;
  editionId: string | null;
  grantedBy: string;
  reason: string;
  expiresAt: string | null;
  revokedAt: string | null;
  dateCreated: string;
  role: { key: string; name: string } | null;
};

export type AuditEvent = {
  seq: number;
  id: string;
  occurredAt: string;
  actorAccountId: string | null;
  action: string;
  entityType: string;
  recordId: string | null;
  displayName: string | null;
  editionId: string | null;
  reason: string | null;
  detail: string;
  hash: string;
};

export type PersonSummary = { id: string; givenName: string; familyName: string; dateOfBirth: string | null; city: string | null; country: string | null; registrations: number };
export type PersonDetail = {
  person: PersonSummary;
  gender: Gender | null;
  middleName: string | null;
  /** The sign-in email when hasAccount, otherwise the email they gave (e.g. at the desk). */
  email: string | null;
  emailVerified: boolean;
  phone: string | null;
  hasAccount: boolean;
  /** Holds a staff role now: only a Super Admin can change their sign-in email. */
  isStaff: boolean;
  relations: { relation: "Spouse" | "Guardian" | "Dependant"; personId: string; name: string }[];
  registrations: { id: string; reference: string; editionName: string; state: RegistrationState; mode: ParticipationMode }[];
  /** Set when this record was merged into another; the record is then empty and inactive. */
  mergedInto: { personId: string; name: string } | null;
};
export type MergeResult = { survivorPersonId: string; moved: Record<string, number> };
export type DuplicatePair = { a: PersonSummary; b: PersonSummary };

export type CampDecisionKind = "Approved" | "Waitlisted" | "Declined";
export type CampQueueItem = {
  registrationId: string; reference: string; personId: string; givenName: string; familyName: string; age: number | null;
  state: RegistrationState; guardianConsentGiven: boolean; hasHealthFlags: boolean | null;
  decision: CampDecisionKind | null; decisionReason: string | null; decidedAt: string | null;
};
/** One page of the camp queue. `approved` and `count` cover the whole queue, not just this page. */
export type CampQueue = { capacity: number | null; approved: number; page: number; max: number; count: number; rows: CampQueueItem[] };
export type CampBulkDecisionResult = { decided: number; unchanged: number; emailMessages: string[] };
export type CampResendResult = { sent: number; notApproved: number; failed: { registrationId: string; name: string; message: string }[] };

/** The registration desk: an adult and their family as the desk sees them for one edition. `reference` is a live registration, if any. */
export type DeskFamily = {
  personId: string; givenName: string; familyName: string; dateOfBirth: string | null; hasEmail: boolean; reference: string | null;
  dependants: { personId: string; givenName: string; familyName: string; dateOfBirth: string | null; gender: "Male" | "Female" | null; relationship: string; reference: string | null }[];
  emergencyContacts: { fullName: string; relationship: string }[];
};
export type DeskResult = {
  contactPersonId: string;
  registrations: { registrationId: string; reference: string; personId: string; name: string; participationMode: ParticipationMode; state: RegistrationState; holdsPass: boolean; campApproved: boolean }[];
  emailMessage: string | null;
};

/** Child check-in. For a camper, CheckedIn means at camp and CheckedOut means left camp. */
export type CustodyStatus = "NotArrived" | "CheckedIn" | "CheckedOut" | "LatePickup";
export type CollectorSource = "Guardian" | "PickupPerson" | "Collector" | "Unlisted";
export type CheckinRow = {
  registrationId: string; reference: string; personId: string; name: string; age: number | null; participationMode: ParticipationMode;
  status: CustodyStatus; checkedInAt: string | null; checkedOutAt: string | null; collectedBy: string | null; hasHealthFlags: boolean; blocked: string | null;
};
export type CheckinRoster = { day: string; today: string; isEventDay: boolean; days: string[]; rows: CheckinRow[] };
export type AllowedCollector = { source: CollectorSource; id: string; name: string; relationship: string; phone: string | null };
export type CheckinChild = {
  child: CheckinRow; day: string; broughtBy: string | null; checkedInByName: string | null; checkedOutByName: string | null;
  collectorRelationship: string | null; collectorSource: CollectorSource | null; releaseReason: string | null; collectors: AllowedCollector[];
};
export type CustodyActionResult = { child: CheckinRow; emailMessage: string | null };
/** One walk-in day or camp stay, without names: the dashboard's check-in trends. */
export type CheckinTrendRow = { mode: "Day" | "Camp"; day: string; leftOn: string | null; latePickup: boolean; gender: Gender | null; age: number | null; ageBand: string | null };
/** An approved camper, without a name: arrival and departure as local days. */
export type CamperPlace = { gender: Gender | null; age: number | null; room: number | null; arrivedOn: string | null; leftOn: string | null };
export type CheckinTrends = { today: string; days: string[]; rows: CheckinTrendRow[]; campers: CamperPlace[] };

export type CampRoomOccupant = {
  registrationId: string; name: string; reference: string; age: number | null; status: "InRoom" | "NotArrived" | "Left";
  checkedInAt: string | null; checkedOutAt: string | null; parentName: string | null; hasHealthFlags: boolean | null;
};
export type CampRoomList = { gender: Gender; room: number; roomLabel: string; at: string | null; today: string; rows: CampRoomOccupant[] };

export type CheckinSummary = {
  day: string; today: string;
  walkIn: { expected: number; notArrived: number; onSite: number; checkedOut: number; latePickup: number };
  camp: { expected: number; notArrived: number; onSite: number; departed: number };
  onSite: CheckinRow[];
};
