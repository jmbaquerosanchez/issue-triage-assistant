/** GitHub's API, the only base URL the token is ever sent to. */
export const githubApiUrl = 'https://api.github.com';

export interface GitHubOptions {
  /** GraphQL is served at `<base>/graphql`. */
  baseUrl: string;
  /** Sent only to {@link githubApiUrl}, never to an overridden base URL. */
  token?: string | undefined;
}

/** A named GraphQL query: the name goes as `operationName`, which the fake GitHub answers by. */
export interface Operation {
  name: string;
  query: string;
}

/**
 * A response GitHub answered with success. `data` is GraphQL's `data`, still
 * unvalidated: its reader validates its shape. `date` is the response's `Date`
 * header, GitHub's clock.
 */
export interface GitHubResponse {
  data: unknown;
  date: Date;
}

export interface GitHub {
  graphql(operation: Operation, variables: Record<string, unknown>): Promise<GitHubResponse>;
}

/**
 * GitHub could not be reached, refused the request, or answered something
 * other than what was asked for. Its message is meant for the user.
 */
export class GitHubError extends Error {
  override name = 'GitHubError';
}

export function createGitHub({ baseUrl, token }: GitHubOptions): GitHub {
  const base = baseUrl.replace(/\/+$/, '');
  const authorization =
    token !== undefined && new URL(base).origin === githubApiUrl ? { authorization: `Bearer ${token}` } : {};
  const headers = {
    'user-agent': 'issue-triage-assistant',
    accept: 'application/json',
    'content-type': 'application/json',
    ...authorization,
  };

  return {
    async graphql(operation, variables) {
      const url = `${base}/graphql`;
      let response: Response;
      try {
        response = await fetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify({ query: operation.query, variables, operationName: operation.name }),
        });
      } catch (error) {
        const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : String(error);
        throw new GitHubError(`could not reach ${url}: ${cause}`);
      }
      const text = await response.text();
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        throw new GitHubError(`GitHub answered ${operation.name} with ${response.status} and something other than JSON`);
      }
      if (!response.ok) {
        const message = isObject(body) && typeof body['message'] === 'string' ? `: ${body['message']}` : '';
        throw new GitHubError(`GitHub answered ${operation.name} with ${response.status}${message}`);
      }
      if (!isObject(body)) throw new GitHubError(`GitHub answered ${operation.name} with something other than an object`);
      const errors = body['errors'];
      if (Array.isArray(errors) && errors.length > 0) {
        const messages = errors.map((error) =>
          isObject(error) && typeof error['message'] === 'string' ? error['message'] : JSON.stringify(error),
        );
        throw new GitHubError(`GitHub answered ${operation.name} with errors: ${messages.join('; ')}`);
      }
      if (!isObject(body['data'])) throw new GitHubError(`GitHub answered ${operation.name} with no data`);
      const date = new Date(response.headers.get('date') ?? Number.NaN);
      if (Number.isNaN(date.getTime())) throw new GitHubError(`GitHub answered ${operation.name} with no valid Date header`);
      return { data: body['data'], date };
    },
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
