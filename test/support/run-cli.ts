import { spawn, type SpawnOptions } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface CliRun {
  status: number | null;
  stdout: string;
  stderr: string;
}

export interface CliOptions {
  /** The Node version the bin sees instead of the real one, to test its version check. */
  nodeVersion?: string;
  /** Variables set over the test's environment, or removed from it when `undefined`. */
  env?: Record<string, string | undefined>;
}

const sourceBin = fileURLToPath(new URL('../../src/bin.ts', import.meta.url));
const packedTarball = fileURLToPath(new URL('../../.pack/issue-triage-assistant.tgz', import.meta.url));
const fakeNodeVersion = new URL('./fake-node-version.ts', import.meta.url).href;

/**
 * Runs the bin from the .ts sources, as a clone runs it with no build. It runs
 * asynchronously, so a fake GitHub in the test's process can answer it.
 */
export function runSourceCli(args: readonly string[], options: CliOptions = {}): Promise<CliRun> {
  const preload = options.nodeVersion === undefined ? [] : ['--import', fakeNodeVersion];
  return run(process.execPath, [...preload, sourceBin, ...args], {
    env: environment(process.env, { ...fakeNodeVersionEnv(options), ...options.env }),
  });
}

/**
 * Runs the packed package's bin as `npx` runs it: npm installs the tarball that
 * `pnpm pack:e2e` built and runs the bin through the shim it links. `dir` is a
 * temporary directory of the test's own, which holds npm's cache and is the
 * working directory, so no install from elsewhere is reused.
 */
export function runPackedCli(dir: string, args: readonly string[], options: CliOptions = {}): Promise<CliRun> {
  if (!existsSync(packedTarball)) {
    throw new Error(`${packedTarball} is missing: build and pack the package with pnpm pack:e2e first`);
  }
  const npxArgs = ['--yes', `--package=${packedTarball}`, '--', 'issue-triage-assistant', ...args];
  // pnpm's variables would reach npm as its own configuration.
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^npm_/i.test(name)));
  // Through a shell, as a user types it: on Windows npx is a .cmd script, which
  // Node only spawns through one. A single command line, since Node deprecates
  // passing an argument list along with `shell`.
  return run(['npx', ...npxArgs.map(quoteForShell)].join(' '), [], {
    shell: true,
    cwd: dir,
    timeout: 120_000,
    env: environment(inherited, {
      npm_config_cache: join(dir, 'npm-cache'),
      npm_config_update_notifier: 'false',
      npm_config_fund: 'false',
      npm_config_audit: 'false',
      ...(options.nodeVersion === undefined ? {} : { NODE_OPTIONS: `--import=${fakeNodeVersion}` }),
      ...fakeNodeVersionEnv(options),
      ...options.env,
    }),
  });
}

function run(command: string, args: readonly string[], options: SpawnOptions): Promise<CliRun> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout?.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
    child.stderr?.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
}

/**
 * `base` with `overrides` applied. Windows treats variable names in any case
 * as the same variable, so an override replaces every spelling of its name.
 */
function environment(base: NodeJS.ProcessEnv, overrides: Record<string, string | undefined>): NodeJS.ProcessEnv {
  const same = (a: string, b: string) => (process.platform === 'win32' ? a.toUpperCase() === b.toUpperCase() : a === b);
  const result: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(base)) {
    if (!Object.keys(overrides).some((override) => same(override, name))) result[name] = value;
  }
  for (const [name, value] of Object.entries(overrides)) {
    if (value !== undefined) result[name] = value;
  }
  return result;
}

/** The variable that `fake-node-version.ts`, preloaded with `--import`, reads. */
function fakeNodeVersionEnv(options: CliOptions): Record<string, string> {
  return options.nodeVersion === undefined ? {} : { FAKE_NODE_VERSION: options.nodeVersion };
}

function quoteForShell(arg: string): string {
  if (process.platform !== 'win32') return `'${arg.replaceAll("'", "'\\''")}'`;
  // cmd.exe has no escape that holds inside double quotes for these.
  if (/["%!^]/.test(arg)) throw new Error(`cannot pass ${arg} to cmd.exe`);
  return `"${arg}"`;
}
