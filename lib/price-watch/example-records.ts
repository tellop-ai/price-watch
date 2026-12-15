/**
 * The example the first page shows before the app's contract is published:
 * one price and eight records, fixed here and marked as an example on the
 * page. Nothing in it is read from the network, and nothing in it is a real
 * price, a real time or a real wallet.
 *
 * The shape is the contract's own (`lib/stellar/price-log.ts`), except for who
 * recorded each: an example has no wallets, so each record names one of three
 * example wallets by number and the page gives it words.
 */

import type { Price } from '../stellar/price-log.ts';

/** One example record: a price, when it was recorded, and which example wallet recorded it. */
export type ExampleRecord = Price & {
  readonly recordedAt: number;
  /** 1, 2 or 3: the page writes "Example wallet 1". */
  readonly exampleWallet: number;
};

/** The decimals the price service's prices have. */
const DECIMALS = 14;

/** 09:00 on 4 December 2026 (UTC), in seconds since 1970: the example's first price. */
const FIRST_PRICED_AT = Date.UTC(2026, 11, 4, 9, 0, 0) / 1000;

const MINUTE = 60;

/** A price in US dollars written with the six decimals the page shows, as the whole number the price service would give. */
function dollars(millionths: number): bigint {
  return BigInt(millionths) * BigInt(10) ** BigInt(DECIMALS - 6);
}

/** Each record: its price in millionths of a US dollar, minutes after the first, and its example wallet. */
const RECORDS: readonly (readonly [number, number, number])[] = Object.freeze([
  [109812, 0, 1],
  [110347, 15, 2],
  [110125, 35, 1],
  [110908, 50, 3],
  [111436, 70, 2],
  [111219, 85, 1],
  [111784, 105, 3],
  [112093, 120, 2],
]);

/** The example's stored records, oldest first, as the contract answers them. */
export const EXAMPLE_RECORDS: readonly ExampleRecord[] = Object.freeze(
  RECORDS.map(([price, minutes, exampleWallet]) =>
    Object.freeze({
      price: dollars(price),
      decimals: DECIMALS,
      pricedAt: FIRST_PRICED_AT + minutes * MINUTE,
      // A record is made a little after the price service set the price.
      recordedAt: FIRST_PRICED_AT + minutes * MINUTE + 2 * MINUTE,
      exampleWallet,
    }),
  ),
);

/** The example's price now: five minutes after the last record's price. */
export const EXAMPLE_PRICE_NOW: Price = Object.freeze({
  price: dollars(112318),
  decimals: DECIMALS,
  pricedAt: FIRST_PRICED_AT + 125 * MINUTE,
});
