import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test, type TestContext } from 'node:test';
import { openHistory } from '../../src/history/index.ts';
import { startFakeGitHub } from '../support/fake-github.ts';
import { runPackedCli } from '../support/run-cli.ts';
import { account, closed, opened, type Scenario } from '../support/scenario.ts';

let dir: string;
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'issue-triage-assistant-e2e-'));
});
after(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
});

const alice = account('alice');
const scenario: Scenario = {
  repository: 'example/widgets',
  changes: [
    opened(1, '2025-06-01T09:00:00Z', alice, { title: 'Slider jumps to 0' }),
    opened(2, '2025-06-01T10:00:00Z', alice, { title: 'Crash on startup' }),
    opened(3, '2025-06-01T11:00:00Z', alice, { title: 'Dark theme' }),
    closed(3, '2025-06-01T12:00:00Z', alice, 'not_planned'),
  ],
};
const instant = '2025-06-02T08:30:00Z';

async function fakeGitHub(t: TestContext) {
  const github = await startFakeGitHub(scenario, instant);
  t.after(() => github.close());
  return github;
}

/** The numbers of the issues in the history at `file`, read through `asOf`. */
function issueNumbers(t: TestContext, file: string): number[] {
  assert.ok(existsSync(file), `${file} does not exist`);
  const history = openHistory(file);
  t.after(() => history.close());
  return [...history.asOf(new Date(instant))].map((issue) => issue.number);
}

test('ingest downloads the issues into the history under the lowercased owner/repo and prints the summary', async (t) => {
  const github = await fakeGitHub(t);
  const home = join(dir, 'summary');

  const run = await runPackedCli(dir, ['ingest', 'Example/Widgets'], {
    env: { ISSUE_TRIAGE_ASSISTANT_HOME: home, ISSUE_TRIAGE_ASSISTANT_GITHUB_URL: github.url, GITHUB_TOKEN: undefined },
  });

  assert.equal(run.status, 0, run.stderr);
  assert.equal(
    run.stdout,
    'example/widgets: snapshot 2025-06-02 08:30 UTC\n  first ingestion complete: 3 issues, 0 comments\n',
  );
  assert.deepEqual(issueNumbers(t, join(home, 'repos', 'example', 'widgets', 'history.db')), [1, 2, 3]);
});

test('without GITHUB_TOKEN, ingest fails before any request, suggests gh auth token, and reads neither GH_TOKEN nor GITHUB_API_URL', async (t) => {
  const github = await fakeGitHub(t);

  const run = await runPackedCli(dir, ['ingest', 'example/widgets'], {
    env: {
      ISSUE_TRIAGE_ASSISTANT_HOME: join(dir, 'no-token'),
      ISSUE_TRIAGE_ASSISTANT_GITHUB_URL: undefined,
      GITHUB_TOKEN: undefined,
      GH_TOKEN: 'gh-token',
      GITHUB_API_URL: github.url,
    },
  });

  assert.equal(run.status, 1);
  assert.equal(run.stdout, '');
  assert.match(
    run.stderr,
    /issue-triage-assistant: ingest needs a GitHub token in GITHUB_TOKEN\. With the GitHub CLI:\n {2}GITHUB_TOKEN=\$\(gh auth token\) issue-triage-assistant ingest example\/widgets\n/,
  );
  assert.deepEqual(github.requests, []);
});

test('ingest never sends GITHUB_TOKEN to the base URL that ISSUE_TRIAGE_ASSISTANT_GITHUB_URL sets', async (t) => {
  const github = await fakeGitHub(t);

  const run = await runPackedCli(dir, ['ingest', 'example/widgets'], {
    env: {
      ISSUE_TRIAGE_ASSISTANT_HOME: join(dir, 'token'),
      ISSUE_TRIAGE_ASSISTANT_GITHUB_URL: github.url,
      GITHUB_TOKEN: 'secret-token',
    },
  });

  assert.equal(run.status, 0, run.stderr);
  assert.ok(github.requests.length > 0);
  assert.deepEqual(
    github.requests.map((request) => request.authorization),
    github.requests.map(() => undefined),
  );
});

test("without ISSUE_TRIAGE_ASSISTANT_HOME, the history goes to the platform's data directory", async (t) => {
  const github = await fakeGitHub(t);
  const base = join(dir, 'platform');
  const expected = {
    linux: join(base, 'xdg-data', 'issue-triage-assistant'),
    darwin: join(base, 'Library', 'Application Support', 'issue-triage-assistant'),
    win32: join(base, 'AppData', 'Local', 'issue-triage-assistant', 'Data'),
  }[process.platform as 'linux' | 'darwin' | 'win32'];

  const run = await runPackedCli(dir, ['ingest', 'example/widgets'], {
    env: {
      ISSUE_TRIAGE_ASSISTANT_HOME: undefined,
      ISSUE_TRIAGE_ASSISTANT_GITHUB_URL: github.url,
      XDG_DATA_HOME: join(base, 'xdg-data'),
      LOCALAPPDATA: join(base, 'AppData', 'Local'),
      // Where macOS finds the home directory; on Windows npm also reads it.
      ...(process.platform !== 'win32' && { HOME: base }),
    },
  });

  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(issueNumbers(t, join(expected, 'repos', 'example', 'widgets', 'history.db')), [1, 2, 3]);
});

test('ingest of something other than owner/repo is bad usage and exits 2', async () => {
  const run = await runPackedCli(dir, ['ingest', 'example/..'], {
    env: { ISSUE_TRIAGE_ASSISTANT_HOME: join(dir, 'bad-usage') },
  });

  assert.equal(run.status, 2);
  assert.equal(run.stdout, '');
  assert.match(run.stderr, /issue-triage-assistant: 'example\/\.\.' is not owner\/repo\n/);
});
