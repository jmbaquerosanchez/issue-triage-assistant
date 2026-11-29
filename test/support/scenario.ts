// The scenario language (ADR 0003): a synthetic repository as a list of typed,
// dated changes, each made by an account. The fake GitHub serves it as it stood
// at an instant, and `historyFrom` ingests it through the real ingestion.
//
// Text in scenarios is invented, never taken from a target repository.

/** A GitHub account, which makes changes. */
export interface Account {
  login: string;
}

export type CloseReason = 'completed' | 'not_planned' | 'duplicate';

export type ScenarioChange =
  | { type: 'opened'; issue: number; at: string; by: Account; title: string; body: string }
  | { type: 'closed'; issue: number; at: string; by: Account; reason: CloseReason };

export interface Scenario {
  /** `owner/repo`. */
  repository: string;
  /** In any order: the fake applies each one at its date. */
  changes: readonly ScenarioChange[];
}

export function account(login: string): Account {
  return { login };
}

/** An issue opened at `at`, an ISO instant to the second. */
export function opened(
  issue: number,
  at: string,
  by: Account,
  text: { title: string; body?: string },
): ScenarioChange {
  return { type: 'opened', issue, at, by, title: text.title, body: text.body ?? '' };
}

/** An issue closed at `at` with its state reason. */
export function closed(issue: number, at: string, by: Account, reason: CloseReason): ScenarioChange {
  return { type: 'closed', issue, at, by, reason };
}
