import type { Operation } from '../github/index.ts';

/**
 * The repository's issues updated at or after `since`, inclusive to the second,
 * oldest update first. With `since: null`, every issue.
 */
export const listIssues: Operation = {
  name: 'ListIssues',
  query: `query ListIssues($owner: String!, $name: String!, $since: DateTime, $first: Int!) {
  repository(owner: $owner, name: $name) {
    issues(first: $first, filterBy: {since: $since}, orderBy: {field: UPDATED_AT, direction: ASC}) {
      pageInfo { hasNextPage }
      nodes { id number updatedAt }
    }
  }
}`,
};

/** Each issue whole, by node id. */
export const fetchIssues: Operation = {
  name: 'FetchIssues',
  query: `query FetchIssues($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on Issue { id number title body createdAt state stateReason closedAt }
  }
}`,
};
