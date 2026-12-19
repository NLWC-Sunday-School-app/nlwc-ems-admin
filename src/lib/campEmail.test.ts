import { describe, expect, it } from "vitest";
import { parseNamedMessages, summariseEmailOutcomes } from "./campEmail";

const FAIL = "The approval email was not sent. Check that SendGrid is set up on the server.";

describe("summariseEmailOutcomes", () => {
  it("says a shared failure once, naming the first few children", () => {
    const outcomes = Array.from({ length: 8 }, (_, i) => ({ name: `Child ${i + 1}`, message: FAIL }));
    expect(summariseEmailOutcomes(outcomes, 3)).toEqual([`Not emailed for 8 children (Child 1, Child 2, Child 3 and 5 more). ${FAIL}`]);
  });

  it("counts successes and keeps different failures apart", () => {
    const lines = summariseEmailOutcomes([
      { name: "Ada", message: "Approval email sent to a@x.ng." },
      { name: "Bayo", message: "Approval email sent to b@x.ng." },
      { name: "Chi", message: FAIL },
      { name: "Dami", message: "No approval email was sent: the parent or guardian has no email address." },
    ]);
    expect(lines).toEqual([
      "Approval email sent for 2 children.",
      `Not emailed for 1 child (Chi). ${FAIL}`,
      "Not emailed for 1 child (Dami). No approval email was sent: the parent or guardian has no email address.",
    ]);
  });

  it("is empty when there was nothing to email", () => expect(summariseEmailOutcomes([])).toEqual([]));
});

describe("parseNamedMessages", () => {
  it("splits on the first ': ' only", () =>
    expect(parseNamedMessages(["Caleb Okenwan: No approval email was sent: no address."])).toEqual([{ name: "Caleb Okenwan", message: "No approval email was sent: no address." }]));
});
