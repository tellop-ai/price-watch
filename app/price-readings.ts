/**
 * The two readings of the published contract that the first page shows: the
 * price now and the stored records, once each for one load of the page.
 *
 * {@link readDesk} asks the network. While the app is built, React mounts a
 * new page twice. Both mounts are handed the one reading that is underway, so
 * the network is asked once; a reading that has ended is never kept, so the
 * next press reads afresh.
 *
 * {@link deskWatch} decides when the network is asked (AGENTS.md rule 3):
 * once as a published page loads, once after a record went through, and on a
 * press of "Read again". Never before the contract is published, and never on
 * a timer. It is plain code with no React in it, so a check can run it.
 */

import type { Endpoints } from '../lib/stellar/network.ts';
import { readPriceNow, readPriceRecords } from '../lib/stellar/price-log.ts';
import type { PriceNowReading, PriceRecordsReading, RecordChange } from '../lib/stellar/price-log.ts';

import { READING, deskAfterRecord } from './price-view.ts';
import type { DeskState } from './price-view.ts';

/** Both readings of one load. */
export type DeskReadings = { readonly now: PriceNowReading; readonly records: PriceRecordsReading };

const UNEXPECTED = Object.freeze({ ok: false, reason: 'unexpected-answer' } as const);

/** The readings underway, by the contract they ask. */
const underway = new Map<string, Promise<DeskReadings>>();

/**
 * Reads the price now and the stored records of the contract at `contractId`,
 * once each. It never throws.
 *
 * As the page loads, a reading that is underway is shared (`afresh` false).
 * After a record or a press of "Read again", the answer must be newer than the
 * press (`afresh` true): a reading that was already underway is waited for,
 * then one more is made.
 */
export function readDesk(contractId: string, afresh: boolean = false, endpoints?: Endpoints): Promise<DeskReadings> {
  const running = underway.get(contractId);
  if (running !== undefined) return afresh ? running.then(() => readDesk(contractId, false, endpoints)) : running;
  const reading = Promise.all([
    readPriceNow(contractId, endpoints).catch((): PriceNowReading => UNEXPECTED),
    readPriceRecords(contractId, endpoints).catch((): PriceRecordsReading => UNEXPECTED),
  ]).then(([now, records]) => {
    underway.delete(contractId);
    return { now, records };
  });
  underway.set(contractId, reading);
  return reading;
}

/** When the desk asks the network; see {@link deskWatch}. */
export type DeskWatch = {
  /** The page loads: a published contract is read once. Before it is published, nothing is asked. */
  readonly start: () => void;
  /** A press of "Read again": what shows stays in place until answers newer than the press come. */
  readonly again: () => void;
  /** A press of "Record the price now" ended: a record that went through is read back, once. */
  readonly recordEnded: (change: RecordChange) => void;
};

/**
 * Follows the contract at `contractId` (`null` before it is published) for one
 * desk, and hands `show` each change to the desk's state, as React's state
 * setter takes it. An answer older than the newest press is left out, so a
 * slow reading never puts old numbers over new ones.
 */
export function deskWatch(
  contractId: string | null,
  show: (change: (state: DeskState) => DeskState) => void,
  endpoints?: Endpoints,
): DeskWatch {
  let turn = 0;
  const read = (afresh: boolean): void => {
    if (contractId === null) return;
    turn += 1;
    const mine = turn;
    show((state) => (afresh ? { ...state, busyReading: true } : { ...state, now: READING, records: READING, busyReading: true }));
    void readDesk(contractId, afresh, endpoints).then((answers) => {
      if (mine !== turn) return;
      show((state) => ({
        ...state,
        now: { kind: 'answer', answer: answers.now },
        records: { kind: 'answer', answer: answers.records },
        busyReading: false,
      }));
    });
  };
  return Object.freeze({
    start: () => read(false),
    again: () => read(true),
    recordEnded(change: RecordChange) {
      show((state) => deskAfterRecord(state, change));
      if (change.ok) read(true);
    },
  });
}
