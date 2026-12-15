/**
 * The app's calls to its price log contract (`lib/stellar/price-log.ts`),
 * against the stand-in RPC service of `tests/fixtures/stellar/fake-network.mjs`.
 *
 * Held here: the price now is one read-only read of exactly `price_now` and
 * the records one of `records`, and every answer's shape is checked, each
 * limit exactly on it and one past it;
 * the contract's refusals 900, 901 and 902 come back with their number; a
 * record is `record_price(caller)` with the connected wallet as its one
 * address, prepared for that wallet to sign; a sent record keeps its reference
 * only where it is, or may be, on the network; the library's refusal numbers,
 * its count of records and its most decimals are the contract's own; and the app's files name
 * one price service, the same in the outside list and in the publish value.
 *
 * Nothing reaches the network, and nothing is written to the console.
 */

import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { StrKey, xdr } from '@stellar/stellar-sdk';

import { READ_ONLY_SOURCE } from '../lib/stellar/fundraiser.ts';
import { isContractAddress } from '../lib/stellar/network.ts';
import {
  LATEST_SECONDS,
  MOST_PRICE_DECIMALS,
  MOST_PRICE_RECORDS,
  PRICE_LOG_REFUSALS,
  prepareRecordPrice,
  readPriceNow,
  readPriceRecords,
  recordPrice,
  sendSignedRecord,
} from '../lib/stellar/price-log.ts';
import { loadOutsideContract } from '../lib/stellar/server.ts';
import {
  CONTRACT_ID,
  ENDPOINTS,
  FRIEND,
  WALLET,
  captureConsole,
  diagnosticContractError,
  installFakeNetwork,
  invocationOf,
  ledgerEntriesForAccount,
  readBack,
  scAddress,
  scI128,
  scU64,
  sendAnswer,
  signAs,
  simulationError,
  simulationSuccess,
  sorobanData,
  sourceAccountSignatureEntry,
  testAccount,
  transactionAnswer,
} from './fixtures/stellar/fake-network.mjs';

const APP_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const ADA = WALLET.publicKey();
const BO = FRIEND.publicKey();
/** A stand-in for the price service's address: a contract address made from fixed bytes, as the fixture makes its own. */
const SERVICE = StrKey.encodeContract(Buffer.alloc(32, 8));

/** What the real price service answered on 2026-12-04: about 0.1111 US dollars for 1 XLM, with 14 decimals. */
const LIVE_PRICE = BigInt('11112968528664');
const LIVE_DECIMALS = 14;
const LIVE_PRICED_AT = 1_796_411_700;

async function withNetwork(check) {
  const network = installFakeNetwork();
  const quiet = captureConsole();
  try {
    await check(network);
  } finally {
    quiet.restore();
    network.restore();
  }
  assert.deepEqual(quiet.seen, [], 'nothing was written to the console');
  assert.deepEqual(network.unexpected, [], 'every request went to an address the stand-in answers');
}

const xdrOf = (values) => values.map((value) => value.toXDR('base64'));

/** A contract's struct as the network gives it: a map of its fields by name, in the order of their names. */
function scStruct(fields) {
  return xdr.ScVal.scvMap(
    Object.keys(fields)
      .sort()
      .map((name) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(name), val: fields[name] })),
  );
}

/** The contract's `PriceNow`, as the network gives it; `overrides` replaces or adds a field, `undefined` removes one. */
function scPriceNow(overrides = {}) {
  const fields = { price: scI128(LIVE_PRICE), decimals: xdr.ScVal.scvU32(LIVE_DECIMALS), priced_at: scU64(LIVE_PRICED_AT), ...overrides };
  for (const name of Object.keys(fields)) if (fields[name] === undefined) delete fields[name];
  return scStruct(fields);
}

/** The contract's `PriceRecord`, as the network gives it. */
function scPriceRecord(overrides = {}) {
  const fields = {
    price: scI128(LIVE_PRICE),
    decimals: xdr.ScVal.scvU32(LIVE_DECIMALS),
    priced_at: scU64(LIVE_PRICED_AT),
    recorded_at: scU64(LIVE_PRICED_AT + 40),
    recorded_by: scAddress(ADA),
    ...overrides,
  };
  for (const name of Object.keys(fields)) if (fields[name] === undefined) delete fields[name];
  return scStruct(fields);
}

