import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { createGitHub } from '../../src/github/index.ts';
import { openHistory, type History } from '../../src/history/index.ts';
import { ingest } from '../../src/ingestion/index.ts';
import { startFakeGitHub } from './fake-github.ts';
import type { Scenario } from './scenario.ts';

export interface IngestedHistory {
  history: History;
  snapshotDate: Date;
}

/**
 * Builds a history the only way one is built (ADR 0003): the real ingestion of
 * `scenario`, served by the fake GitHub as it stood at `at`, by default an hour
 * after its last change. The history lives in a temporary file the test's end
 * removes.
 */
export async function historyFrom(t: TestContext, scenario: Scenario, at?: string): Promise<IngestedHistory> {
  const last = Math.max(...scenario.changes.map((change) => Date.parse(change.at)));
  const github = await startFakeGitHub(scenario, at ?? new Date(last + 3_600_000));
  const history = temporaryHistory(t);
  try {
    const { snapshotDate } = await ingest({
      repository: scenario.repository,
      history,
      github: createGitHub({ baseUrl: github.url }),
    });
    return { history, snapshotDate };
  } finally {
    await github.close();
  }
}

/** An empty history in a temporary file, closed and removed when the test ends. */
export function temporaryHistory(t: TestContext): History {
  const dir = mkdtempSync(join(tmpdir(), 'issue-triage-assistant-history-'));
  const history = openHistory(join(dir, 'history.db'));
  t.after(() => {
    history.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  return history;
}
