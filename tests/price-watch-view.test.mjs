/**
 * What Price Watch's first page decides to show, checked without drawing it:
 * the words for a price, a time and a refusal (`app/price-text.ts`), and what
 * the desk shows for each thing the page can know (`app/price-view.ts`).
 *
 * Held here: a price's text is made from its whole number and its decimals
 * with no digit lost, rounded half up exactly on the half; prices a few
 * minutes apart read as different numbers in the list, under the pointer and
 * on the chart's axis; each of the contract's three refusals has its own words
 * in English and in Turkish, and any other number gets the kit's words; the
 * list is newest first and the chart oldest first; `deskShown` decides the
 * whole desk for each thing the page can know (the example before publishing,
 * one fault said once, no "Read again" and the guide again for a contract that
 * is gone, "Record the price now" only while a record can go ahead, at rest
 * once a press found the contract's stored data archived); and the example is
 * fixed, small and shaped as the contract's own records.
 *
 * Every function is handed its language, so nothing here depends on the
 * project's own language. Nothing reaches the network.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatDate, formatTime } from '../lib/format.js';
import { MESSAGES, t } from '../lib/i18n/index.js';
import { EXAMPLE_PRICE_NOW, EXAMPLE_RECORDS } from '../lib/price-watch/example-records.ts';
import { MOST_PRICE_DECIMALS, MOST_PRICE_RECORDS, PRICE_LOG_REFUSALS } from '../lib/stellar/price-log.ts';

import {
  PRICE_PLACES,
  markText,
  priceDigits,
  priceMark,
  priceText,
  priceWords,
  problemLine,
  refusalWords,
  shortAddress,
  whenWords,
} from '../app/price-text.ts';
import {
  DESK_START,
  READING,
  axisText,
  chartAxis,
  contractGone,
  deskAfterRecord,
  deskShown,
  exampleShown,
  priceShown,
  recordGate,
  recordOutcome,
  recordsShown,
} from '../app/price-view.ts';
import { problemWords } from '../app/stellar-problems.ts';

import { CONTRACT_ID, FRIEND, WALLET } from './fixtures/stellar/fake-network.mjs';

const LANGUAGES = ['en', 'tr'];

/** The price the live service answered when it was proven (14 decimals): 0.11112968528664 US dollars. */
const LIVE_PRICE = BigInt('11112968528664');
const LIVE_DECIMALS = 14;
const LIVE_SECONDS = 1796411700;

const answer = (value) => ({ kind: 'answer', answer: value });
const price = (over = {}) => ({ ok: true, price: LIVE_PRICE, decimals: LIVE_DECIMALS, pricedAt: LIVE_SECONDS, ...over });
const record = (over = {}) => ({
  price: LIVE_PRICE,
  decimals: LIVE_DECIMALS,
  pricedAt: LIVE_SECONDS,
  recordedAt: LIVE_SECONDS + 60,
  recordedBy: WALLET.publicKey(),
  ...over,
});
const refused = (code) => ({ ok: false, reason: 'call-refused', code });

test('a price is written from its whole number and its decimals, with six digits after the point', () => {
  assert.equal(PRICE_PLACES, 6);
  assert.equal(priceDigits(LIVE_PRICE, LIVE_DECIMALS), '0.111130');
  assert.equal(priceDigits(BigInt(12), 0), '12.000000');
  assert.equal(priceDigits(BigInt(11), 2), '0.110000');
  assert.equal(priceDigits(BigInt(123456), 6), '0.123456');
  assert.equal(priceDigits(BigInt('123456789012345678'), 14), '1234.567890');
  // A whole number far past what an ordinary number holds keeps every digit.
  assert.equal(priceDigits(BigInt('123456789012345678901234567890'), 4), '12345678901234567890123456.789000');
});

test('a price is rounded half up: exactly on the half goes up, one below it stays', () => {
  assert.equal(priceDigits(BigInt(11111149), 8), '0.111111');
  assert.equal(priceDigits(BigInt(11111150), 8), '0.111112');
  assert.equal(priceDigits(BigInt(11111151), 8), '0.111112');
  // The digits carry over into the whole part.
  assert.equal(priceDigits(BigInt(9999994), 7), '0.999999');
  assert.equal(priceDigits(BigInt(9999995), 7), '1.000000');
});

