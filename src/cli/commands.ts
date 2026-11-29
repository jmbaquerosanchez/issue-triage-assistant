import type { Command } from './command.ts';
import { ingest } from './ingest.ts';

/** Every subcommand, in the order `--help` lists them. */
export const commands: readonly Command[] = [ingest];