/** Answers each read-only simulation by the call it carries, and records what was asked. */
function answerReads(network, answers) {
  const asked = [];
  network.rpc('simulateTransaction', (params) => {
    const simulated = readBack(params.transaction);
    const call = invocationOf(simulated);
    asked.push({ source: simulated.source, signatures: simulated.signatures.length, ...call });
    const answer = answers[call.name];
    assert.ok(answer !== undefined, `no answer written for ${call.name}`);
    return typeof answer === 'function' ? answer(call) : simulationSuccess(answer);
  });
  return asked;
}

/** One read: exactly `name`, of the price log, with no input, from nobody's wallet, unsigned. */
function assertOneBareRead(network, asked, name) {
  assert.equal(asked.length, 1);
  assert.equal(network.requests.length, 1);
  assert.equal(asked[0].name, name);
  assert.equal(asked[0].contract, CONTRACT_ID);
  assert.equal(asked[0].source, READ_ONLY_SOURCE, 'a read is never sent from a person’s wallet');
  assert.equal(asked[0].signatures, 0);
  assert.deepEqual(asked[0].args, [], `${name} takes no input`);
}

/* ------------------------------------------------------------------------ */
/* The price now                                                            */
/* ------------------------------------------------------------------------ */

test('the price now is one read-only read of price_now: the price as a whole number, its decimals and its time', async () => {
  await withNetwork(async (network) => {
    const asked = answerReads(network, { price_now: scPriceNow() });
    assert.deepEqual(await readPriceNow(CONTRACT_ID, ENDPOINTS), {
      ok: true,
      price: LIVE_PRICE,
      decimals: LIVE_DECIMALS,
      pricedAt: LIVE_PRICED_AT,
    });
    assertOneBareRead(network, asked, 'price_now');
  });
});

test('the price now is checked for its shape, each limit exactly on it and one past it', async () => {
  const accepted = [
    [{ price: scI128(1) }, 'price', BigInt(1)],
    [{ price: scI128('170141183460469231731687303715884105727') }, 'price', BigInt('170141183460469231731687303715884105727')],
    [{ decimals: xdr.ScVal.scvU32(0) }, 'decimals', 0],
    [{ decimals: xdr.ScVal.scvU32(MOST_PRICE_DECIMALS) }, 'decimals', 38],
    [{ priced_at: scU64(0) }, 'pricedAt', 0],
    [{ priced_at: scU64(LATEST_SECONDS) }, 'pricedAt', 8_640_000_000_000],
  ];
  for (const [override, field, value] of accepted) {
    await withNetwork(async (network) => {
      answerReads(network, { price_now: scPriceNow(override) });
      const now = await readPriceNow(CONTRACT_ID, ENDPOINTS);
      assert.equal(now.ok, true, JSON.stringify(Object.keys(override)));
      assert.equal(now[field], value);
    });
  }
  const refused = [
    // A price of zero or less is one the contract never answers.
    scPriceNow({ price: scI128(0) }),
    scPriceNow({ price: scI128(-1) }),
    // A `u32` comes back as a number, not a `bigint`: not the kind the contract's price has.
    scPriceNow({ price: xdr.ScVal.scvU32(5) }),
    scPriceNow({ price: xdr.ScVal.scvString('0.11') }),
    scPriceNow({ decimals: xdr.ScVal.scvU32(MOST_PRICE_DECIMALS + 1) }),
    scPriceNow({ decimals: scU64(14) }),
    scPriceNow({ priced_at: scU64(LATEST_SECONDS + 1) }),
    scPriceNow({ priced_at: xdr.ScVal.scvU32(7) }),
    // A field missing, and one too many.
    scPriceNow({ price: undefined }),
    scPriceNow({ decimals: undefined }),
    scPriceNow({ priced_at: undefined }),
    scPriceNow({ recorded_by: scAddress(ADA) }),
    // Not a price at all.
    xdr.ScVal.scvVoid(),
    scI128(LIVE_PRICE),
    xdr.ScVal.scvVec([scPriceNow()]),
  ];
  for (const answer of refused) {
    await withNetwork(async (network) => {
      answerReads(network, { price_now: answer });
      assert.deepEqual(await readPriceNow(CONTRACT_ID, ENDPOINTS), { ok: false, reason: 'unexpected-answer' });
    });
  }
});

