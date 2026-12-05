import { DESLOP_CHECK_MIN_AGENT_VERSION, REVIEW_TASKS_MIN_AGENT_VERSION } from "@omniralph/shared";
import { describe, expect, it } from "vitest";
import { runSpecMinAgentVersion } from "./job";

const review = { taskType: "review" } as const;
const query = { taskType: "query" } as const;

describe("runSpecMinAgentVersion", () => {
  it("needs a deslop-capable agent for a deslop pass", () => {
    const context = { pass: { checkType: "deslop", number: 1 } };
    expect(runSpecMinAgentVersion(review, null, context)).toBe(DESLOP_CHECK_MIN_AGENT_VERSION);
  });

  it("needs a deslop-capable agent to verify a deslop pass", () => {
    const context = { verification: { checkType: "deslop", deslop: true, pass: 2 } };
    expect(runSpecMinAgentVersion(query, null, context)).toBe(DESLOP_CHECK_MIN_AGENT_VERSION);
  });

  it("keeps a higher minimum a deslop pass also needs", () => {
    const context = { pass: { checkType: "deslop" } };
    expect(runSpecMinAgentVersion(review, "9.0.0", context)).toBe("9.0.0");
  });

  it("leaves other check types' passes and verifications as they were", () => {
    for (const checkType of ["security", "stability", "maintainability"]) {
      expect(runSpecMinAgentVersion(review, null, { pass: { checkType } })).toBe(
        REVIEW_TASKS_MIN_AGENT_VERSION,
      );
      expect(runSpecMinAgentVersion(review, null, { verification: { checkType } })).toBe(
        REVIEW_TASKS_MIN_AGENT_VERSION,
      );
    }
    expect(runSpecMinAgentVersion(review, null, { pass: null, verification: "deslop" })).toBe(
      REVIEW_TASKS_MIN_AGENT_VERSION,
    );
  });
});
