import type { SenseRow } from "./types";

export type DecisionAction = "approve" | "reject" | "defer";
export type Availability = { allowed: boolean; why?: string };

/**
 * Which decisions the buttons offer. This only mirrors the API's state machine (backend/dictionary/decision_machine.py) so
 * a button that would be refused is disabled with a reason; the API still decides, and refuses anything not allowed.
 * Nothing here can publish: there is no publish action.
 */
export function availableActions(sense: Pick<SenseRow, "status" | "approval_currency">): Record<DecisionAction, Availability> {
  const published = sense.status === "published";
  const readOnly = "Published senses are read-only here.";
  return {
    approve: published ? { allowed: false, why: readOnly }
      : sense.status === "rejected" ? { allowed: false, why: "A rejected sense must be edited back into review before it can be approved." }
      : sense.status === "approved" && sense.approval_currency === "current" ? { allowed: false, why: "Already approved, and the approval is current." }
      : { allowed: true },
    reject: published ? { allowed: false, why: readOnly }
      : sense.status === "rejected" ? { allowed: false, why: "Already rejected." }
      : { allowed: true },
    defer: published ? { allowed: false, why: readOnly }
      : sense.status === "draft" || sense.status === "in_review" ? { allowed: true }
      : { allowed: false, why: "Only a sense that is unreviewed or in review can be deferred." },
  };
}

export const ACTION_LABEL: Record<DecisionAction, { verb: string; title: string; past: string; needsReason: boolean }> = {
  approve: { verb: "Approve", title: "Approve this sense?", past: "Approved", needsReason: false },
  reject: { verb: "Reject", title: "Reject this sense?", past: "Rejected", needsReason: true },
  defer: { verb: "Defer", title: "Defer this sense?", past: "Deferred", needsReason: true },
};

export function newActionKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