test('each refusal of the contract comes back from a reading with its number', async () => {
  assert.deepEqual(PRICE_LOG_REFUSALS, { serviceDidNotAnswer: 900, noPrice: 901, priceNotPositive: 902 });
  for (const code of Object.values(PRICE_LOG_REFUSALS)) {
    await withNetwork(async (network) => {
      answerReads(network, { price_now: () => simulationError(`Error(Contract, #${code})`) });
      assert.deepEqual(await readPriceNow(CONTRACT_ID, ENDPOINTS), { ok: false, reason: 'call-refused', code });
    });
  }
});

test('a contract that is gone, one that is another contract, and a network that cannot be reached are each named', async () => {
  const reads = [() => readPriceNow(CONTRACT_ID, ENDPOINTS), () => readPriceRecords(CONTRACT_ID, ENDPOINTS)];
  for (const read of reads) {
    await withNetwork(async (network) => {
      // After a reset of the test network, nothing is at the address.
      network.rpc('simulateTransaction', () => simulationError('Error(Storage, MissingValue)'));
      assert.deepEqual(await read(), { ok: false, reason: 'contract-not-found' });
    });
    await withNetwork(async (network) => {
      network.rpc('simulateTransaction', () => simulationError('Error(WasmVm, MissingValue)'));
      assert.deepEqual(await read(), { ok: false, reason: 'no-such-call' });
    });
    await withNetwork(async (network) => {
      network.rpc('simulateTransaction', () => Promise.reject(new TypeError('fetch failed')));
      assert.deepEqual(await read(), { ok: false, reason: 'unreachable' });
    });
    await withNetwork(async (network) => {
      network.rpc('simulateTransaction', () => new Response('slow down', { status: 429 }));
      assert.deepEqual(await read(), { ok: false, reason: 'busy' });
    });
    await withNetwork(async (network) => {
      assert.deepEqual(await readPriceNow(ADA, ENDPOINTS), { ok: false, reason: 'not-a-contract-address' });
      assert.equal(network.requests.length, 0, 'an address that is not a contract’s is refused before the network is asked');
    });
  }
});

/* ------------------------------------------------------------------------ */
/* The stored records                                                       */
/* ------------------------------------------------------------------------ */

test('the records are one read-only read of records, kept oldest first as the contract answers them', async () => {
  await withNetwork(async (network) => {
    const asked = answerReads(network, {
      records: xdr.ScVal.scvVec([
        scPriceRecord(),
        scPriceRecord({
          price: scI128(LIVE_PRICE - BigInt(9)),
          priced_at: scU64(LIVE_PRICED_AT + 300),
          recorded_at: scU64(LIVE_PRICED_AT + 310),
          recorded_by: scAddress(BO),
        }),
      ]),
    });
    assert.deepEqual(await readPriceRecords(CONTRACT_ID, ENDPOINTS), {
      ok: true,
      records: [
        { price: LIVE_PRICE, decimals: 14, pricedAt: LIVE_PRICED_AT, recordedAt: LIVE_PRICED_AT + 40, recordedBy: ADA },
        {
          price: LIVE_PRICE - BigInt(9),
          decimals: 14,
          pricedAt: LIVE_PRICED_AT + 300,
          recordedAt: LIVE_PRICED_AT + 310,
          recordedBy: BO,
        },
      ],
    });
    assertOneBareRead(network, asked, 'records');
  });
});

test('no records yet is an empty list, 30 records are all read, and 31 are not this contract’s answer', async () => {
  const listOf = (count) => xdr.ScVal.scvVec(Array.from({ length: count }, (_, i) => scPriceRecord({ price: scI128(i + 1) })));
  for (const count of [0, 1, MOST_PRICE_RECORDS - 1, MOST_PRICE_RECORDS]) {
    await withNetwork(async (network) => {
      answerReads(network, { records: listOf(count) });
      const reading = await readPriceRecords(CONTRACT_ID, ENDPOINTS);
      assert.equal(reading.ok, true, `${count} records`);
      assert.deepEqual(reading.records.map((record) => record.price), Array.from({ length: count }, (_, i) => BigInt(i + 1)));
    });
  }
  assert.equal(MOST_PRICE_RECORDS, 30);
  await withNetwork(async (network) => {
    answerReads(network, { records: listOf(MOST_PRICE_RECORDS + 1) });
    assert.deepEqual(await readPriceRecords(CONTRACT_ID, ENDPOINTS), { ok: false, reason: 'unexpected-answer' });
  });
});

