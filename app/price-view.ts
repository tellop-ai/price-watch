/**
 * What the price desk shows, decided from what the page knows. Pure: the
 * components beside this file find things out and draw what these functions
 * answer, and `deskShown` is the one place that decides the whole desk.
 *
 * The page knows three things: whether the app's contract is published (its
 * address, or `null`), the two readings of that contract (the price now and
 * the stored records), and how the last press of "Record the price now" ended.
 */

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';
import type { StellarProblem } from '../lib/stellar/network.ts';
import type { Price, PriceNowReading, PriceRecord, PriceRecordsReading, RecordChange } from '../lib/stellar/price-log.ts';
import type { ExampleRecord } from '../lib/price-watch/example-records.ts';

import { PRICE_PLACES, markText, priceMark, priceText, priceWords, problemLine, shortAddress, whenWords } from './price-text.ts';

/** One reading of the contract: underway, or its answer. */
export type Reading<Answer> = { readonly kind: 'reading' } | { readonly kind: 'answer'; readonly answer: Answer };

export const READING: Reading<never> = Object.freeze({ kind: 'reading' });

/** The price panel's top part. */
export type PriceShown =
  | { readonly kind: 'reading' }
  /** A price: its number, and when the price service set it. */
  | { readonly kind: 'price'; readonly text: string; readonly when: string }
  /** No price: why, in words. `again` says whether reading again may help. */
  | { readonly kind: 'problem'; readonly words: string; readonly again: boolean };

/** One mark on the chart. */
export type ChartPoint = {
  /** Its place from the left, from 0: the oldest record first. */
  readonly at: number;
  /** When it was recorded, in words. */
  readonly when: string;
  /** The price as a mark. */
  readonly price: number;
  /** The price in words, exact. */
  readonly words: string;
};

/** One line of the records list. */
export type RecordRow = {
  readonly key: string;
  readonly price: string;
  readonly pricedAt: string;
  readonly recordedAt: string;
  /** Who recorded it, shortened for reading. */
  readonly by: string;
  /** The whole wallet address, when there is one. */
  readonly byWhole: string | null;
};

/** The chart and the list. */
export type RecordsShown =
  | { readonly kind: 'reading' }
  /** Nothing to say here: the fault shown with the price already says why. */
  | { readonly kind: 'quiet' }
  /** No record yet. `invite` says whether a record can be made now, so the words may ask for the first one. */
  | { readonly kind: 'none'; readonly invite: boolean }
  /** `points` are oldest first, for the chart; `rows` are newest first, for the list. */
  | { readonly kind: 'records'; readonly points: readonly ChartPoint[]; readonly rows: readonly RecordRow[] }
  | { readonly kind: 'problem'; readonly words: string };

/** Everything the example view shows: made on the server, so the browser draws the same words. */
export type ExampleShown = {
  readonly price: PriceShown;
  readonly records: RecordsShown;
};

/**
 * What a reading answers when the contract is no longer on the test network
 * (Stellar cleared it). It stays so until the contract is published again.
 */
const NOT_ON_THE_NETWORK: StellarProblem = 'contract-not-found';

function priceOf(price: Price, locale: Locale): PriceShown {
  return { kind: 'price', text: priceText(price.price, price.decimals, locale), when: whenWords(price.pricedAt, locale) };
}

/** What the price panel's top part shows for the reading of the price now. */
export function priceShown(reading: Reading<PriceNowReading>, locale: Locale): PriceShown {
  if (reading.kind === 'reading') return { kind: 'reading' };
  const { answer } = reading;
  if (answer.ok) return priceOf(answer, locale);
  // A contract that is gone stays gone until it is published again: reading again cannot help.
  return { kind: 'problem', words: problemLine(answer, locale), again: answer.reason !== NOT_ON_THE_NETWORK };
}

function pointOf(record: Price & { readonly recordedAt: number }, at: number, locale: Locale): ChartPoint {
  return {
    at,
    when: whenWords(record.recordedAt, locale),
    price: priceMark(record.price, record.decimals),
    words: priceWords(record.price, record.decimals, locale),
  };
}

function rowOf(record: PriceRecord, at: number, locale: Locale): RecordRow {
  return {
    key: `${at}-${record.recordedAt}`,
    price: priceText(record.price, record.decimals, locale),
    pricedAt: whenWords(record.pricedAt, locale),
    recordedAt: whenWords(record.recordedAt, locale),
    by: shortAddress(record.recordedBy),
    byWhole: record.recordedBy,
  };
}

