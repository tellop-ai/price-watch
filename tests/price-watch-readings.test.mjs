/**
 * What the first page asks of the network for its two readings, and when
 * (`app/price-readings.ts`), against the stand-in RPC service of
 * `tests/fixtures/stellar/fake-network.mjs`.
 *
 * Held here: one load of the page reads the price now once and the stored
 * records once, through the app's own contract and never from the price
 * service; two mounts of the page share that one reading; a reading after a
 * record is newer than the record, even when another was underway; a reading
 * that has ended is not kept; and a contract's refusal or a network that does
 * not answer comes back as an answer, never as an error.
 *
 * And the desk's own rule for when it asks (`deskWatch`, AGENTS.md rule 3):
 * nothing before the contract is published; once as a published page loads;
 * once more after a record that went through, and never after one that did
 * not; on a press of "Read again", with what shows kept in place until newer
 * answers come; never on a timer; and an answer older than the newest press
 * never shows.
 *
 * Nothing reaches the network, and nothing is written to the console.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { xdr } from '@stellar/stellar-sdk';

import { readdirSync, readFileSync } from 'node:fs';

import { deskWatch, readDesk } from '../app/price-readings.ts';
import { DESK_START } from '../app/price-view.ts';
import {
  CONTRACT_ID,
  ENDPOINTS,
  WALLET,
  captureConsole,
  diagnosticContractError,
  installFakeNetwork,
  invocationOf,
  readBack,
  scAddress,
  scI128,
  scU64,
  simulationError,
  simulationSuccess,
} from './fixtures/stellar/fake-network.mjs';

const PRICE = BigInt('11112968528664');

/** A contract's struct as the network gives it: a map of its fields by name, in the order of their names. */
function scStruct(fields) {
  return xdr.ScVal.scvMap(
    Object.keys(fields)
      .sort()
      .map((name) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(name), val: fields[name] })),
  );
}

const priceFields = (price) => ({ price: scI128(price), decimals: xdr.ScVal.scvU32(14), priced_at: scU64(1796411700) });
const scPriceNow = (price = PRICE) => scStruct(priceFields(price));
const scRecords = (count) =>
  xdr.ScVal.scvVec(
    Array.from({ length: count }, (_, at) =>
      scStruct({ ...priceFields(PRICE + BigInt(at)), recorded_at: scU64(1796411760 + at), recorded_by: scAddress(WALLET.publicKey()) }),
    ),
  );

/**
 * Counts every timer set while `work` runs. The readings themselves set none.
 * A timer that is set all the same is let go of, so that it cannot keep this
 * file running after its checks have ended.
 */
async function countingTimers(work) {
  const real = { setTimeout: globalThis.setTimeout, setInterval: globalThis.setInterval };
  const set = [];
  const counted = (name) => (...args) => {
    set.push(name);
    const timer = real[name](...args);
    timer.unref?.();
    return timer;
  };
  globalThis.setTimeout = counted('setTimeout');
  globalThis.setInterval = counted('setInterval');
  try {
    await work();
  } finally {
    globalThis.setTimeout = real.setTimeout;
    globalThis.setInterval = real.setInterval;
  }
  return set;
}

/**
 * Runs `check` on the stand-in network, where each read-only call is answered
 * by `answers[name]()`. Whatever `check` does, no timer may be set: the page
 * reads as it loads, after a record and on a press, never by itself.
 */
async function withContract(answers, check) {
  const network = installFakeNetwork();
  const quiet = captureConsole();
  const asked = [];
  network.rpc('simulateTransaction', (params) => {
    const call = invocationOf(readBack(params.transaction));
    asked.push(call);
    return answers[call.name](asked.filter((earlier) => earlier.name === call.name).length);
  });
  const timers = await countingTimers(async () => {
    try {
      await check(asked, network);
    } finally {
      quiet.restore();
      network.restore();
    }
  });
  assert.deepEqual(quiet.seen, [], 'nothing was written to the console');
  assert.deepEqual(network.unexpected, [], 'every request went to an address the stand-in answers');
  assert.deepEqual(timers, [], 'a timer was set');
}

