import { docNumberSequence, formatDocNumber, localDate } from '@toko-podomoro/shared';
import type { Executor } from '../db/client';
import { reserveDocNumberSeq } from '../repositories/doc-numbers-repository';

/**
 * Next `<PREFIX>-YYYYMMDD-NNNN` for the local day of `now`, given a lookup of the highest
 * number with that day's prefix. NNNN restarts at 0001 each day and grows past 9999.
 */
export function nextDocNumber(
  prefix: 'TRX' | 'BYR' | 'BLI' | 'BYH',
  now: Date,
  lastWithPrefix: (dayPrefix: string) => string | undefined,
): string {
  const day = localDate(now);
  const last = lastWithPrefix(`${prefix}-${day.replaceAll('-', '')}-`);
  return formatDocNumber(prefix, day, (last ? (docNumberSequence(last) ?? 0) : 0) + 1);
}

/**
 * Reserves the next `TRX-YYYYMMDD-NNNN` from a persistent per-day counter (MS5), so a number
 * handed out as a preview (Bayar dialog) or at hold time is never reused by another sale, even
 * if that sale is never completed. `lastWithPrefix` seeds the counter on its first use each day
 * from the highest existing sale number, so numbering stays continuous across the upgrade.
 */
export function reserveTrxNumber(
  db: Executor,
  now: Date,
  lastWithPrefix: (dayPrefix: string) => string | undefined,
): string {
  const day = localDate(now);
  const dayKey = day.replaceAll('-', '');
  const seq = reserveDocNumberSeq(
    db,
    'TRX',
    dayKey,
    () => {
      const last = lastWithPrefix(`TRX-${dayKey}-`);
      return last ? (docNumberSequence(last) ?? 0) : 0;
    },
    now.toISOString(),
  );
  return formatDocNumber('TRX', day, seq);
}