test('a price too small for six digits keeps its first two that are not zero, so it never reads as zero', () => {
  // The smallest price that still shows in six digits, and one place smaller.
  assert.equal(priceDigits(BigInt(10), 6), '0.000010');
  assert.equal(priceDigits(BigInt(10), 7), '0.0000010');
  assert.equal(priceDigits(BigInt(42), 7), '0.0000042');
  assert.equal(priceDigits(BigInt(425), 8), '0.0000043');
  assert.equal(priceDigits(BigInt(1), LIVE_DECIMALS), '0.00000000000001');
  assert.equal(priceDigits(BigInt(1), MOST_PRICE_DECIMALS), `0.${'0'.repeat(MOST_PRICE_DECIMALS - 1)}1`);
  // Nothing at or below zero reaches a page (the library refuses it); the text stays a number all the same.
  assert.equal(priceDigits(BigInt(0), LIVE_DECIMALS), '0.000000');
  assert.equal(priceDigits(BigInt(-5), LIVE_DECIMALS), '0.000000');
});

test('a price takes each language’s own decimal mark, and its unit is said in words with no sign', () => {
  assert.equal(priceText(LIVE_PRICE, LIVE_DECIMALS, 'en'), '0.111130');
  assert.equal(priceText(LIVE_PRICE, LIVE_DECIMALS, 'tr'), '0,111130');
  assert.equal(priceText(BigInt('123456789012345678'), 14, 'en'), '1,234.567890');
  assert.equal(priceText(BigInt('123456789012345678'), 14, 'tr'), '1.234,567890');
  assert.equal(priceWords(LIVE_PRICE, LIVE_DECIMALS, 'en'), '0.111130 US dollars');
  assert.equal(priceWords(LIVE_PRICE, LIVE_DECIMALS, 'tr'), '0,111130 ABD doları');
  for (const locale of LANGUAGES) assert.doesNotMatch(priceWords(LIVE_PRICE, LIVE_DECIMALS, locale), /[$€₺]|USD/u);
});

test('the price’s unit is said after the number in both languages, and never begins with another number', () => {
  // The desk draws the number and then this unit: "0.111130 US dollars for 1 XLM". A unit that began with "1 XLM"
  // would put two numbers side by side.
  assert.equal(MESSAGES.en['watch.priceUnit'], 'US dollars for 1 XLM');
  assert.equal(MESSAGES.tr['watch.priceUnit'], 'ABD doları (1 XLM için)');
  for (const locale of LANGUAGES) {
    assert.match(MESSAGES[locale]['watch.priceUnit'], /^\p{L}/u, locale);
    assert.ok(MESSAGES[locale]['watch.priceUnit'].includes('1 XLM'), locale);
  }
});

test('a chart mark is the price as an ordinary number, and its axis text never breaks on a huge or a strange one', () => {
  assert.equal(priceMark(LIVE_PRICE, LIVE_DECIMALS), 0.11112968528664);
  assert.equal(priceMark(BigInt(12), 0), 12);
  assert.equal(markText(0.11112968528664, 'en'), '0.111130');
  assert.equal(markText(0.11112968528664, 'tr'), '0,111130');
  assert.equal(axisText(0.25, 'tr'), '0,250000');
  for (const strange of [Number.NaN, Number.POSITIVE_INFINITY, -1, 0]) assert.equal(markText(strange, 'en'), '0.000000');
  // One below the limit keeps its decimals; on it and past it the number is written whole.
  assert.equal(markText(999999999999999, 'en'), '999,999,999,999,999.000000');
  assert.equal(markText(1e15, 'en'), '1,000,000,000,000,000');
  assert.match(markText(1e38, 'en'), /^[0-9,]+$/u);
});

test('an address is shortened to its first and last four characters, and a short one is left whole', () => {
  const whole = WALLET.publicKey();
  assert.equal(shortAddress(whole), `${whole.slice(0, 4)}…${whole.slice(-4)}`);
  assert.equal(shortAddress(whole).length, 9);
  assert.equal(shortAddress('GABCDEFGHIJK'), 'GABCDEFGHIJK');
  assert.equal(shortAddress('GABCDEFGHIJKL'), 'GABC…IJKL');
});

test('a time is a day with its year and a time of day, in each language’s order', () => {
  const moment = new Date(LIVE_SECONDS * 1000);
  for (const locale of LANGUAGES) {
    const words = whenWords(LIVE_SECONDS, locale);
    assert.equal(words, t('watch.dateTime', locale, { date: formatDate(moment, locale), time: formatTime(moment, locale) }));
    assert.ok(words.includes(formatDate(moment, locale)) && words.includes(formatTime(moment, locale)), words);
    assert.match(formatDate(moment, locale), /2026/u, 'the day shows its year');
  }
  assert.notEqual(whenWords(LIVE_SECONDS, 'en'), whenWords(LIVE_SECONDS, 'tr'));
});

