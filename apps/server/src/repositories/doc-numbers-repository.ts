import { and, eq } from 'drizzle-orm';
import type { Executor } from '../db/client';
import { docNumberCounters } from '../db/schema';

/**
 * Bumps the `(prefix, day)` counter by one and returns the new sequence. The first bump for a
 * day starts from `fallbackSeq()` (the highest number already on record for that day, e.g. from
 * sales created before this counter existed) instead of 0, so numbering stays continuous.
 */
export function reserveDocNumberSeq(
  db: Executor,
  prefix: string,
  day: string,
  fallbackSeq: () => number,
  now: string,
): number {
  const row = db
    .select({ lastSeq: docNumberCounters.lastSeq })
    .from(docNumberCounters)
    .where(and(eq(docNumberCounters.prefix, prefix), eq(docNumberCounters.day, day)))
    .get();
  const next = (row?.lastSeq ?? fallbackSeq()) + 1;
  if (row) {
    db.update(docNumberCounters)
      .set({ lastSeq: next, updatedAt: now })
      .where(and(eq(docNumberCounters.prefix, prefix), eq(docNumberCounters.day, day)))
      .run();
  } else {
    db.insert(docNumberCounters)
      .values({ prefix, day, lastSeq: next, createdAt: now, updatedAt: now })
      .run();
  }
  return next;
}
