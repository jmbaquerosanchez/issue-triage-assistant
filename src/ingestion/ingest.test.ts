import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { startFakeGitHub } from '../../test/support/fake-github.ts';
import { historyFrom, temporaryHistory } from '../../test/support/history-from.ts';
import { account, closed, opened, type Scenario } from '../../test/support/scenario.ts';
import { createGitHub } from '../github/index.ts';
import { ingest } from './index.ts';

const alice = account('alice');
const bob = account('bob');

/** The fake GitHub serving `scenario` at `instant`, closed when the test ends. */
async function fakeGitHub(t: TestContext, scenario: Scenario, instant: string) {
  const github = await startFakeGitHub(scenario, instant);
  t.after(() => github.close());
  return github;
}

test("an ingestion leaves each issue's number, current title and body, opening date, and state with its close reason", async (t) => {
  const scenario: Scenario = {
    repository: 'example/widgets',
    changes: [
      opened(1, '2025-01-10T09:00:00Z', alice, { title: 'Slider jumps to 0', body: 'Dragging past the end resets it.' }),
      opened(2, '2025-01-11T10:30:00Z', bob, { title: 'Crash on startup' }),
      opened(3, '2025-01-12T11:00:00Z', alice, { title: 'Slider wraps to min', body: 'Same as the slider one?' }),
      opened(4, '2025-01-13T12:00:00Z', bob, { title: 'Dark theme', body: 'Please add one.' }),
      closed(2, '2025-01-14T08:00:00Z', bob, 'completed'),
      closed(3, '2025-01-15T08:00:00Z', bob, 'duplicate'),
      closed(4, '2025-01-16T08:00:00Z', alice, 'not_planned'),
    ],
  };

  const { history, snapshotDate } = await historyFrom(t, scenario);

  assert.deepEqual(
    [...history.asOf(snapshotDate)],
    [
      {
        number: 1,
        title: 'Slider jumps to 0',
        body: 'Dragging past the end resets it.',
        openedAt: new Date('2025-01-10T09:00:00Z'),
        state: 'open',
        closeReason: null,
      },
      {
        number: 2,
        title: 'Crash on startup',
        body: '',
        openedAt: new Date('2025-01-11T10:30:00Z'),
        state: 'closed',
        closeReason: 'completed',
      },
      {
        number: 3,
        title: 'Slider wraps to min',
        body: 'Same as the slider one?',
        openedAt: new Date('2025-01-12T11:00:00Z'),
        state: 'closed',
        closeReason: 'duplicate',
      },
      {
        number: 4,
        title: 'Dark theme',
        body: 'Please add one.',
        openedAt: new Date('2025-01-13T12:00:00Z'),
        state: 'closed',
        closeReason: 'not_planned',
      },
    ],
  );
});

test('asOf streams only the issues opened by the instant, each in its state then', async (t) => {
  const scenario: Scenario = {
    repository: 'example/widgets',
    changes: [
      opened(1, '2025-02-01T09:00:00Z', alice, { title: 'Closed before the instant' }),
      opened(2, '2025-02-02T09:00:00Z', alice, { title: 'Closed after the instant' }),
      opened(3, '2025-02-05T09:00:00Z', alice, { title: 'Opened after the instant' }),
      closed(1, '2025-02-03T09:00:00Z', bob, 'completed'),
      closed(2, '2025-02-06T09:00:00Z', bob, 'not_planned'),
    ],
  };

  const { history } = await historyFrom(t, scenario);

  assert.deepEqual(
    [...history.asOf(new Date('2025-02-04T09:00:00Z'))].map(({ number, state, closeReason }) => ({
      number,
      state,
      closeReason,
    })),
    [
      { number: 1, state: 'closed', closeReason: 'completed' },
      { number: 2, state: 'open', closeReason: null },
    ],
  );
});

test("the snapshot date is the Date header of the ingestion's first response", async (t) => {
  const scenario: Scenario = {
    repository: 'example/widgets',
    changes: [
      opened(1, '2025-03-01T09:00:00Z', alice, { title: 'One' }),
      opened(2, '2025-03-02T09:00:00Z', alice, { title: 'Two' }),
    ],
  };
  const github = await fakeGitHub(t, scenario, '2025-03-10T12:34:56Z');
  // GitHub's clock moves on while the ingestion runs.
  github.onRequest = () => {
    github.instant = new Date(github.instant.getTime() + 60_000);
    return undefined;
  };

  const { snapshotDate } = await ingest({
    repository: scenario.repository,
    history: temporaryHistory(t),
    github: createGitHub({ baseUrl: github.url }),
  });

  assert.ok(github.requests.length > 1);
  assert.deepEqual(snapshotDate, new Date('2025-03-10T12:35:56Z'));
});

/** `minutes` after 2025-04-01 00:00 UTC, as GitHub writes instants. */
function minute(minutes: number): string {
  return new Date(Date.parse('2025-04-01T00:00:00Z') + minutes * 60_000).toISOString().replace('.000Z', 'Z');
}

/**
 * 250 issues, #n opened at minute n, and #1 to #50 closed after the last
 * opening, so the order by `updatedAt` is #51 to #250 and then #1 to #50.
 */
const twoHundredFifty: Scenario = {
  repository: 'example/widgets',
  changes: [
    ...Array.from({ length: 250 }, (_, i) => opened(i + 1, minute(i + 1), alice, { title: `Issue ${i + 1}` })),
    ...Array.from({ length: 50 }, (_, i) => closed(i + 1, minute(300 + i), bob, 'completed')),
  ],
};