test('every record is checked for its shape, and one wrong record refuses the whole list', async () => {
  const accepted = [
    [{ recorded_at: scU64(0) }, 'recordedAt', 0],
    [{ recorded_at: scU64(LATEST_SECONDS) }, 'recordedAt', LATEST_SECONDS],
    // A contract may record too: its address is a shape the price log allows.
    [{ recorded_by: scAddress(SERVICE) }, 'recordedBy', SERVICE],
    [{ decimals: xdr.ScVal.scvU32(0) }, 'decimals', 0],
    [{ decimals: xdr.ScVal.scvU32(MOST_PRICE_DECIMALS) }, 'decimals', MOST_PRICE_DECIMALS],
    [{ price: scI128(1) }, 'price', BigInt(1)],
  ];
  for (const [override, field, value] of accepted) {
    await withNetwork(async (network) => {
      answerReads(network, { records: xdr.ScVal.scvVec([scPriceRecord(override)]) });
      const reading = await readPriceRecords(CONTRACT_ID, ENDPOINTS);
      assert.equal(reading.ok, true, JSON.stringify(Object.keys(override)));
      assert.equal(reading.records[0][field], value);
    });
  }
  const refused = [
    scPriceRecord({ price: scI128(0) }),
    scPriceRecord({ decimals: xdr.ScVal.scvU32(MOST_PRICE_DECIMALS + 1) }),
    scPriceRecord({ priced_at: scU64(LATEST_SECONDS + 1) }),
    scPriceRecord({ recorded_at: scU64(LATEST_SECONDS + 1) }),
    scPriceRecord({ recorded_at: xdr.ScVal.scvU32(7) }),
    scPriceRecord({ recorded_by: xdr.ScVal.scvString('ada') }),
    scPriceRecord({ recorded_by: xdr.ScVal.scvVoid() }),
    scPriceRecord({ recorded_by: undefined }),
    scPriceRecord({ recorded_at: undefined }),
    scPriceRecord({ note: xdr.ScVal.scvString('one field too many') }),
    // The price now is not a record: it says nothing of who recorded it.
    scPriceNow(),
    xdr.ScVal.scvVoid(),
  ];
  for (const wrong of refused) {
    await withNetwork(async (network) => {
      // A good record before and after the wrong one: the list is refused whole, never read in part.
      answerReads(network, { records: xdr.ScVal.scvVec([scPriceRecord(), wrong, scPriceRecord()]) });
      assert.deepEqual(await readPriceRecords(CONTRACT_ID, ENDPOINTS), { ok: false, reason: 'unexpected-answer' });
    });
  }
  for (const notAList of [xdr.ScVal.scvVoid(), scPriceRecord(), xdr.ScVal.scvU32(0)]) {
    await withNetwork(async (network) => {
      answerReads(network, { records: notAList });
      assert.deepEqual(await readPriceRecords(CONTRACT_ID, ENDPOINTS), { ok: false, reason: 'unexpected-answer' });
    });
  }
});

/* ------------------------------------------------------------------------ */
/* Recording the price now                                                  */
/* ------------------------------------------------------------------------ */

/** Answers the wallet's lookup and a successful simulation, recording what was simulated. */
function answerPrepare(network, { wallet = WALLET, simulate } = {}) {
  const simulated = [];
  network.rpc('getLedgerEntries', () => ledgerEntriesForAccount(wallet));
  network.rpc('simulateTransaction', (params) => {
    const transaction = readBack(params.transaction);
    simulated.push(transaction);
    if (simulate !== undefined) return simulate();
    const { name, args } = invocationOf(transaction);
    // The contract answers the stored record; the wallet that sends the call is the only signer.
    return simulationSuccess(scPriceRecord(), { authEntries: [sourceAccountSignatureEntry(CONTRACT_ID, name, args)] });
  });
  return simulated;
}

test('a record is record_price(caller) with the connected wallet as its one address, prepared for that wallet to sign', async () => {
  for (const [keypair, wallet] of [
    [WALLET, ADA],
    [FRIEND, BO],
  ]) {
    await withNetwork(async (network) => {
      const simulated = answerPrepare(network, { wallet: keypair });
      const prepared = await prepareRecordPrice(CONTRACT_ID, wallet, ENDPOINTS);
      assert.equal(prepared.ok, true, JSON.stringify(prepared));
      assert.equal(simulated[0].source, wallet);
      const change = readBack(prepared.xdr);
      assert.equal(change.source, wallet, 'the wallet that records signs and pays the small fee');
      assert.equal(change.signatures.length, 0, 'nothing is signed here');
      const call = invocationOf(change);
      assert.equal(call.contract, CONTRACT_ID);
      assert.equal(call.name, 'record_price');
      assert.deepEqual(xdrOf(call.args), xdrOf([scAddress(wallet)]));
    });
  }
});