test('each of the contract’s refusals has its own words in both languages, and any other number has none', () => {
  const numbers = Object.values(PRICE_LOG_REFUSALS);
  assert.deepEqual(numbers, [900, 901, 902]);
  for (const locale of LANGUAGES) {
    const words = numbers.map((code) => refusalWords(code, locale));
    assert.equal(new Set(words).size, 3, 'two refusals share their words');
    for (const line of words) {
      assert.equal(typeof line, 'string');
      assert.ok(Object.values(MESSAGES[locale]).includes(line), line);
    }
    // One before the first, one after the last, and no number at all.
    for (const other of [899, 903, 0, undefined]) assert.equal(refusalWords(other, locale), null);
  }
  assert.equal(refusalWords(900, 'en'), MESSAGES.en['watch.refusedServiceSilent']);
  assert.equal(refusalWords(901, 'en'), MESSAGES.en['watch.refusedNoPrice']);
  assert.equal(refusalWords(902, 'tr'), MESSAGES.tr['watch.refusedPriceNotPositive']);
});

test('a call that did not go ahead reads as the contract’s own refusal, or else as the kit’s words', () => {
  for (const locale of LANGUAGES) {
    assert.equal(problemLine(refused(900), locale), refusalWords(900, locale));
    // A number the contract does not have, or none: the kit's general words.
    assert.equal(problemLine(refused(903), locale), problemWords('call-refused', locale));
    assert.equal(problemLine({ reason: 'call-refused' }, locale), problemWords('call-refused', locale));
    // A refusal number means nothing beside another reason.
    assert.equal(problemLine({ reason: 'unreachable', code: 900 }, locale), problemWords('unreachable', locale));
    for (const reason of ['contract-not-found', 'contract-archived', 'busy', 'no-such-call', 'unexpected-answer', 'not-funded', 'declined']) {
      assert.equal(problemLine({ reason }, locale), problemWords(reason, locale));
    }
  }
});

test('the price now shows as a number with its time, as a wait, or as the reason in words', () => {
  for (const locale of LANGUAGES) {
    assert.deepEqual(priceShown(READING, locale), { kind: 'reading' });
    assert.deepEqual(priceShown(answer(price()), locale), {
      kind: 'price',
      text: priceText(LIVE_PRICE, LIVE_DECIMALS, locale),
      when: whenWords(LIVE_SECONDS, locale),
    });
    for (const code of [900, 901, 902]) {
      assert.deepEqual(priceShown(answer(refused(code)), locale), { kind: 'problem', words: refusalWords(code, locale), again: true });
    }
    assert.deepEqual(priceShown(answer({ ok: false, reason: 'unreachable' }), locale), {
      kind: 'problem',
      words: problemWords('unreachable', locale),
      again: true,
    });
    // A contract that is gone stays gone until it is published again: reading again is not offered.
    assert.deepEqual(priceShown(answer({ ok: false, reason: 'contract-not-found' }), locale), {
      kind: 'problem',
      words: problemWords('contract-not-found', locale),
      again: false,
    });
    // Every other fault may pass, so reading again is offered.
    for (const reason of ['busy', 'no-such-call', 'unexpected-answer', 'not-a-contract-address']) {
      assert.equal(priceShown(answer({ ok: false, reason }), locale).again, true, reason);
    }
  }
});