/**
 * What the chart and the list show for the reading of the stored records.
 * `invite` says whether a record can be made now: only then do the words for
 * "no record yet" ask for the first one.
 */
export function recordsShown(reading: Reading<PriceRecordsReading>, locale: Locale, invite: boolean = true): RecordsShown {
  if (reading.kind === 'reading') return { kind: 'reading' };
  const { answer } = reading;
  if (!answer.ok) return { kind: 'problem', words: problemLine(answer, locale) };
  if (answer.records.length === 0) return { kind: 'none', invite };
  return {
    kind: 'records',
    points: answer.records.map((record, at) => pointOf(record, at, locale)),
    rows: answer.records.map((record, at) => rowOf(record, at, locale)).reverse(),
  };
}

/** The example view: the fixed example's price and records, in words. */
export function exampleShown(price: Price, records: readonly ExampleRecord[], locale: Locale): ExampleShown {
  return {
    price: priceOf(price, locale),
    records: {
      kind: 'records',
      points: records.map((record, at) => pointOf(record, at, locale)),
      rows: records
        .map((record, at) => ({
          key: `example-${at}`,
          price: priceText(record.price, record.decimals, locale),
          pricedAt: whenWords(record.pricedAt, locale),
          recordedAt: whenWords(record.recordedAt, locale),
          by: t('watch.exampleWallet', locale, { number: String(record.exampleWallet) }),
          byWhole: null,
        }))
        .reverse(),
    },
  };
}

/** Whether "Record the price now" can go ahead, or why it rests. */
export type RecordGate =
  /** The price can be read, so a record can be made. */
  | 'open'
  /** The app's contract is not published yet. */
  | 'not-published'
  /** The price is being read. */
  | 'reading'
  /** The price cannot be read now, so a record would be refused the same way. */
  | 'no-price'
  /** A press found the contract's stored data archived: every further press would be refused the same way. */
  | 'archived';

/**
 * A press of "Record the price now" asks the price service exactly as the
 * reading of the price now does. So the button is drawn only while that
 * reading works: a button whose every press refuses is never drawn.
 *
 * `archived` is what the last press found (`deskAfterRecord`). A reading still
 * answers for a contract whose stored data is archived, so only a press can
 * find it out; from then on the button rests.
 */
export function recordGate(contractId: string | null, now: Reading<PriceNowReading>, archived: boolean = false): RecordGate {
  if (contractId === null) return 'not-published';
  if (archived) return 'archived';
  if (now.kind === 'reading') return 'reading';
  return now.answer.ok ? 'open' : 'no-price';
}

/** Whether either reading says the contract is gone from the test network (it was cleared). */
export function contractGone(now: Reading<PriceNowReading>, records: Reading<PriceRecordsReading>): boolean {
  const gone = (reading: Reading<PriceNowReading | PriceRecordsReading>): boolean =>
    reading.kind === 'answer' && !reading.answer.ok && reading.answer.reason === NOT_ON_THE_NETWORK;
  return gone(now) || gone(records);
}

/** What the desk knows of the published contract at one moment. */
export type DeskState = {
  readonly now: Reading<PriceNowReading>;
  readonly records: Reading<PriceRecordsReading>;
  /** A reading is underway, so "Read again" rests. */
  readonly busyReading: boolean;
  /** A press of "Record the price now" found the contract's stored data archived. */
  readonly archived: boolean;
};

/** The desk as a page starts: both readings underway, nothing else known. */
export const DESK_START: DeskState = Object.freeze({ now: READING, records: READING, busyReading: false, archived: false });

/** Everything the desk draws, decided in one place. */
export type DeskShown = {
  /** Whether the numbers are the fixed example, shown until the contract is published. */
  readonly example: boolean;
  readonly price: PriceShown;
  /** The chart's part of the desk. */
  readonly records: RecordsShown;
  /** The lines of the list under the desk, or `null` when there is no list to draw. */
  readonly rows: readonly RecordRow[] | null;
  /** Whether "Read again" is drawn, and whether it rests because a reading is underway. */
  readonly again: 'none' | 'ready' | 'resting';
  /** The guide beside the desk: before the contract is published, after the test network was cleared, or none. */
  readonly guide: 'setup' | 'cleared' | null;
  readonly gate: RecordGate;
};

/**
 * What the desk draws for what the page knows: `contractId` (`null` before the
 * contract is published), the desk's `state`, and the `example`.
 *
 *  - Before publishing: the example, the guide, and no "Read again".
 *  - Published: the two readings in words. One fault that stops both readings
 *    is said once, with the price, and the chart's part stays quiet.
 *  - A contract that is gone from the test network: the guide comes back as
 *    "cleared", and "Read again" goes, because reading again cannot help.
 *  - "Record the price now" is open only while a record can go ahead.
 */
