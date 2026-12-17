import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { createGitHub, githubApiUrl, type GitHub } from '../github/index.ts';

/** What the environment gives every surface: the data directory and the real adapters. */
export interface Environment {
  home: string;
  github: GitHub;
  /** GitHub is github.com, whose GraphQL always needs a token, and `GITHUB_TOKEN` is not set. */
  missingGitHubToken: boolean;
}

/**
 * Reads the environment and builds the real adapters: the one function every
 * surface shares, so the CLI and the MCP server never look at different data
 * directories. `GH_TOKEN` and `GITHUB_API_URL` are never read: Actions and
 * GitHub Enterprise set the latter for other tools.
 */
export function fromEnvironment(env: NodeJS.ProcessEnv = process.env): Environment {
  const overriddenUrl = nonEmpty(env['ISSUE_TRIAGE_ASSISTANT_GITHUB_URL']);
  const token = nonEmpty(env['GITHUB_TOKEN']);
  const home = nonEmpty(env['ISSUE_TRIAGE_ASSISTANT_HOME']);
  return {
    home: home === undefined ? defaultDataDirectory(env) : resolve(home),
    // The client sends the token only to github.com, so an overridden URL never sees it.
    github: createGitHub({ baseUrl: overriddenUrl ?? githubApiUrl, token }),
    missingGitHubToken: overriddenUrl === undefined && token === undefined,
  };
}

/** The platform's data directory for the package. */
function defaultDataDirectory(env: NodeJS.ProcessEnv): string {
  const name = 'issue-triage-assistant';
  switch (process.platform) {
    case 'win32':
      return join(nonEmpty(env['LOCALAPPDATA']) ?? join(homedir(), 'AppData', 'Local'), name, 'Data');
    case 'darwin':
      return join(homedir(), 'Library', 'Application Support', name);
    default: {
      // The XDG spec says a relative XDG_DATA_HOME is invalid and is ignored.
      const xdg = nonEmpty(env['XDG_DATA_HOME']);
      return join(xdg !== undefined && isAbsolute(xdg) ? xdg : join(homedir(), '.local', 'share'), name);
    }
  }
}

function nonEmpty(value: string | undefined): string | undefined {
  return value === '' ? undefined : value;
}