test('the stored records show oldest first on the chart and newest first in the list', () => {
  const first = record({ price: BigInt('10980000000000'), recordedAt: LIVE_SECONDS + 60 });
  const second = record({ price: BigInt('11210000000000'), recordedAt: LIVE_SECONDS + 360, recordedBy: FRIEND.publicKey() });
  for (const locale of LANGUAGES) {
    assert.deepEqual(recordsShown(READING, locale), { kind: 'reading' });
    // No record yet: the words ask for the first one only while a record can go ahead.
    assert.deepEqual(recordsShown(answer({ ok: true, records: [] }), locale), { kind: 'none', invite: true });
    assert.deepEqual(recordsShown(answer({ ok: true, records: [] }), locale, true), { kind: 'none', invite: true });
    assert.deepEqual(recordsShown(answer({ ok: true, records: [] }), locale, false), { kind: 'none', invite: false });
    assert.deepEqual(recordsShown(answer({ ok: false, reason: 'busy' }), locale), { kind: 'problem', words: problemWords('busy', locale) });

    const shown = recordsShown(answer({ ok: true, records: [first, second] }), locale);
    assert.equal(shown.kind, 'records');
    assert.deepEqual(shown.points.map((point) => point.at), [0, 1]);
    assert.deepEqual(shown.points.map((point) => point.price), [0.1098, 0.1121]);
    assert.deepEqual(shown.points.map((point) => point.words), [priceWords(first.price, 14, locale), priceWords(second.price, 14, locale)]);
    assert.deepEqual(shown.points.map((point) => point.when), [whenWords(first.recordedAt, locale), whenWords(second.recordedAt, locale)]);
    assert.deepEqual(shown.rows.map((row) => row.price), [priceText(second.price, 14, locale), priceText(first.price, 14, locale)]);
    const [newest, oldest] = shown.rows;
    assert.equal(newest.byWhole, FRIEND.publicKey());
    assert.equal(newest.by, `${FRIEND.publicKey().slice(0, 4)}…${FRIEND.publicKey().slice(-4)}`);
    assert.equal(oldest.byWhole, WALLET.publicKey());
    assert.equal(newest.pricedAt, whenWords(second.pricedAt, locale));
    assert.equal(newest.recordedAt, whenWords(second.recordedAt, locale));
    assert.equal(new Set(shown.rows.map((row) => row.key)).size, 2);
  }
});

test('the list takes the contract’s full count of records, each with its own line', () => {
  const records = Array.from({ length: MOST_PRICE_RECORDS }, (_, at) => record({ recordedAt: LIVE_SECONDS + at }));
  const shown = recordsShown(answer({ ok: true, records }), 'en');
  assert.equal(shown.points.length, MOST_PRICE_RECORDS);
  assert.equal(shown.rows.length, MOST_PRICE_RECORDS);
  // Two records in one second still get two lines.
  const twins = recordsShown(answer({ ok: true, records: [record(), record()] }), 'en');
  assert.equal(new Set(twins.rows.map((row) => row.key)).size, 2);
});

test('"Record the price now" is open only while the price can be read', () => {
  assert.equal(recordGate(null, READING), 'not-published');
  assert.equal(recordGate(null, answer(price())), 'not-published');
  assert.equal(recordGate(CONTRACT_ID, READING), 'reading');
  assert.equal(recordGate(CONTRACT_ID, answer(price())), 'open');
  for (const code of [900, 901, 902]) assert.equal(recordGate(CONTRACT_ID, answer(refused(code))), 'no-price');
  for (const reason of ['contract-not-found', 'unreachable', 'busy']) {
    assert.equal(recordGate(CONTRACT_ID, answer({ ok: false, reason })), 'no-price');
  }
  // A press found the contract's stored data archived: the button rests whatever the price reads.
  assert.equal(recordGate(CONTRACT_ID, answer(price()), false), 'open');
  assert.equal(recordGate(CONTRACT_ID, answer(price()), true), 'archived');
  assert.equal(recordGate(CONTRACT_ID, READING, true), 'archived');
  assert.equal(recordGate(CONTRACT_ID, answer(refused(900)), true), 'archived');
  assert.equal(recordGate(null, answer(price()), true), 'not-published');
});

test('the contract counts as gone only when a reading says it was not found', () => {
  const found = answer(price());
  const none = answer({ ok: true, records: [] });
  const gone = answer({ ok: false, reason: 'contract-not-found' });
  assert.equal(contractGone(READING, READING), false);
  assert.equal(contractGone(found, none), false);
  assert.equal(contractGone(gone, none), true);
  assert.equal(contractGone(found, gone), true);
  assert.equal(contractGone(gone, gone), true);
  // The price service not answering is not the contract being gone, nor is any other fault.
  assert.equal(contractGone(answer(refused(900)), none), false);
  for (const reason of ['contract-archived', 'unreachable', 'no-such-call']) {
    assert.equal(contractGone(answer({ ok: false, reason }), answer({ ok: false, reason })), false, reason);
  }
});

