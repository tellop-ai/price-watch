/**
 * The app's calls to its `price-log` contract (`contracts/price-log/`): a
 * public record of XLM's price in US dollars, which the contract asks of a
 * price service on Stellar's test network.
 *
 * Built on the three general calls of `contract.ts`, as `docs/stellar/contracts.md`
 * says ("Calling it from the page"):
 *
 *  - {@link readPriceNow}: the price now, which the contract asks of the price
 *    service; one read, nothing signed and nothing stored;
 *  - {@link readPriceRecords}: the stored records, oldest first, at most
 *    {@link MOST_PRICE_RECORDS}; one read;
 *  - {@link prepareRecordPrice}: "record the price now", prepared for the
 *    connected wallet to sign;
 *  - {@link recordPrice}: prepared, signed in the wallet (`signWithWallet`) and
 *    sent (`sendCall`), each step reported through `onStage` so the page can
 *    say what it waits for.
 *
 * A price is a whole number in a `bigint` with its own count of decimals: the
 * price in US dollars is `price / 10 ** decimals` (14 decimals from the price
 * service this app starts with). A time is whole seconds since 1970 (UTC).
 *
 * Every answer is `{ ok: true, ... }` or `{ ok: false, reason, code? }`, where
 * `reason` is one of `STELLAR_PROBLEMS` and `code` is the contract's own number
 * when it said no (`call-refused`): one of {@link PRICE_LOG_REFUSALS}. Every
 * answer the network gives is checked for its shape before use.
 *
 * The contract's address comes from its record, through
 * `loadContractRecord('price-log')` on the server; never written here.
 */

import { prepareCall, readContract, sendCall } from './contract.ts';
import { signWithWallet } from './freighter.ts';
import { isRecord } from './http.ts';
import { isAccountAddress, isContractAddress } from './network.ts';
import type { Endpoints, StellarProblem } from './network.ts';

/** The contract's own refusals, by the numbers `contracts/price-log/src/lib.rs` gives them. */
export const PRICE_LOG_REFUSALS = Object.freeze({
  /**
   * The price service did not answer with a price: nothing is at its address, the address is not a
   * contract's, it failed, it lacks a call the contract makes, or it answered something that is not a price.
   */
  serviceDidNotAnswer: 900,
  /** The price service has no price for XLM right now. */
  noPrice: 901,
  /** The price service answered a price of zero or less. */
  priceNotPositive: 902,
} as const);

/** How many records the contract keeps: one more removes the oldest. */
export const MOST_PRICE_RECORDS = 30;

/**
 * The most decimals a price has: the contract's own limit (it refuses a price
 * service that answers more). The contract's whole numbers have at most 39
 * digits, so a price with more decimals than this could never reach 1.
 */
export const MOST_PRICE_DECIMALS = 38;

/** The latest time read, in seconds since 1970: the last one a page's date can show. */
export const LATEST_SECONDS = 8_640_000_000_000;

/** A call that did not go ahead, and why. `code` is the contract's own number when it refused. */
export type PriceLogProblem = { readonly ok: false; readonly reason: StellarProblem; readonly code?: number };

/** A price as the price service gave it. */
export type Price = {
  /** XLM's price in US dollars as a whole number: divide by 10 to the power of `decimals`. Above 0. */
  readonly price: bigint;
  /** How many decimals `price` has. */
  readonly decimals: number;
  /** When the price service set this price, in seconds since 1970 (UTC). */
  readonly pricedAt: number;
};

/** One stored record: a price, and who recorded it when. */
export type PriceRecord = Price & {
  /** When it was recorded, in seconds since 1970 (UTC): the network's own time. */
  readonly recordedAt: number;
  /** The wallet that recorded it. */
  readonly recordedBy: string;
};

export type PriceNowReading = ({ readonly ok: true } & Price) | PriceLogProblem;

export type PriceRecordsReading =
  | {
      readonly ok: true;
      /** Oldest first, at most {@link MOST_PRICE_RECORDS}. */
      readonly records: readonly PriceRecord[];
    }
  | PriceLogProblem;

export type PreparedRecord = { readonly ok: true; readonly xdr: string } | PriceLogProblem;

/** How a record ended. `hash` is set when it is, or may be, on the network. */
export type RecordChange = { readonly ok: true; readonly hash: string } | (PriceLogProblem & { readonly hash: string | null });

/** The steps of a record, in order. */
export type RecordStage = 'preparing' | 'approving' | 'sending';

const UNEXPECTED: PriceLogProblem = Object.freeze({ ok: false, reason: 'unexpected-answer' });

function problemOf(reading: { readonly reason: StellarProblem; readonly code?: number }): PriceLogProblem {
  return reading.code === undefined ? { ok: false, reason: reading.reason } : { ok: false, reason: reading.reason, code: reading.code };
}

