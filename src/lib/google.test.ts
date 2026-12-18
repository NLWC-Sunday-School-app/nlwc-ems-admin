import { describe, expect, it } from "vitest";
import { googleErrorMessage, googleStartUrl, nextWithoutError } from "./google";

describe("google sign-in helpers", () => {
  it("explains our codes and ignores anything else", () => {
    expect(googleErrorMessage("google_no_account")).toMatch(/No account/);
    expect(googleErrorMessage("google_something_new")).toMatch(/couldn't sign you in/);
    expect(googleErrorMessage("<script>")).toBeNull();
    expect(googleErrorMessage(null)).toBeNull();
  });

  it("starts an admin sign-in and only returns to a path on this site", () => {
    expect(googleStartUrl("/users?page=2")).toBe("/api/v1/auth/google/start?surface=admin&next=%2Fusers%3Fpage%3D2");
    expect(googleStartUrl("//evil.example")).toBe("/api/v1/auth/google/start?surface=admin&next=%2F");
  });

  it("drops the error parameter from where to go back to", () => {
    expect(nextWithoutError("/users", "?error=google_failed&tab=x")).toBe("/users?tab=x");
    expect(nextWithoutError("/", "?error=google_failed")).toBe("/");
  });
});