test('a wallet address that is not one is refused before the network is asked', async () => {
  await withNetwork(async (network) => {
    for (const wallet of [CONTRACT_ID, ADA.toLowerCase(), '', `${ADA.slice(0, -1)}A`]) {
      assert.deepEqual(await prepareRecordPrice(CONTRACT_ID, wallet, ENDPOINTS), { ok: false, reason: 'invalid-address' });
    }
    assert.deepEqual(await prepareRecordPrice(ADA, ADA, ENDPOINTS), { ok: false, reason: 'not-a-contract-address' });
    assert.equal(network.requests.length, 0);
  });
});

test('the contract’s refusals 900, 901 and 902 stop a record with their number, before anything is signed', async () => {
  for (const code of [900, 901, 902]) {
    await withNetwork(async (network) => {
      answerPrepare(network, { simulate: () => simulationError(`Error(Contract, #${code})`) });
      assert.deepEqual(await prepareRecordPrice(CONTRACT_ID, ADA, ENDPOINTS), { ok: false, reason: 'call-refused', code });
      assert.ok(!network.requests.some((request) => request.json.method === 'sendTransaction'), 'nothing was sent');
    });
    await withNetwork(async (network) => {
      answerPrepare(network, { simulate: () => simulationError(`Error(Contract, #${code})`) });
      const stages = [];
      const change = await recordPrice(CONTRACT_ID, ADA, (stage) => stages.push(stage), ENDPOINTS);
      assert.deepEqual(change, { ok: false, reason: 'call-refused', code, hash: null });
      assert.deepEqual(stages, ['preparing'], 'the wallet was never asked to approve');
    });
  }
});

test('a record on a price log whose stored data needs restoring is contract-archived, before anything is signed', async () => {
  const restore = { restorePreamble: { minResourceFee: '1000', transactionData: sorobanData('1000').toXDR('base64') } };
  await withNetwork(async (network) => {
    answerPrepare(network, { simulate: () => ({ ...simulationSuccess(xdr.ScVal.scvVoid()), ...restore }) });
    assert.deepEqual(await prepareRecordPrice(CONTRACT_ID, ADA, ENDPOINTS), { ok: false, reason: 'contract-archived' });
  });
});

test('a wallet the network has never seen cannot record yet: it has no test XLM for the fee', async () => {
  await withNetwork(async (network) => {
    network.rpc('getLedgerEntries', () => ({ entries: [], latestLedger: 1_234_567 }));
    assert.deepEqual(await prepareRecordPrice(CONTRACT_ID, testAccount(4).publicKey(), ENDPOINTS), { ok: false, reason: 'not-funded' });
  });
});

test('a prepared record waits for the wallet, and without one nothing is sent', async () => {
  // These checks run in Node, where no Varial can be: the wallet step answers that, and nothing goes out.
  await withNetwork(async (network) => {
    answerPrepare(network);
    const stages = [];
    assert.deepEqual(await recordPrice(CONTRACT_ID, ADA, (stage) => stages.push(stage), ENDPOINTS), {
      ok: false,
      reason: 'wallet-missing',
      hash: null,
    });
    assert.deepEqual(stages, ['preparing', 'approving']);
    assert.ok(!network.requests.some((request) => request.json.method === 'sendTransaction'), 'nothing was sent');
  });
  await withNetwork(async (network) => {
    // The steps are optional: a page that shows none still gets the same answer.
    answerPrepare(network);
    assert.deepEqual(await recordPrice(CONTRACT_ID, ADA, undefined, ENDPOINTS), { ok: false, reason: 'wallet-missing', hash: null });
  });
});

/** A record prepared against the stand-in and signed by the wallet, for the test network. */
async function signedRecord() {
  const setup = installFakeNetwork();
  try {
    answerPrepare(setup);
    const prepared = await prepareRecordPrice(CONTRACT_ID, ADA, ENDPOINTS);
    assert.equal(prepared.ok, true);
    return { signedXdr: signAs(WALLET, prepared.xdr), hash: readBack(prepared.xdr).hash().toString('hex') };
  } finally {
    setup.restore();
  }
}

