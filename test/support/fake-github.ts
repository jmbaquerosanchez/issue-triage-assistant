// The fake GitHub (ADR 0003): a local HTTP server that serves a scenario as it
// stood at an instant the test sets, and answers the client's GraphQL queries
// by operation name. It is not a GraphQL engine and never reads the query
// text, which the author's real ingestions check. Its `Date` header is the
// instant, so tests set the snapshot date through it instead of a clock.

import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { CloseReason, Scenario } from './scenario.ts';

/** A request the fake received, as a test may inspect it. */
export interface RecordedRequest {
  operationName: string;
  variables: Record<string, unknown>;
  /** The `Authorization` header, if one came. */
  authorization: string | undefined;
}

/** A response a test makes the fake serve instead of its own. */
export interface FakeResponse {
  status: number;
  body: unknown;
}

export interface FakeGitHub {
  /** The base URL: GraphQL is at `<url>/graphql`. */
  readonly url: string;
  /** The instant the scenario is served as of, and the `Date` header of every response. */
  instant: Date;
  /** Every request received, in order. */
  readonly requests: RecordedRequest[];
  /**
   * Called with each request before it is answered: it may move `instant`, or
   * return a response to serve instead of the fake's own.
   */
  onRequest: ((request: RecordedRequest) => FakeResponse | undefined) | undefined;
  close(): Promise<void>;
}

export async function startFakeGitHub(scenario: Scenario, instant: string | Date): Promise<FakeGitHub> {
  const requests: RecordedRequest[] = [];
  const server = createServer((request, response) => {
    serve(request, response).catch((error: unknown) => {
      response.writeHead(500, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ message: `the fake GitHub failed: ${String(error)}` }));
    });
  });

  async function serve(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    if (request.method !== 'POST' || request.url !== '/graphql') {
      return send(response, { status: 404, body: { message: 'Not Found' } });
    }
    const body = Buffer.concat(chunks).toString('utf8');
    const { operationName, variables } = JSON.parse(body) as Omit<RecordedRequest, 'authorization'>;
    const recorded: RecordedRequest = { operationName, variables, authorization: request.headers.authorization };
    requests.push(recorded);
    const override = fake.onRequest?.(recorded);
    send(response, override ?? { status: 200, body: answer(scenario, fake.instant, recorded) });
  }

  function send(response: ServerResponse, { status, body }: FakeResponse): void {
    response.writeHead(status, { 'content-type': 'application/json', date: fake.instant.toUTCString() });
    response.end(JSON.stringify(body));
  }

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  const fake: FakeGitHub = {
    url: `http://127.0.0.1:${port}`,
    instant: new Date(instant),
    requests,
    onRequest: undefined,
    close: () => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
  return fake;
}

interface IssueAt {
  id: string;
  number: number;
  title: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
  closed: { at: Date; reason: CloseReason } | null;
}

/** The scenario's issues as they stood at `instant`: only the changes made by then. */
function issuesAt(scenario: Scenario, instant: Date): IssueAt[] {
  const issues = new Map<number, IssueAt>();
  const changes = [...scenario.changes].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  for (const change of changes) {
    const at = new Date(change.at);
    if (at > instant) break;
    if (change.type === 'opened') {
      issues.set(change.issue, {
        id: `fake-issue-${change.issue}`,
        number: change.issue,
        title: change.title,
        body: change.body,
        createdAt: at,
        updatedAt: at,
        closed: null,
      });
      continue;
    }
    const issue = issues.get(change.issue);
    if (issue === undefined) throw new Error(`the scenario changes issue ${change.issue} before opening it`);
    issue.updatedAt = at;
    if (change.type === 'closed') issue.closed = { at, reason: change.reason };
  }
  return [...issues.values()];
}

function answer(scenario: Scenario, instant: Date, request: RecordedRequest): unknown {
  const issues = issuesAt(scenario, instant);
  const { variables } = request;
  switch (request.operationName) {
    case 'ListIssues': {
      const name = `${String(variables['owner'])}/${String(variables['name'])}`;
      if (name.toLowerCase() !== scenario.repository.toLowerCase()) {
        return notFound(['repository'], `Could not resolve to a Repository with the name '${name}'.`);
      }
      // `since` is inclusive at whole-second precision, as on GitHub.
      const since = variables['since'] === null ? -Infinity : Date.parse(String(variables['since']));
      const first = Number(variables['first']);
      const listed = issues
        .filter((issue) => Math.floor(issue.updatedAt.getTime() / 1000) * 1000 >= since)
        .sort((a, b) => a.updatedAt.getTime() - b.updatedAt.getTime() || a.number - b.number);
      return {
        data: {
          repository: {
            issues: {
              pageInfo: { hasNextPage: listed.length > first },
              nodes: listed.slice(0, first).map((issue) => ({
                id: issue.id,
                number: issue.number,
                updatedAt: githubInstant(issue.updatedAt),
              })),
            },
          },
        },
      };
    }
    case 'FetchIssues': {
      const ids = variables['ids'] as string[];
      const nodes = ids.map((id) => issues.find((issue) => issue.id === id) ?? null);
      const missing = ids.filter((_, i) => nodes[i] === null);
      return {
        data: {
          nodes: nodes.map((issue) =>
            issue === null
              ? null
              : {
                  id: issue.id,
                  number: issue.number,
                  title: issue.title,
                  body: issue.body,
                  createdAt: githubInstant(issue.createdAt),
                  state: issue.closed === null ? 'OPEN' : 'CLOSED',
                  stateReason: issue.closed === null ? null : issue.closed.reason.toUpperCase(),
                  closedAt: issue.closed === null ? null : githubInstant(issue.closed.at),
                },
          ),
        },
        ...(missing.length > 0 && {
          errors: missing.map((id) => ({
            type: 'NOT_FOUND',
            path: ['nodes'],
            message: `Could not resolve to a node with the global id of '${id}'`,
          })),
        }),
      };
    }
    default:
      return { errors: [{ message: `the fake GitHub does not answer ${request.operationName}` }] };
  }
}

function notFound(path: string[], message: string): unknown {
  return { data: { [path[0] ?? 'data']: null }, errors: [{ type: 'NOT_FOUND', path, message }] };
}

/** An instant as GitHub writes it: ISO 8601 in UTC, to the second. */
function githubInstant(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}
