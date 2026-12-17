import { GitHubError, type GitHub } from '../github/index.ts';
import type { History } from '../history/index.ts';
import { parseIssueList, parseIssues } from './parse.ts';
import { fetchIssues, listIssues } from './queries.ts';

/** Issues per page of the listing by `updatedAt`. */
const listPageSize = 100;
/** Issues per fetch of whole issues: larger GraphQL pages silently drop timeline items. */
const fetchPageSize = 10;

export interface IngestionSources {
  /** `owner/repo`. */
  repository: string;
  history: History;
  github: GitHub;
}

export interface IngestionResult {
  /** The `Date` header of the ingestion's first response: GitHub's clock, not the local one. */
  snapshotDate: Date;
  /** Distinct issues fetched and written. */
  issues: number;
  /** Comments fetched and written: 0, since issues are fetched without their comments. */
  comments: number;
}

/**
 * Brings the history up to date with the repository: lists its issues by
 * `updatedAt`, oldest first, and fetches each one listed whole.
 */
export async function ingest({ repository, history, github }: IngestionSources): Promise<IngestionResult> {
  const [owner, name] = repository.split('/');
  const list = (since: string | null) => github.graphql(listIssues, { owner, name, since, first: listPageSize });
  const fetched = new Set<number>();
  // The listing is keyed on the last `updatedAt` seen. `since` is inclusive, so
  // each page lists again the issues updated in the second the previous page
  // ended on; `boundary` holds those already fetched, so they are skipped.
  let since: string | null = null;
  let boundary = new Set<number>();
  let response = await list(since);
  const snapshotDate = response.date;
  for (;;) {
    const page = parseIssueList(response.data);
    const unfetched = page.nodes.filter((node) => !(node.updatedAt === since && boundary.has(node.number)));
    if (page.hasNextPage && unfetched.length === 0) {
      throw new GitHubError(
        `more than ${listPageSize} issues of ${repository} share the updatedAt ${since}, which the listing cannot page past`,
      );
    }
    for (let start = 0; start < unfetched.length; start += fetchPageSize) {
      const chunk = unfetched.slice(start, start + fetchPageSize);
      const whole = await github.graphql(fetchIssues, { ids: chunk.map((node) => node.id) });
      history.apply(parseIssues(whole.data, chunk.length));
      for (const node of chunk) fetched.add(node.number);
    }
    const last = page.nodes.at(-1)?.updatedAt;
    if (!page.hasNextPage || last === undefined) break;
    const atLast = page.nodes.filter((node) => node.updatedAt === last).map((node) => node.number);
    boundary = last === since ? new Set([...boundary, ...atLast]) : new Set(atLast);
    since = last;
    response = await list(since);
  }
  return { snapshotDate, issues: fetched.size, comments: 0 };
}