/** Whether `value` has exactly the fields named, and no other. */
function hasOnly(value: Record<string, unknown>, fields: readonly string[]): boolean {
  const names = Object.keys(value);
  return names.length === fields.length && fields.every((field) => Object.hasOwn(value, field));
}

/** A `u64` time from the contract, as whole seconds a page's date can show, or `null`. */
function secondsOf(value: unknown): number | null {
  if (typeof value !== 'bigint' || value < BigInt(0) || value > BigInt(LATEST_SECONDS)) return null;
  return Number(value);
}

/** The three fields every price has, checked, or `null`. */
function priceOf(value: Record<string, unknown>): Price | null {
  const { price, decimals } = value;
  if (typeof price !== 'bigint' || price <= BigInt(0)) return null;
  if (typeof decimals !== 'number' || !Number.isInteger(decimals) || decimals < 0 || decimals > MOST_PRICE_DECIMALS) return null;
  const pricedAt = secondsOf(value.priced_at);
  return pricedAt === null ? null : { price, decimals, pricedAt };
}

const PRICE_NOW_FIELDS = Object.freeze(['price', 'decimals', 'priced_at']);
const PRICE_RECORD_FIELDS = Object.freeze([...PRICE_NOW_FIELDS, 'recorded_at', 'recorded_by']);

/** One stored record as the contract answers it, checked, or `null`. */
function recordOf(value: unknown): PriceRecord | null {
  if (!isRecord(value) || !hasOnly(value, PRICE_RECORD_FIELDS)) return null;
  const price = priceOf(value);
  const recordedAt = secondsOf(value.recorded_at);
  const recordedBy = value.recorded_by;
  if (price === null || recordedAt === null) return null;
  if (!isAccountAddress(recordedBy) && !isContractAddress(recordedBy)) return null;
  return { ...price, recordedAt, recordedBy };
}

/** XLM's price now, which the contract asks of the price service: one read, nothing signed, nothing stored. */
export async function readPriceNow(contractId: string, endpoints?: Endpoints): Promise<PriceNowReading> {
  const reading = await readContract(contractId, 'price_now', [], endpoints);
  if (!reading.ok) return problemOf(reading);
  if (!isRecord(reading.value) || !hasOnly(reading.value, PRICE_NOW_FIELDS)) return UNEXPECTED;
  const price = priceOf(reading.value);
  return price === null ? UNEXPECTED : { ok: true, ...price };
}

/** The stored records, oldest first, at most {@link MOST_PRICE_RECORDS}: one read, nothing signed. */
export async function readPriceRecords(contractId: string, endpoints?: Endpoints): Promise<PriceRecordsReading> {
  const reading = await readContract(contractId, 'records', [], endpoints);
  if (!reading.ok) return problemOf(reading);
  if (!Array.isArray(reading.value) || reading.value.length > MOST_PRICE_RECORDS) return UNEXPECTED;
  const records: PriceRecord[] = [];
  for (const value of reading.value) {
    const record = recordOf(value);
    if (record === null) return UNEXPECTED;
    records.push(record);
  }
  return { ok: true, records };
}

/** "Record the price now" by `wallet` (`G...`), prepared for that wallet to sign. */
export async function prepareRecordPrice(contractId: string, wallet: string, endpoints?: Endpoints): Promise<PreparedRecord> {
  const prepared = await prepareCall(contractId, 'record_price', [{ type: 'address', value: wallet }], wallet, endpoints);
  return prepared.ok ? { ok: true, xdr: prepared.xdr } : problemOf(prepared);
}

/**
 * Sends what the wallet signed and waits a bounded time. One that may still go
 * through is `still-pending` with its `hash`; one refused on the network keeps
 * its `hash` too (it is on the explorer). One the network never took has none.
 */
export async function sendSignedRecord(signedXdr: string, endpoints?: Endpoints): Promise<RecordChange> {
  const sent = await sendCall(signedXdr, endpoints);
  if (sent.ok) return { ok: true, hash: sent.hash };
  const hash = sent.hash ?? null;
  if (sent.status === 'pending') return { ok: false, reason: 'still-pending', hash };
  return { ...problemOf(sent), hash: sent.status === 'failed' ? hash : null };
}

const NO_STAGES = (): void => {};

/** `wallet` records the price now: prepared, signed in that wallet, sent. */
export async function recordPrice(
  contractId: string,
  wallet: string,
  onStage: (stage: RecordStage) => void = NO_STAGES,
  endpoints?: Endpoints,
): Promise<RecordChange> {
  onStage('preparing');
  const prepared = await prepareRecordPrice(contractId, wallet, endpoints);
  if (!prepared.ok) return { ...prepared, hash: null };
  onStage('approving');
  const signed = await signWithWallet(prepared.xdr, wallet);
  if (!signed.ok) return { ok: false, reason: signed.reason, hash: null };
  onStage('sending');
  return sendSignedRecord(signed.signedXdr, endpoints);
}