const names = (asked) => asked.map((call) => call.name).sort();

test('one load reads the price now once and the stored records once, from the app’s own contract only', async () => {
  await withContract({ price_now: () => simulationSuccess(scPriceNow()), records: () => simulationSuccess(scRecords(2)) }, async (asked, network) => {
    const answers = await readDesk(CONTRACT_ID, false, ENDPOINTS);
    assert.deepEqual(names(asked), ['price_now', 'records']);
    assert.equal(network.requests.length, 2);
    for (const call of asked) {
      assert.equal(call.contract, CONTRACT_ID, 'a page asks the app’s own contract, never the price service');
      assert.deepEqual(call.args, []);
    }
    assert.equal(answers.now.ok, true);
    assert.equal(answers.now.price, PRICE);
    assert.equal(answers.records.ok, true);
    assert.equal(answers.records.records.length, 2);
  });
});

test('two mounts of the page share one reading, and a reading that has ended is not kept', async () => {
  await withContract({ price_now: (turn) => simulationSuccess(scPriceNow(PRICE + BigInt(turn))), records: () => simulationSuccess(scRecords(0)) }, async (asked) => {
    const first = readDesk(CONTRACT_ID, false, ENDPOINTS);
    const second = readDesk(CONTRACT_ID, false, ENDPOINTS);
    assert.equal(first, second, 'the second mount is handed the reading that is underway');
    assert.equal((await first).now.price, PRICE + BigInt(1));
    assert.deepEqual(names(asked), ['price_now', 'records']);

    // The reading has ended: the next one asks the network again and sees the newer price.
    const later = await readDesk(CONTRACT_ID, false, ENDPOINTS);
    assert.equal(later.now.price, PRICE + BigInt(2));
    assert.equal(asked.length, 4);
  });
});

test('a reading after a record waits for one that was underway, then reads again', async () => {
  await withContract({ price_now: () => simulationSuccess(scPriceNow()), records: (turn) => simulationSuccess(scRecords(turn - 1)) }, async (asked) => {
    const before = readDesk(CONTRACT_ID, false, ENDPOINTS);
    const afterRecord = readDesk(CONTRACT_ID, true, ENDPOINTS);
    const alsoAfter = readDesk(CONTRACT_ID, true, ENDPOINTS);
    assert.equal((await before).records.records.length, 0);
    // Both presses get answers newer than themselves, from one more reading between them.
    assert.equal((await afterRecord).records.records.length, 1);
    assert.equal((await alsoAfter).records.records.length, 1);
    assert.deepEqual(names(asked), ['price_now', 'price_now', 'records', 'records']);

    // With nothing underway, "afresh" is one plain reading.
    assert.equal((await readDesk(CONTRACT_ID, true, ENDPOINTS)).records.records.length, 2);
    assert.equal(asked.length, 6);
  });
});

test('a refusal by the contract and a network that does not answer come back as answers', async () => {
  const refusal = () => simulationError('HostError: Error(Contract, #900)', { events: [diagnosticContractError(900)] });
  await withContract({ price_now: refusal, records: () => simulationSuccess(scRecords(1)) }, async () => {
    const answers = await readDesk(CONTRACT_ID, false, ENDPOINTS);
    assert.deepEqual(answers.now, { ok: false, reason: 'call-refused', code: 900 });
    // The stored records do not ask the price service, so they still read.
    assert.equal(answers.records.ok, true);
  });

  // No stand-in answer at all: the request fails as an unreachable network does.
  const network = installFakeNetwork();
  const quiet = captureConsole();
  try {
    const answers = await readDesk(CONTRACT_ID, false, ENDPOINTS);
    assert.deepEqual(answers, { now: { ok: false, reason: 'unreachable' }, records: { ok: false, reason: 'unreachable' } });
  } finally {
    quiet.restore();
    network.restore();
  }
  assert.deepEqual(quiet.seen, []);

  // A contract address that is not one is refused before the network is asked.
  assert.deepEqual(await readDesk('not-an-address', false, ENDPOINTS), {
    now: { ok: false, reason: 'not-a-contract-address' },
    records: { ok: false, reason: 'not-a-contract-address' },
  });
});

