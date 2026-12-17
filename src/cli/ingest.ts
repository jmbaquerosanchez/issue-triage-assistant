import { parseArgs } from 'node:util';
import { GitHubError } from '../github/index.ts';
import { isRepositoryName, openWorkspace } from '../workspace/index.ts';
import { bin, UsageError, type Command } from './command.ts';
import { fromEnvironment } from './environment.ts';
import { formatCount, formatInstant } from './format.ts';

export const ingest: Command = {
  name: 'ingest',
  usage: '<owner/repo>',
  summary: "Download a repository's issues from GitHub into its history",
  async run(args) {
    const { positionals } = parseArgs({ args, options: {}, allowPositionals: true, strict: true });
    const [name, ...rest] = positionals;
    if (name === undefined || rest.length > 0) throw new UsageError('ingest takes one owner/repo');
    if (!isRepositoryName(name)) throw new UsageError(`'${name}' is not owner/repo`);

    const environment = fromEnvironment();
    if (environment.missingGitHubToken) {
      process.stderr.write(
        `${bin}: ingest needs a GitHub token in GITHUB_TOKEN. With the GitHub CLI:\n` +
          `  GITHUB_TOKEN=$(gh auth token) ${bin} ingest ${name}\n`,
      );
      return 1;
    }
    const repository = openWorkspace(environment).repository(name);
    try {
      const { snapshotDate, issues, comments } = await repository.ingest();
      process.stdout.write(
        `${repository.name}: snapshot ${formatInstant(snapshotDate)}\n` +
          `  first ingestion complete: ${formatCount(issues, 'issue')}, ${formatCount(comments, 'comment')}\n`,
      );
      return 0;
    } catch (error) {
      if (!(error instanceof GitHubError)) throw error;
      process.stderr.write(`${repository.name}: ${error.message}\n`);
      return 1;
    }
  },
};