test('how a record ended reads as done, as an ordinary end, or as a fault with "nothing was recorded"', () => {
  const hash = 'ab'.repeat(32);
  for (const locale of LANGUAGES) {
    assert.deepEqual(recordOutcome({ ok: true, hash }, locale), { look: 'done', words: t('watch.recorded', locale), more: null, hash });
    // The person said no, or it may still go through: ordinary ends, never a fault.
    assert.deepEqual(recordOutcome({ ok: false, reason: 'declined', hash: null }, locale), {
      look: 'calm',
      words: problemWords('declined', locale),
      more: null,
      hash: null,
    });
    assert.deepEqual(recordOutcome({ ok: false, reason: 'still-pending', hash }, locale), {
      look: 'calm',
      words: problemWords('still-pending', locale),
      more: null,
      hash,
    });
    for (const code of [900, 901, 902]) {
      assert.deepEqual(recordOutcome({ ok: false, reason: 'call-refused', code, hash: null }, locale), {
        look: 'problem',
        words: refusalWords(code, locale),
        more: t('watch.nothingRecorded', locale),
        hash: null,
      });
    }
    // Refused on the network: the reference stays, for the link.
    assert.equal(recordOutcome({ ok: false, reason: 'call-refused', code: 900, hash }, locale).hash, hash);
    assert.equal(recordOutcome({ ok: false, reason: 'not-funded', hash: null }, locale).words, problemWords('not-funded', locale));
    assert.equal(recordOutcome({ ok: false, reason: 'wrong-account', hash: null }, locale).look, 'problem');
  }
});

/* ------------------------------------------------------------------------ */
/* The chart's price axis                                                   */
/* ------------------------------------------------------------------------ */

const mark = (value) => ({ at: 0, when: '', price: value, words: '' });
const axisOf = (...values) => chartAxis(values.map(mark));
const near = (a, b) => Math.abs(a - b) < 1e-12;

/** What every axis is held to: its marks inside it, four values evenly apart inside it, and no two reading the same. */
function assertAxis(axis, marks) {
  assert.ok(axis.low >= 0, 'the axis starts below zero');
  assert.ok(axis.high > axis.low);
  for (const value of marks) assert.ok(value >= axis.low && value <= axis.high, `${value} is off the axis`);
  assert.equal(axis.values.length, 4);
  const step = (axis.high - axis.low) / 4;
  axis.values.forEach((value, at) => assert.ok(near(value, axis.low + (at + 0.5) * step), 'a written value is out of its place'));
  for (const locale of LANGUAGES) {
    const written = axis.values.map((value) => axisText(value, locale));
    assert.equal(new Set(written).size, 4, `the axis writes one number twice: ${written.join(' | ')}`);
  }
}

test('the chart’s price axis leaves room around its marks, and never goes below zero', () => {
  // One mark, or marks all at one price: the price sits in the middle, with one hundredth of it each way.
  const one = axisOf(0.11);
  assertAxis(one, [0.11]);
  assert.ok(near(one.low, 0.1089) && near(one.high, 0.1111));
  assert.deepEqual(axisOf(0.11, 0.11), one);
  // Two prices: both inside, with room of 15% of their distance each way.
  const two = axisOf(0.1, 0.2);
  assertAxis(two, [0.1, 0.2]);
  assert.ok(near(two.low, 0.085) && near(two.high, 0.215));
  // An axis that would start below zero starts on it, and keeps its height.
  const fromZero = axisOf(0, 1);
  assertAxis(fromZero, [0, 1]);
  assert.equal(fromZero.low, 0);
  assert.ok(near(fromZero.high, 1.3));
  // A mark that is no number is left out of the axis.
  assert.deepEqual(axisOf(Number.NaN, 0.1, 0.2), two);
  // A price of nothing, a very small one and a large one still give a sound axis.
  assertAxis(axisOf(0), [0]);
  assertAxis(axisOf(0.000002), [0.000002]);
  assertAxis(axisOf(64000, 64010.5), [64000, 64010.5]);
  assertAxis(chartAxis([]), []);
});

test('prices a few minutes apart read as different numbers in the list, under the pointer and on the chart’s axis', () => {
  // Three prices as the live price service gives them minutes apart: they differ from the fifth digit on.
  const close = ['11112968000000', '11113512000000', '11110871000000'].map((whole, at) =>
    record({ price: BigInt(whole), pricedAt: LIVE_SECONDS + at * 300, recordedAt: LIVE_SECONDS + at * 300 + 60 }),
  );
  for (const locale of LANGUAGES) {
    const shown = recordsShown(answer({ ok: true, records: close }), locale);
    assert.equal(new Set(shown.rows.map((row) => row.price)).size, 3, 'two lines of the list read the same');
    assert.equal(new Set(shown.points.map((point) => point.words)).size, 3, 'two marks read the same under the pointer');
    assertAxis(chartAxis(shown.points), shown.points.map((point) => point.price));
  }
  const shown = recordsShown(answer({ ok: true, records: close }), 'en');
  assert.deepEqual(shown.rows.map((row) => row.price), ['0.111109', '0.111135', '0.111130']);
  assert.deepEqual(chartAxis(shown.points).values.map((value) => axisText(value, 'en')), ['0.111109', '0.111118', '0.111126', '0.111135']);
});