test('a signed record is sent once and confirmed, and keeps its reference only where it is or may be on the network', async () => {
  const { signedXdr, hash } = await signedRecord();
  await withNetwork(async (network) => {
    network.rpc('sendTransaction', (params) => {
      assert.equal(params.transaction, signedXdr);
      return sendAnswer('PENDING', hash);
    });
    const answers = ['NOT_FOUND', 'SUCCESS'];
    network.rpc('getTransaction', () => transactionAnswer(answers.shift(), hash));
    assert.deepEqual(await sendSignedRecord(signedXdr, ENDPOINTS), { ok: true, hash });
    assert.equal(network.requests.filter((request) => request.json.method === 'sendTransaction').length, 1);
  });
  await withNetwork(async (network) => {
    // Refused on the network with the contract's number (the price service lost its price in between): on the explorer too.
    network.rpc('sendTransaction', () => sendAnswer('PENDING', hash));
    network.rpc('getTransaction', () =>
      transactionAnswer('FAILED', hash, { diagnosticEventsXdr: [diagnosticContractError(901).toXDR('base64')] }),
    );
    assert.deepEqual(await sendSignedRecord(signedXdr, ENDPOINTS), { ok: false, reason: 'call-refused', code: 901, hash });
  });
  await withNetwork(async (network) => {
    // Never confirmed within the wait: it may still go through, so it keeps its reference.
    network.rpc('sendTransaction', () => sendAnswer('PENDING', hash));
    network.rpc('getTransaction', () => transactionAnswer('NOT_FOUND', hash));
    assert.deepEqual(await sendSignedRecord(signedXdr, ENDPOINTS), { ok: false, reason: 'still-pending', hash });
  });
  await withNetwork(async (network) => {
    // The network did not take it: nothing to see on the explorer.
    network.rpc('sendTransaction', () => sendAnswer('TRY_AGAIN_LATER', hash));
    assert.deepEqual(await sendSignedRecord(signedXdr, ENDPOINTS), { ok: false, reason: 'busy', hash: null });
  });
  await withNetwork(async (network) => {
    assert.deepEqual(await sendSignedRecord('', ENDPOINTS), { ok: false, reason: 'not-a-transaction', hash: null });
    assert.equal(network.requests.length, 0);
  });
});

/* ------------------------------------------------------------------------ */
/* The library and the app's files against the contract                     */
/* ------------------------------------------------------------------------ */

test('the library’s refusal numbers, its count of records and its most decimals are the contract’s own', async () => {
  const source = await readFile(path.join(APP_ROOT, 'contracts', 'price-log', 'src', 'lib.rs'), 'utf8');
  const numbered = Object.fromEntries([...source.matchAll(/^ {4}(\w+) = (9\d\d),$/gm)].map(([, name, code]) => [name, Number(code)]));
  assert.deepEqual(numbered, { ServiceDidNotAnswer: 900, NoPrice: 901, PriceNotPositive: 902 });
  assert.deepEqual(Object.values(PRICE_LOG_REFUSALS).sort(), Object.values(numbered).sort());
  const most = /^const MOST_RECORDS: u32 = (\d+);$/m.exec(source);
  assert.equal(Number(most?.[1]), MOST_PRICE_RECORDS);
  // The contract refuses a price service that answers more decimals, so the library never reads more either.
  const decimals = /^const MOST_DECIMALS: u32 = (\d+);$/m.exec(source);
  assert.equal(Number(decimals?.[1]), MOST_PRICE_DECIMALS);
});

test('the app names one price service: the outside list holds its address, and the publish value is that address or still empty', async () => {
  const listed = await loadOutsideContract('price-service', APP_ROOT);
  assert.equal(listed.listed, true, JSON.stringify(listed));
  assert.ok(isContractAddress(listed.contractId));
  const values = JSON.parse(await readFile(path.join(APP_ROOT, 'stellar', 'contracts', 'price-log.values.json'), 'utf8'));
  assert.deepEqual(Object.keys(values), ['price_service'], 'one value: the constructor’s one input');
  // Tellop empties the address when a person gets the app; they fill it in again from the list before they publish.
  assert.ok(values.price_service === '' || values.price_service === listed.contractId, 'the value is the listed address, or not given yet');
  assert.deepEqual(await loadOutsideContract('another-service', APP_ROOT), { listed: false, reason: 'not-listed' });
});
