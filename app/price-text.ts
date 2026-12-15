/**
 * The words for a price, a time and a refusal, in the reader's language.
 *
 * A price comes from the contract as a whole number in a `bigint` with its own
 * count of decimals (`lib/stellar/price-log.ts`). The text is made with whole
 * numbers only, never with an ordinary number, so no digit is lost: the digits
 * are split at `decimals`, rounded half up to {@link PRICE_PLACES} places, and
 * given the language's decimal mark by `formatDecimal`. The unit is US dollars,
 * said in words beside the number and never as a sign.
 *
 * Pure: nothing here reads the network, the clock or the page.
 */

import { formatDate, formatDecimal, formatTime } from '../lib/format.js';
import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';
import type { StellarProblem } from '../lib/stellar/network.ts';
import { PRICE_LOG_REFUSALS } from '../lib/stellar/price-log.ts';

import { problemWords } from './stellar-problems.ts';

/**
 * How many digits a price shows after the decimal mark, everywhere on the
 * page. Six, because the price service sets a new price every few minutes and
 * two prices that close differ only in the fifth or sixth digit: with fewer,
 * the chart would move while every number beside it read the same.
 */
export const PRICE_PLACES = 6;

const TEN = BigInt(10);
const ZERO = BigInt(0);

/**
 * `price / 10 ** decimals` as plain decimal text with exactly `places` digits
 * after the point, rounded half up: 11112968528664 with 14 decimals is
 * "0.111130". A price too small to show in `places` digits keeps the digits it
 * needs to show its first two that are not zero, so a price above zero never
 * reads as zero.
 */
export function priceDigits(price: bigint, decimals: number, places: number = PRICE_PLACES): string {
  if (price <= ZERO) return (0).toFixed(places);
  let shown = places;
  if (decimals > places) {
    // The place of the first digit that is not zero, counted after the point: 0.00042 has its first at place 4.
    const firstPlace = decimals - String(price).length + 1;
    if (firstPlace + 1 > places) shown = Math.min(decimals, firstPlace + 1);
  }
  let whole: bigint;
  if (decimals <= shown) {
    whole = price * TEN ** BigInt(shown - decimals);
  } else {
    const cut = TEN ** BigInt(decimals - shown);
    whole = (price + cut / BigInt(2)) / cut;
  }
  const digits = String(whole).padStart(shown + 1, '0');
  return shown === 0 ? digits : `${digits.slice(0, -shown)}.${digits.slice(-shown)}`;
}

/** A price as the reader's language writes a number: "0.111130", "0,111130". */
export function priceText(price: bigint, decimals: number, locale: Locale): string {
  return formatDecimal(priceDigits(price, decimals), locale);
}

/** A price with its unit in words: "0.111130 US dollars". */
export function priceWords(price: bigint, decimals: number, locale: Locale): string {
  return t('watch.priceInDollars', locale, { price: priceText(price, decimals, locale) });
}

/** A price as a mark on the chart. An ordinary number is enough for a mark, never for a sum. */
export function priceMark(price: bigint, decimals: number): number {
  return Number(price) / 10 ** decimals;
}

/** A chart's own number in the reader's language, with the places a price shows. */
export function markText(value: number, locale: Locale): string {
  const mark = Number.isFinite(value) && value > 0 ? value : 0;
  // A number this large is written without its decimals: beyond here an ordinary number has none to give.
  if (mark >= 1e15) return formatDecimal(BigInt(Math.round(mark)).toString(), locale);
  return formatDecimal(mark.toFixed(PRICE_PLACES), locale);
}

/** A wallet or contract address shortened for reading: its first and last four characters. */
export function shortAddress(address: string): string {
  return address.length <= 12 ? address : `${address.slice(0, 4)}…${address.slice(-4)}`;
}

/** A time from the contract (whole seconds since 1970) as a day and a time of day, in the app's local zone. */
export function whenWords(seconds: number, locale: Locale): string {
  const moment = new Date(seconds * 1000);
  return t('watch.dateTime', locale, { date: formatDate(moment, locale), time: formatTime(moment, locale) });
}

/**
 * The words for one of the contract's own refusals, by its number, or `null`
 * for a number the contract does not have. Each key is written out, so that a
 * check that looks for message keys in the code finds every one.
 */
export function refusalWords(code: number | undefined, locale: Locale): string | null {
  switch (code) {
    case PRICE_LOG_REFUSALS.serviceDidNotAnswer:
      return t('watch.refusedServiceSilent', locale);
    case PRICE_LOG_REFUSALS.noPrice:
      return t('watch.refusedNoPrice', locale);
    case PRICE_LOG_REFUSALS.priceNotPositive:
      return t('watch.refusedPriceNotPositive', locale);
    default:
      return null;
  }
}

/** Why a call did not go ahead, in words: the contract's own refusal when it has one, else the kit's words. */
export function problemLine(problem: { readonly reason: StellarProblem; readonly code?: number }, locale: Locale): string {
  const own = problem.reason === 'call-refused' ? refusalWords(problem.code, locale) : null;
  return own ?? problemWords(problem.reason, locale);
}