test('marks too close for the axis to tell apart get more room, the same on both sides, and wider ones keep their own', () => {
  // The smallest step between two written values is two of the last digit a price shows, so the axis is at least 0.000008 high.
  const least = 4 * 2 * 10 ** -PRICE_PLACES;
  // Two prices one last digit apart: their own room would be 0.0000013.
  const tight = axisOf(0.11113, 0.111131);
  assertAxis(tight, [0.11113, 0.111131]);
  assert.ok(near(tight.high - tight.low, least));
  assert.ok(near((tight.low + tight.high) / 2, 0.1111305), 'the marks stay in the middle');
  // Their own room just under the least height is widened; just over it is kept.
  const under = axisOf(0.11, 0.11 + (least - 1e-9) / 1.3);
  assert.ok(near(under.high - under.low, least));
  const over = axisOf(0.11, 0.11 + (least + 1e-9) / 1.3);
  assert.ok(over.high - over.low > least && near(over.high - over.low, least + 1e-9));
  assertAxis(under, [0.11]);
  assertAxis(over, [0.11]);
});

/* ------------------------------------------------------------------------ */
/* The whole desk                                                           */
/* ------------------------------------------------------------------------ */

const gone = Object.freeze({ ok: false, reason: 'contract-not-found' });
const noRecords = Object.freeze({ ok: true, records: [] });
const desk = (now, records, over = {}) => ({ ...DESK_START, now: answer(now), records: answer(records), ...over });

test('before the contract is published the desk shows the example, the guide and no "Read again", whatever else it knows', () => {
  for (const locale of LANGUAGES) {
    const example = exampleShown(EXAMPLE_PRICE_NOW, EXAMPLE_RECORDS, locale);
    const expected = {
      example: true,
      price: example.price,
      records: example.records,
      rows: example.records.rows,
      again: 'none',
      guide: 'setup',
      gate: 'not-published',
    };
    assert.deepEqual(deskShown(null, DESK_START, example, locale), expected);
    // Nothing the state could hold changes it: no reading is made before publishing.
    assert.deepEqual(deskShown(null, desk(price(), { ok: true, records: [record()] }, { busyReading: true, archived: true }), example, locale), expected);
  }
});

test('a published desk starts with both readings underway: no example, no guide, no list, and no record yet', () => {
  for (const locale of LANGUAGES) {
    const example = exampleShown(EXAMPLE_PRICE_NOW, EXAMPLE_RECORDS, locale);
    assert.deepEqual(deskShown(CONTRACT_ID, DESK_START, example, locale), {
      example: false,
      price: { kind: 'reading' },
      records: { kind: 'reading' },
      rows: null,
      again: 'ready',
      guide: null,
      gate: 'reading',
    });
    // While a reading is underway, "Read again" rests.
    assert.equal(deskShown(CONTRACT_ID, { ...DESK_START, busyReading: true }, example, locale).again, 'resting');
  }
});

test('a published desk shows the real price and the real records, never the example', () => {
  const records = [record(), record({ recordedAt: LIVE_SECONDS + 400, recordedBy: FRIEND.publicKey() })];
  for (const locale of LANGUAGES) {
    const example = exampleShown(EXAMPLE_PRICE_NOW, EXAMPLE_RECORDS, locale);
    const stored = recordsShown(answer({ ok: true, records }), locale);
    const shown = deskShown(CONTRACT_ID, desk(price(), { ok: true, records }), example, locale);
    assert.deepEqual(shown, {
      example: false,
      price: priceShown(answer(price()), locale),
      records: stored,
      rows: stored.rows,
      again: 'ready',
      guide: null,
      gate: 'open',
    });
    assert.equal(shown.rows[0].byWhole, FRIEND.publicKey(), 'the list is newest first');
    // "Read again" rests while the next reading is underway, and what shows stays in place.
    const reading = deskShown(CONTRACT_ID, desk(price(), { ok: true, records }, { busyReading: true }), example, locale);
    assert.deepEqual(reading, { ...shown, again: 'resting' });
  }
});

