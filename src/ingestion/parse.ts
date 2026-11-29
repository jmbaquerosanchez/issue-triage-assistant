// Validates GitHub's responses where they enter (ADR 0001) and turns them into
// changes to the history. A response of the wrong shape stops the ingestion
// with a GitHubError naming the operation and the field.

import { GitHubError, type Operation } from '../github/index.ts';
import type { CloseReason, IssueChange } from '../history/index.ts';
import { fetchIssues, listIssues } from './queries.ts';

export interface IssueListPage {
  hasNextPage: boolean;
  /** In ascending `updatedAt`. */
  nodes: { id: string; number: number; updatedAt: string }[];
}

export function parseIssueList(data: unknown): IssueListPage {
  const at = reader(listIssues);
  const repository = at.object(at.object(data, 'data')['repository'], 'data.repository');
  const issues = at.object(repository['issues'], 'data.repository.issues');
  const pageInfo = at.object(issues['pageInfo'], 'data.repository.issues.pageInfo');
  const nodes = at.array(issues['nodes'], 'data.repository.issues.nodes').map((value, i) => {
    const path = `data.repository.issues.nodes[${i}]`;
    const node = at.object(value, path);
    return {
      id: at.string(node['id'], `${path}.id`),
      number: at.integer(node['number'], `${path}.number`),
      updatedAt: at.instant(node['updatedAt'], `${path}.updatedAt`),
    };
  });
  nodes.forEach((node, i) => {
    const previous = nodes[i - 1];
    if (previous !== undefined && Date.parse(node.updatedAt) < Date.parse(previous.updatedAt)) {
      at.fail(`data.repository.issues.nodes[${i}].updatedAt`, 'is earlier than the issue before it');
    }
  });
  return { hasNextPage: at.boolean(pageInfo['hasNextPage'], 'data.repository.issues.pageInfo.hasNextPage'), nodes };
}

const closeReasons: Record<string, CloseReason> = {
  COMPLETED: 'completed',
  NOT_PLANNED: 'not_planned',
  DUPLICATE: 'duplicate',
};

/** The issues of a `FetchIssues` response, which must hold one per id asked for. */
export function parseIssues(data: unknown, count: number): IssueChange[] {
  const at = reader(fetchIssues);
  const nodes = at.array(at.object(data, 'data')['nodes'], 'data.nodes');
  if (nodes.length !== count) at.fail('data.nodes', `holds ${nodes.length} issues instead of ${count}`);
  return nodes.map((value, i) => {
    const path = `data.nodes[${i}]`;
    const node = at.object(value, path);
    const state = at.oneOf(node['state'], ['OPEN', 'CLOSED'], `${path}.state`);
    let closed: IssueChange['closed'] = null;
    if (state === 'CLOSED') {
      const stateReason = at.nullable(node['stateReason'], (reason) =>
        at.oneOf(reason, Object.keys(closeReasons), `${path}.stateReason`),
      );
      closed = {
        at: new Date(at.instant(node['closedAt'], `${path}.closedAt`)),
        reason: stateReason === null ? null : (closeReasons[stateReason] ?? null),
      };
    }
    return {
      kind: 'issue',
      number: at.integer(node['number'], `${path}.number`),
      openedAt: new Date(at.instant(node['createdAt'], `${path}.createdAt`)),
      title: at.string(node['title'], `${path}.title`),
      body: at.string(node['body'], `${path}.body`),
      closed,
    };
  });
}

function reader(operation: Operation) {
  const fail = (path: string, problem: string): never => {
    throw new GitHubError(`unexpected response to ${operation.name}: ${path} ${problem}`);
  };
  const describe = (value: unknown): string => (value === null ? 'null' : Array.isArray(value) ? 'an array' : typeof value);
  return {
    fail,
    object(value: unknown, path: string): Record<string, unknown> {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return fail(path, `is ${describe(value)}, not an object`);
      }
      return value as Record<string, unknown>;
    },
    array(value: unknown, path: string): unknown[] {
      return Array.isArray(value) ? value : fail(path, `is ${describe(value)}, not an array`);
    },
    string(value: unknown, path: string): string {
      return typeof value === 'string' ? value : fail(path, `is ${describe(value)}, not a string`);
    },
    integer(value: unknown, path: string): number {
      return Number.isInteger(value) ? (value as number) : fail(path, `is ${describe(value)}, not an integer`);
    },
    boolean(value: unknown, path: string): boolean {
      return typeof value === 'boolean' ? value : fail(path, `is ${describe(value)}, not a boolean`);
    },
    /** An ISO instant, returned as GitHub wrote it. */
    instant(value: unknown, path: string): string {
      if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) return fail(path, 'is not an ISO instant');
      return value;
    },
    oneOf<T extends string>(value: unknown, allowed: readonly T[], path: string): T {
      return allowed.includes(value as T) ? (value as T) : fail(path, `is ${JSON.stringify(value)}, not one of ${allowed.join(', ')}`);
    },
    nullable<T>(value: unknown, read: (value: unknown) => T): T | null {
      return value === null ? null : read(value);
    },
  };
}
