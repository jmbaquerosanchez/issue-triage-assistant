import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { GitHub } from '../github/index.ts';
import { openHistory } from '../history/index.ts';
import { ingest, type IngestionResult } from '../ingestion/index.ts';

export type { IngestionResult };

export interface WorkspaceOptions {
  /** The data directory. */
  home: string;
  github: GitHub;
}

export interface Workspace {
  /** The repository named `owner/repo`, in any case; see {@link isRepositoryName}. */
  repository(name: string): Repository;
}

export interface Repository {
  /** `owner/repo`, lowercased. */
  name: string;
  /** Brings the repository's history up to date from GitHub. */
  ingest(): Promise<IngestionResult>;
}

/** Whether `name` is an `owner/repo` that GitHub could hold. */
export function isRepositoryName(name: string): boolean {
  const match = /^[A-Za-z0-9-]+\/([A-Za-z0-9._-]+)$/.exec(name);
  return match !== null && match[1] !== '.' && match[1] !== '..';
}

export function openWorkspace({ home, github }: WorkspaceOptions): Workspace {
  return {
    repository(name) {
      if (!isRepositoryName(name)) throw new RangeError(`'${name}' is not owner/repo`);
      const canonical = name.toLowerCase();
      const dir = join(home, 'repos', ...canonical.split('/'));
      return {
        name: canonical,
        async ingest() {
          mkdirSync(dir, { recursive: true });
          const history = openHistory(join(dir, 'history.db'));
          try {
            return await ingest({ repository: canonical, history, github });
          } finally {
            history.close();
          }
        },
      };
    },
  };
}
