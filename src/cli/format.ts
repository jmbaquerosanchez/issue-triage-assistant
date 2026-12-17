/** An instant as the CLI prints it, in UTC to the minute: `2026-11-25 09:14 UTC`. */
export function formatInstant(date: Date): string {
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/** A count with its noun, such as `1 issue` or `14,203 issues`. */
export function formatCount(count: number, noun: string): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? noun : `${noun}s`}`;
}