test('no record yet asks for the first one only while a record can go ahead', () => {
  for (const locale of LANGUAGES) {
    const example = exampleShown(EXAMPLE_PRICE_NOW, EXAMPLE_RECORDS, locale);
    const open = deskShown(CONTRACT_ID, desk(price(), noRecords), example, locale);
    assert.deepEqual(open.records, { kind: 'none', invite: true });
    assert.equal(open.rows, null);
    assert.equal(open.gate, 'open');
    // The price service does not answer: a record would be refused, so the desk does not ask for one.
    for (const code of [900, 901, 902]) {
      const shut = deskShown(CONTRACT_ID, desk(refused(code), noRecords), example, locale);
      assert.deepEqual(shut.records, { kind: 'none', invite: false }, String(code));
      assert.equal(shut.gate, 'no-price');
      assert.equal(shut.again, 'ready');
    }
    // The price is still being read, or the contract's stored data is archived: the same.
    assert.deepEqual(deskShown(CONTRACT_ID, { ...DESK_START, records: answer(noRecords) }, example, locale).records, { kind: 'none', invite: false });
    assert.deepEqual(deskShown(CONTRACT_ID, desk(price(), noRecords, { archived: true }), example, locale).records, { kind: 'none', invite: false });
  }
});

test('a refusal of the price shows where the price would be, and the stored records stay', () => {
  const records = [record()];
  for (const locale of LANGUAGES) {
    const example = exampleShown(EXAMPLE_PRICE_NOW, EXAMPLE_RECORDS, locale);
    const shown = deskShown(CONTRACT_ID, desk(refused(900), { ok: true, records }), example, locale);
    assert.deepEqual(shown.price, { kind: 'problem', words: refusalWords(900, locale), again: true });
    assert.equal(shown.records.kind, 'records');
    assert.equal(shown.rows.length, 1);
    assert.equal(shown.again, 'ready');
    assert.equal(shown.guide, null);
    assert.equal(shown.gate, 'no-price');
  }
});

test('one fault that stops both readings is said once, and two different faults are both said', () => {
  for (const locale of LANGUAGES) {
    const example = exampleShown(EXAMPLE_PRICE_NOW, EXAMPLE_RECORDS, locale);
    const unreachable = { ok: false, reason: 'unreachable' };
    const once = deskShown(CONTRACT_ID, desk(unreachable, unreachable), example, locale);
    assert.deepEqual(once.price, { kind: 'problem', words: problemWords('unreachable', locale), again: true });
    assert.deepEqual(once.records, { kind: 'quiet' });
    assert.equal(once.rows, null);
    assert.equal(once.again, 'ready');
    assert.equal(once.guide, null);

    const both = deskShown(CONTRACT_ID, desk(unreachable, { ok: false, reason: 'busy' }), example, locale);
    assert.deepEqual(both.records, { kind: 'problem', words: problemWords('busy', locale) });
    assert.notEqual(both.price.words, both.records.words);
  }
});

test('a contract that is gone from the test network: said once, no "Read again", the guide again, and no record', () => {
  for (const locale of LANGUAGES) {
    const example = exampleShown(EXAMPLE_PRICE_NOW, EXAMPLE_RECORDS, locale);
    assert.deepEqual(deskShown(CONTRACT_ID, desk(gone, gone), example, locale), {
      example: false,
      price: { kind: 'problem', words: problemWords('contract-not-found', locale), again: false },
      records: { kind: 'quiet' },
      rows: null,
      again: 'none',
      guide: 'cleared',
      gate: 'no-price',
    });
    // Either reading saying so brings the guide back.
    assert.equal(deskShown(CONTRACT_ID, desk(price(), gone), example, locale).guide, 'cleared');
    assert.equal(deskShown(CONTRACT_ID, desk(gone, noRecords), example, locale).guide, 'cleared');
    // Another fault is not the contract being gone: reading again is offered and no guide shows.
    const busy = { ok: false, reason: 'busy' };
    const other = deskShown(CONTRACT_ID, desk(busy, busy), example, locale);
    assert.equal(other.again, 'ready');
    assert.equal(other.guide, null);
  }
});