test('the ingestion lists issues by updatedAt ascending in pages of 100, keyed on the last updatedAt seen', async (t) => {
  const github = await fakeGitHub(t, twoHundredFifty, '2025-04-02T00:00:00Z');
  const history = temporaryHistory(t);

  await ingest({ repository: 'example/widgets', history, github: createGitHub({ baseUrl: github.url }) });

  assert.deepEqual(
    github.requests.filter((request) => request.operationName === 'ListIssues').map((request) => request.variables),
    [
      { owner: 'example', name: 'widgets', since: null, first: 100 },
      { owner: 'example', name: 'widgets', since: minute(150), first: 100 },
      { owner: 'example', name: 'widgets', since: minute(249), first: 100 },
    ],
  );
  const issues = [...history.asOf(github.instant)];
  assert.equal(issues.length, 250);
  assert.deepEqual(
    issues.filter((issue) => issue.state === 'closed').map((issue) => issue.number),
    Array.from({ length: 50 }, (_, i) => i + 1),
  );
});

test('the ingestion fetches each listed issue whole once, in pages of at most 10 issues', async (t) => {
  const github = await fakeGitHub(t, twoHundredFifty, '2025-04-02T00:00:00Z');

  const { issues } = await ingest({
    repository: 'example/widgets',
    history: temporaryHistory(t),
    github: createGitHub({ baseUrl: github.url }),
  });

  const pages = github.requests
    .filter((request) => request.operationName === 'FetchIssues')
    .map((request) => request.variables['ids'] as string[]);
  assert.ok(pages.every((ids) => ids.length <= 10));
  const ids = pages.flat();
  assert.equal(ids.length, 250);
  assert.equal(new Set(ids).size, 250);
  assert.equal(issues, 250);
});

test('more than 100 issues updated in the same second stop the ingestion instead of listing them forever', async (t) => {
  const scenario: Scenario = {
    repository: 'example/widgets',
    changes: Array.from({ length: 101 }, (_, i) => opened(i + 1, '2025-05-01T09:00:00Z', alice, { title: `Bulk ${i}` })),
  };
  const github = await fakeGitHub(t, scenario, '2025-05-02T00:00:00Z');

  await assert.rejects(
    ingest({ repository: 'example/widgets', history: temporaryHistory(t), github: createGitHub({ baseUrl: github.url }) }),
    {
      name: 'GitHubError',
      message:
        'more than 100 issues of example/widgets share the updatedAt 2025-05-01T09:00:00Z, which the listing cannot page past',
    },
  );
});

const oneIssue: Scenario = {
  repository: 'example/widgets',
  changes: [opened(1, '2025-06-01T09:00:00Z', alice, { title: 'Only one' })],
};

test('a response of the wrong shape stops the ingestion, naming the field, before anything is written', async (t) => {
  const github = await fakeGitHub(t, oneIssue, '2025-06-02T00:00:00Z');
  github.onRequest = (request) =>
    request.operationName === 'FetchIssues'
      ? { status: 200, body: { data: { nodes: [{ id: 'fake-issue-1', number: '1', title: 'Only one' }] } } }
      : undefined;
  const history = temporaryHistory(t);

  await assert.rejects(
    ingest({ repository: 'example/widgets', history, github: createGitHub({ baseUrl: github.url }) }),
    { name: 'GitHubError', message: 'unexpected response to FetchIssues: data.nodes[0].state is undefined, not one of OPEN, CLOSED' },
  );
  assert.deepEqual([...history.asOf(github.instant)], []);
});

test("GraphQL errors stop the ingestion with GitHub's message", async (t) => {
  const github = await fakeGitHub(t, oneIssue, '2025-06-02T00:00:00Z');

  await assert.rejects(
    ingest({ repository: 'example/gadgets', history: temporaryHistory(t), github: createGitHub({ baseUrl: github.url }) }),
    {
      name: 'GitHubError',
      message: "GitHub answered ListIssues with errors: Could not resolve to a Repository with the name 'example/gadgets'.",
    },
  );
});

test("an error status stops the ingestion with the status and GitHub's message", async (t) => {
  const github = await fakeGitHub(t, oneIssue, '2025-06-02T00:00:00Z');
  github.onRequest = () => ({ status: 401, body: { message: 'Bad credentials' } });

  await assert.rejects(
    ingest({ repository: 'example/widgets', history: temporaryHistory(t), github: createGitHub({ baseUrl: github.url }) }),
    { name: 'GitHubError', message: 'GitHub answered ListIssues with 401: Bad credentials' },
  );
});

test('the token is never sent to an overridden base URL', async (t) => {
  const github = await fakeGitHub(t, oneIssue, '2025-06-02T00:00:00Z');

  await ingest({
    repository: 'example/widgets',
    history: temporaryHistory(t),
    github: createGitHub({ baseUrl: github.url, token: 'secret-token' }),
  });

  assert.ok(github.requests.length > 0);
  assert.deepEqual(
    github.requests.map((request) => request.authorization),
    github.requests.map(() => undefined),
  );
});

test('the token is sent to github.com', async (t) => {
  const github = await fakeGitHub(t, oneIssue, '2025-06-02T00:00:00Z');
  // What goes to github.com reaches the fake instead, headers and all.
  const realFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', (input: string | URL | Request, init?: RequestInit) =>
    realFetch(String(input).replace(/^https:\/\/api\.github\.com\//, `${github.url}/`), init),
  );

  await ingest({
    repository: 'example/widgets',
    history: temporaryHistory(t),
    github: createGitHub({ baseUrl: 'https://api.github.com', token: 'secret-token' }),
  });

  assert.ok(github.requests.length > 0);
  assert.deepEqual(
    github.requests.map((request) => request.authorization),
    github.requests.map(() => 'Bearer secret-token'),
  );
});