/* ------------------------------------------------------------------------ */
/* When the desk asks: deskWatch                                            */
/* ------------------------------------------------------------------------ */

const HASH = 'ab'.repeat(32);

/** A desk's state as React would keep it: each change `deskWatch` hands over is applied, and every state is kept. */
function deskState() {
  const seen = [DESK_START];
  return {
    seen,
    get now() {
      return seen[seen.length - 1];
    },
    show(change) {
      seen.push(change(seen[seen.length - 1]));
    },
  };
}

/** Waits until `check` holds, giving the stand-in network its turns. */
async function until(check, what) {
  for (let turn = 0; turn < 2000; turn += 1) {
    if (check()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.fail(`it never happened: ${what}`);
}

/** Gives anything still underway many turns to show itself. */
async function settle() {
  for (let turn = 0; turn < 50; turn += 1) await new Promise((resolve) => setImmediate(resolve));
}

const livePrices = { price_now: (turn) => simulationSuccess(scPriceNow(PRICE + BigInt(turn))), records: (turn) => simulationSuccess(scRecords(turn - 1)) };

test('before the contract is published the desk asks the network nothing, whatever is pressed', async () => {
  await withContract(livePrices, async (asked, network) => {
    const desk = deskState();
    const watch = deskWatch(null, desk.show, ENDPOINTS);
    watch.start();
    watch.again();
    watch.recordEnded({ ok: true, hash: HASH });
    await settle();
    assert.equal(network.requests.length, 0);
    assert.deepEqual(asked, []);
    for (const state of desk.seen) assert.deepEqual(state, DESK_START);
  });
});

test('a published desk reads the price now and the stored records once as it loads, and sets no timer', async () => {
  await withContract(livePrices, async (asked, network) => {
    const desk = deskState();
    const watch = deskWatch(CONTRACT_ID, desk.show, ENDPOINTS);
    watch.start();
    // At once: both readings show as underway, and "Read again" rests.
    assert.deepEqual(desk.now, { now: { kind: 'reading' }, records: { kind: 'reading' }, busyReading: true, archived: false });
    await until(() => !desk.now.busyReading, 'the first reading ended');
    // Given many more turns, the desk asks nothing more; and `withContract` holds that no timer was set.
    await settle();
    assert.deepEqual(names(asked), ['price_now', 'records']);
    assert.equal(network.requests.length, 2, 'the network was asked again by itself');
    for (const call of asked) assert.equal(call.contract, CONTRACT_ID);
    assert.equal(desk.now.now.answer.price, PRICE + BigInt(1));
    assert.deepEqual(desk.now.records.answer, { ok: true, records: [] });
    assert.equal(desk.now.busyReading, false);
    assert.equal(desk.now.archived, false);
  });
});

test('"Read again" asks once more, and keeps what shows in place until the newer answers come', async () => {
  await withContract(livePrices, async (asked) => {
    const desk = deskState();
    const watch = deskWatch(CONTRACT_ID, desk.show, ENDPOINTS);
    watch.start();
    await until(() => !desk.now.busyReading, 'the first reading ended');
    const before = desk.now;

    watch.again();
    assert.deepEqual(desk.now, { ...before, busyReading: true }, 'the price and the records stay while the reading is underway');
    await until(() => !desk.now.busyReading, 'the second reading ended');
    await settle();
    assert.equal(asked.length, 4);
    assert.equal(desk.now.now.answer.price, PRICE + BigInt(2));
    assert.equal(desk.now.records.answer.records.length, 1);
    // At no moment did the desk go back to "reading" after its first answers.
    const firstAnswer = desk.seen.findIndex((state) => state.now.kind === 'answer');
    assert.ok(desk.seen.slice(firstAnswer).every((state) => state.now.kind === 'answer' && state.records.kind === 'answer'));
  });
});

test('a record that went through is read back once, and one that did not asks the network nothing', async () => {
  await withContract(livePrices, async (asked) => {
    const desk = deskState();
    const watch = deskWatch(CONTRACT_ID, desk.show, ENDPOINTS);
    watch.start();
    await until(() => !desk.now.busyReading, 'the first reading ended');
    assert.equal(asked.length, 2);

    // Said no, refused by the contract, refused on the network, still on its way: nothing was stored, so nothing is read.
    for (const change of [
      { ok: false, reason: 'declined', hash: null },
      { ok: false, reason: 'call-refused', code: 900, hash: null },
      { ok: false, reason: 'call-refused', code: 901, hash: HASH },
      { ok: false, reason: 'still-pending', hash: HASH },
      { ok: false, reason: 'unreachable', hash: null },
    ]) {
      const before = desk.now;
      watch.recordEnded(change);
      await settle();
      assert.equal(asked.length, 2, JSON.stringify(change));
      assert.deepEqual(desk.now, before, JSON.stringify(change));
    }

    watch.recordEnded({ ok: true, hash: HASH });
    assert.equal(desk.now.busyReading, true);
    await until(() => !desk.now.busyReading, 'the reading after the record ended');
    await settle();
    assert.deepEqual(names(asked), ['price_now', 'price_now', 'records', 'records']);
    assert.equal(desk.now.records.answer.records.length, 1, 'the new record shows');
  });
});

test('a press that found the contract’s stored data archived is remembered, and asks the network nothing', async () => {
  await withContract(livePrices, async (asked) => {
    const desk = deskState();
    const watch = deskWatch(CONTRACT_ID, desk.show, ENDPOINTS);
    watch.start();
    await until(() => !desk.now.busyReading, 'the first reading ended');
    const before = desk.now;
    watch.recordEnded({ ok: false, reason: 'contract-archived', hash: null });
    await settle();
    assert.deepEqual(desk.now, { ...before, archived: true });
    assert.equal(asked.length, 2);
    // Reading again keeps what the press found.
    watch.again();
    await until(() => !desk.now.busyReading, 'the second reading ended');
    assert.equal(desk.now.archived, true);
  });
});

test('an answer older than the newest press never shows', async () => {
  await withContract(livePrices, async (asked) => {
    const desk = deskState();
    const watch = deskWatch(CONTRACT_ID, desk.show, ENDPOINTS);
    watch.start();
    // A press before the first answers came: the first reading is waited for, then one more is made.
    watch.again();
    await until(() => !desk.now.busyReading, 'the newest reading ended');
    await settle();
    assert.equal(asked.length, 4);
    assert.equal(desk.now.now.answer.price, PRICE + BigInt(2));
    const answered = desk.seen.filter((state) => state.now.kind === 'answer');
    assert.ok(answered.length >= 1);
    for (const state of answered) assert.equal(state.now.answer.price, PRICE + BigInt(2), 'the older answer showed for a moment');
  });
});

test('no file of the page sets a repeating timer, and only the wallet’s wait sets a timer at all', () => {
  // Rule 3: the page reads as it loads, after a record and on a press, never by itself.
  const folder = new URL('../app/', import.meta.url);
  const files = readdirSync(folder).filter((name) => /\.(?:ts|tsx|js|jsx)$/u.test(name));
  assert.ok(files.includes('price-desk.tsx') && files.includes('price-readings.ts'));
  for (const name of files) {
    const source = readFileSync(new URL(name, folder), 'utf8');
    assert.doesNotMatch(source, /\bsetInterval\b|\brequestAnimationFrame\b/u, `${name} sets a repeating timer`);
    if (name !== 'wallet-wait.ts') assert.doesNotMatch(source, /\bsetTimeout\b/u, `${name} sets a timer`);
  }
});