test('a press that found the contract’s stored data archived rests the button from then on, and nothing else changes', () => {
  const hash = 'ab'.repeat(32);
  const before = desk(price(), { ok: true, records: [record()] });
  // Only that one end is remembered: every other end leaves the desk as it was.
  for (const change of [
    { ok: true, hash },
    { ok: false, reason: 'declined', hash: null },
    { ok: false, reason: 'call-refused', code: 900, hash: null },
    { ok: false, reason: 'still-pending', hash },
    { ok: false, reason: 'contract-not-found', hash: null },
  ]) {
    assert.equal(deskAfterRecord(before, change), before, JSON.stringify(change));
  }
  const after = deskAfterRecord(before, { ok: false, reason: 'contract-archived', hash: null });
  assert.deepEqual(after, { ...before, archived: true });
  assert.equal(DESK_START.archived, false);

  for (const locale of LANGUAGES) {
    const example = exampleShown(EXAMPLE_PRICE_NOW, EXAMPLE_RECORDS, locale);
    const open = deskShown(CONTRACT_ID, before, example, locale);
    assert.equal(open.gate, 'open');
    // A reading still answers for such a contract, so the price and the records stay, and so does "Read again".
    assert.deepEqual(deskShown(CONTRACT_ID, after, example, locale), { ...open, gate: 'archived' });
  }
});

test('the example is fixed, small and shaped as the contract’s own records', () => {
  assert.ok(EXAMPLE_RECORDS.length >= 2 && EXAMPLE_RECORDS.length <= MOST_PRICE_RECORDS);
  assert.ok(Object.isFrozen(EXAMPLE_RECORDS) && Object.isFrozen(EXAMPLE_PRICE_NOW));
  let before = 0;
  for (const example of EXAMPLE_RECORDS) {
    assert.ok(Object.isFrozen(example));
    assert.equal(typeof example.price, 'bigint');
    assert.ok(example.price > BigInt(0));
    assert.equal(example.decimals, LIVE_DECIMALS);
    assert.ok(Number.isInteger(example.pricedAt) && Number.isInteger(example.recordedAt));
    assert.ok(example.recordedAt >= example.pricedAt, 'a record is made after its price was set');
    assert.ok(example.recordedAt > before, 'the example is oldest first');
    before = example.recordedAt;
    assert.ok([1, 2, 3].includes(example.exampleWallet));
    // Each example price reads exactly in the six digits the page shows.
    assert.equal(example.price % BigInt(10) ** BigInt(LIVE_DECIMALS - PRICE_PLACES), BigInt(0));
  }
  assert.ok(EXAMPLE_PRICE_NOW.pricedAt > before);
  assert.equal(priceDigits(EXAMPLE_PRICE_NOW.price, EXAMPLE_PRICE_NOW.decimals), '0.112318');
  // The example reads as a live price does: no two of its prices are the same, and none ends in a run of zeros.
  const digits = EXAMPLE_RECORDS.map((example) => priceDigits(example.price, example.decimals));
  assert.equal(new Set(digits).size, EXAMPLE_RECORDS.length);
  for (const text of [...digits, '0.112318']) assert.doesNotMatch(text, /00$/u, text);
});

test('the example view names example wallets in words and carries no wallet address', () => {
  for (const locale of LANGUAGES) {
    const shown = exampleShown(EXAMPLE_PRICE_NOW, EXAMPLE_RECORDS, locale);
    assert.deepEqual(shown.price, {
      kind: 'price',
      text: priceText(EXAMPLE_PRICE_NOW.price, EXAMPLE_PRICE_NOW.decimals, locale),
      when: whenWords(EXAMPLE_PRICE_NOW.pricedAt, locale),
    });
    assert.equal(shown.records.kind, 'records');
    assert.equal(shown.records.points.length, EXAMPLE_RECORDS.length);
    assert.deepEqual(shown.records.points.map((point) => point.at), EXAMPLE_RECORDS.map((_, at) => at));
    const newest = EXAMPLE_RECORDS[EXAMPLE_RECORDS.length - 1];
    assert.equal(shown.records.rows[0].price, priceText(newest.price, newest.decimals, locale));
    assert.equal(shown.records.rows[0].by, t('watch.exampleWallet', locale, { number: String(newest.exampleWallet) }));
    for (const row of shown.records.rows) {
      assert.equal(row.byWhole, null);
      assert.doesNotMatch(row.by, /[GC][A-Z2-7]{55}/u);
    }
    // What the server hands the browser is plain text and numbers only.
    assert.deepEqual(JSON.parse(JSON.stringify(shown)), shown);
  }
});