export function deskShown(contractId: string | null, state: DeskState, example: ExampleShown, locale: Locale): DeskShown {
  if (contractId === null) {
    const rows = example.records.kind === 'records' ? example.records.rows : null;
    return { example: true, price: example.price, records: example.records, rows, again: 'none', guide: 'setup', gate: 'not-published' };
  }
  const gate = recordGate(contractId, state.now, state.archived);
  const price = priceShown(state.now, locale);
  const stored = recordsShown(state.records, locale, gate === 'open');
  const saidOnce = price.kind === 'problem' && stored.kind === 'problem' && price.words === stored.words;
  const againUseful = !(price.kind === 'problem' && !price.again);
  return {
    example: false,
    price,
    records: saidOnce ? { kind: 'quiet' } : stored,
    rows: stored.kind === 'records' ? stored.rows : null,
    again: !againUseful ? 'none' : state.busyReading ? 'resting' : 'ready',
    guide: contractGone(state.now, state.records) ? 'cleared' : null,
    gate,
  };
}

/**
 * The desk after a press of "Record the price now" ended with `change`. A
 * record on a contract whose stored data is archived is refused before the
 * wallet is asked, and so would every later press be: the desk remembers it,
 * and the button rests (`recordGate`).
 */
export function deskAfterRecord(state: DeskState, change: RecordChange): DeskState {
  return !change.ok && change.reason === 'contract-archived' ? { ...state, archived: true } : state;
}

/** How the last press of "Record the price now" ended, as the page shows it. */
export type RecordOutcome = {
  /** `done`: recorded. `calm`: an ordinary end that is not a fault (the person said no, or it may still go through). */
  readonly look: 'done' | 'calm' | 'problem';
  readonly words: string;
  /** A second line under the words, or `null`. */
  readonly more: string | null;
  /** The record's reference on the network, for the Stellar Expert link, or `null`. */
  readonly hash: string | null;
};

/** The words for how a press of "Record the price now" ended. */
export function recordOutcome(change: RecordChange, locale: Locale): RecordOutcome {
  if (change.ok) return { look: 'done', words: t('watch.recorded', locale), more: null, hash: change.hash };
  const words = problemLine(change, locale);
  if (change.reason === 'declined' || change.reason === 'still-pending') return { look: 'calm', words, more: null, hash: change.hash };
  return { look: 'problem', words, more: t('watch.nothingRecorded', locale), hash: change.hash };
}

/** How many values the chart's price axis writes. */
const AXIS_VALUES = 4;

/**
 * The smallest distance between two values the axis writes: two of the last
 * digit a price shows. So the axis never writes one number twice, and prices
 * that read the same in the list never look far apart on the chart.
 */
const SMALLEST_AXIS_STEP = 2 * 10 ** -PRICE_PLACES;

/**
 * The chart's price axis: the lowest and highest value it shows, and the
 * values it writes beside its lines. The written values are evenly apart and
 * inside the axis, half a step from each end, so none sits on the chart's edge.
 */
export type ChartAxis = { readonly low: number; readonly high: number; readonly values: readonly number[] };

/** The chart's price axis for `points`: the marks with a little room around them. */
export function chartAxis(points: readonly ChartPoint[]): ChartAxis {
  const prices = points.map((point) => point.price).filter((price) => Number.isFinite(price));
  let low = prices.length === 0 ? 0 : Math.min(...prices);
  let high = prices.length === 0 ? 0 : Math.max(...prices);
  // Marks all at one price get room of one hundredth of it each way, so the line sits in the middle.
  const room = high > low ? (high - low) * 0.15 : high * 0.01;
  low -= room;
  high += room;
  // Marks closer together than the axis can tell apart in words get more room, the same on both sides.
  const short = AXIS_VALUES * SMALLEST_AXIS_STEP - (high - low);
  if (short > 0) {
    low -= short / 2;
    high += short / 2;
  }
  // A price is never below zero: an axis that would start below it starts on it, and keeps its height.
  if (low < 0) {
    high -= low;
    low = 0;
  }
  const step = (high - low) / AXIS_VALUES;
  return { low, high, values: Array.from({ length: AXIS_VALUES }, (_, at) => low + (at + 0.5) * step) };
}

/** A value of the chart's price axis in words. */
export function axisText(value: number, locale: Locale): string {
  return markText(value, locale);
}
