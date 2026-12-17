import { DatabaseSync } from 'node:sqlite';

export type CloseReason = 'completed' | 'not_planned' | 'duplicate';

/**
 * An issue as one ingestion saw it: its current title and body, and its close
 * if it was closed then. Applying it again replaces what the history held.
 */
export interface IssueChange {
  kind: 'issue';
  number: number;
  openedAt: Date;
  title: string;
  body: string;
  closed: { at: Date; reason: CloseReason | null } | null;
}

/** What an ingestion writes into the history. */
export type Change = IssueChange;

/** An issue that existed at an instant, in its state then. */
export interface IssueAsOf {
  number: number;
  title: string;
  body: string;
  openedAt: Date;
  state: 'open' | 'closed';
  /** `null` while open, or for a close with no reason. */
  closeReason: CloseReason | null;
}

export interface History {
  /** Writes an ingestion's changes, all or none. Only ingestion calls it. */
  apply(changes: readonly Change[]): void;
  /** The issues opened at or before `instant`, by number, read one at a time. */
  asOf(instant: Date): IterableIterator<IssueAsOf>;
  close(): void;
}

/** Opens the history in `file`, creating it if it does not exist. */
export function openHistory(file: string): History {
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS issues (
      number INTEGER PRIMARY KEY,
      opened_at INTEGER NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      closed_at INTEGER,
      close_reason TEXT
    ) STRICT
  `);
  const upsertIssue = db.prepare(`
    INSERT INTO issues (number, opened_at, title, body, closed_at, close_reason)
    VALUES (:number, :openedAt, :title, :body, :closedAt, :closeReason)
    ON CONFLICT (number) DO UPDATE SET
      opened_at = excluded.opened_at,
      title = excluded.title,
      body = excluded.body,
      closed_at = excluded.closed_at,
      close_reason = excluded.close_reason
  `);
  const issuesAsOf = db.prepare(`
    SELECT number, opened_at, title, body, closed_at, close_reason
    FROM issues
    WHERE opened_at <= :instant
    ORDER BY number
  `);

  return {
    apply(changes) {
      db.exec('BEGIN');
      try {
        for (const change of changes) {
          upsertIssue.run({
            number: change.number,
            openedAt: change.openedAt.getTime(),
            title: change.title,
            body: change.body,
            closedAt: change.closed?.at.getTime() ?? null,
            closeReason: change.closed?.reason ?? null,
          });
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },

    *asOf(instant) {
      for (const row of issuesAsOf.iterate({ instant: instant.getTime() })) {
        const closedAt = row['closed_at'] as number | null;
        const isClosed = closedAt !== null && closedAt <= instant.getTime();
        yield {
          number: row['number'] as number,
          title: row['title'] as string,
          body: row['body'] as string,
          openedAt: new Date(row['opened_at'] as number),
          state: isClosed ? 'closed' : 'open',
          closeReason: isClosed ? (row['close_reason'] as CloseReason | null) : null,
        };
      }
    },

    close() {
      db.close();
    },
  };
}
