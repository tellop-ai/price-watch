/**
 * Price Watch's first page drawn by React itself, on the server, from the real
 * components and the real locale files, in English and then in Turkish.
 *
 * Held here: before the contract is published the page says what the app is
 * and what it shows about Stellar, how it works in three steps, the example
 * (marked as one) with its chart and its list, and what to do first, with the
 * price service's address for copying, taken from the app's list of outside
 * contracts; once Tellop has written the record of a publish, the same page
 * draws the real readings instead; a published contract's first paint asks
 * the network nothing; the real desk (`PriceDesk`, started in each state)
 * shows a price, each of the contract's refusals and a contract that is gone
 * in words, one fault once, "Read again" only where reading again can help,
 * and "Record the price now" only where a record can go ahead; a press of
 * either button reaches the code that asks the network; the wallet card shows
 * each state of a wallet; every view says that the price is for learning;
 * every control is a kit piece; no Stellar Expert link is drawn on a first
 * paint; no bare message key reaches the page; and nothing is written to the
 * console or asked of the network while any of it draws.
 *
 * Nothing here needs this folder to be published or not: the views that
 * depend on the record of a publish are drawn from a project folder made for
 * the check in the temporary folder, with the record Tellop writes or without
 * it. (On a person's Mac, Tellop writes that record into this folder.)
 *
 * No browser runs here, so React runs no effect: what a part does as it
 * arrives on a page is checked as plain code (`deskWatch`, `pressRecord`,
 * `findWallet`), and the two lines that start that code are held as text.
 *
 * The `.tsx` and `.jsx` files are turned into plain JavaScript here with
 * Next's own compiler, as `tests/chart.test.mjs` does.
 *
 * The page takes the project's language (`getLocale()`). It draws here in a
 * language this file pins, English and then Turkish, never the one in
 * `lib/i18n/language.json`: Tellop writes "tr" there for a person who reads
 * Turkish, and `tests/i18n.test.mjs` rewrites that file for a moment while the
 * other test files run beside it.
 */

import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  CONTRACT_ID,
  FRIEND,
  WALLET,
  captureConsole,
  diagnosticContractError,
  installFakeNetwork,
  invocationOf,
  ENDPOINTS,
  ledgerEntriesForAccount,
  readBack,
  scAddress,
  simulationError,
} from './fixtures/stellar/fake-network.mjs';

const require = createRequire(import.meta.url);
const root = new URL('../', import.meta.url);
const swc = require('next/dist/build/swc/index.js');
await swc.loadBindings();

/** The project's language as `lib/i18n/index.js` reads it, in this file only: `inLanguage` sets it; English otherwise. */
const PINNED_LANGUAGE = `data:text/javascript,${encodeURIComponent(
  `export { readWords } from ${JSON.stringify(new URL('../lib/i18n/language.node.js', import.meta.url).href)};
   export function readLanguage() { return JSON.stringify({ language: globalThis.priceWatchTestLanguage ?? 'en' }); }`,
)}`;

/** Runs `work` with the project's language pinned to `locale`. */
async function inLanguage(locale, work) {
  globalThis.priceWatchTestLanguage = locale;
  try {
    return await work();
  } finally {
    delete globalThis.priceWatchTestLanguage;
  }
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '#project-language') return { url: PINNED_LANGUAGE, shortCircuit: true };
    // `@/` is the app's own folder; the kit's pieces are `.jsx`, its plain modules `.js`.
    if (specifier.startsWith('@/')) {
      for (const ending of ['.jsx', '.js', '/index.js']) {
        const candidate = new URL(`${specifier.slice(2)}${ending}`, root);
        if (existsSync(fileURLToPath(candidate))) return nextResolve(candidate.href, context);
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    const typed = url.endsWith('.tsx');
    if (!typed && !url.endsWith('.jsx')) return nextLoad(url, context);
    const { code } = swc.transformSync(readFileSync(fileURLToPath(url), 'utf8'), {
      filename: fileURLToPath(url),
      jsc: {
        parser: typed ? { syntax: 'typescript', tsx: true } : { syntax: 'ecmascript', jsx: true },
        transform: { react: { runtime: 'automatic' } },
        target: 'es2022',
      },
      module: { type: 'es6' },
    });
    return { format: 'module', source: code, shortCircuit: true };
  },
});

const { createElement } = await import('react');
const { renderToString } = await import('react-dom/server');
const { default: Page } = await import('../app/page.tsx');
const { PriceDesk, PriceDeskView } = await import('../app/price-desk.tsx');
const { PricePanel } = await import('../app/price-panel.tsx');
const { PriceRecords, recordedByLink } = await import('../app/price-records.tsx');
const { RecordAction, RecordOutcomeLine, pressRecord } = await import('../app/record-action.tsx');
const { SetupGuide } = await import('../app/setup-guide.tsx');
const { WalletCard, WalletCardView, findWallet } = await import('../app/wallet-card.tsx');
const { priceText, refusalWords, whenWords } = await import('../app/price-text.ts');
const { DESK_START, exampleShown, priceShown, recordOutcome, recordsShown } = await import('../app/price-view.ts');
const { problemWords } = await import('../app/stellar-problems.ts');
const { watchChanges } = await import('../app/wallet-wait.ts');
const { MESSAGES, getLocale, t } = await import('../lib/i18n/index.js');
const { EXAMPLE_PRICE_NOW, EXAMPLE_RECORDS } = await import('../lib/price-watch/example-records.ts');
const { TEST_MONEY_CONTRACT } = await import('../lib/stellar/deployment.ts');
const { TESTNET, isContractAddress } = await import('../lib/stellar/network.ts');
const { MOST_PRICE_RECORDS, recordPrice } = await import('../lib/stellar/price-log.ts');
const { loadContractRecord, loadOutsideContract } = await import('../lib/stellar/server.ts');

const LANGUAGES = ['en', 'tr'];
const APP_ROOT = fileURLToPath(root);
const ADDRESS = WALLET.publicKey();
const HASH = 'cd'.repeat(32);
/** A price service's address for a view that only shows it: no check here asks it anything. */
const SERVICE = 'C'.padEnd(56, 'A');

/** The record Tellop writes into `stellar/contracts/` when a person publishes the app's contract. */
const PUBLISH_RECORD = Object.freeze({ contractId: CONTRACT_ID, publishedAt: '2026-12-04T09:00:00.000Z', wasmSha256: 'ab'.repeat(32), checked: false });

/**
 * Runs `work` from a project folder made for it in the temporary folder: the
 * app's own list of outside contracts and, when `record` is given, the record
 * of a publish. The page reads both from the folder it runs in.
 */
async function inProjectFolder(record, work) {
  const home = process.cwd();
  const folder = mkdtempSync(path.join(tmpdir(), 'price-watch-page-'));
  try {
    mkdirSync(path.join(folder, 'stellar', 'contracts'), { recursive: true });
    mkdirSync(path.join(folder, 'contracts', 'price-log'), { recursive: true });
    writeFileSync(path.join(folder, 'contracts', 'price-log', 'Cargo.toml'), '');
    copyFileSync(path.join(APP_ROOT, 'stellar', 'outside-contracts.json'), path.join(folder, 'stellar', 'outside-contracts.json'));
    if (record !== null) writeFileSync(path.join(folder, 'stellar', 'contracts', 'price-log.json'), `${JSON.stringify(record, null, 2)}\n`);
    process.chdir(folder);
    return await work();
  } finally {
    process.chdir(home);
    rmSync(folder, { recursive: true, force: true });
  }
}

/** Draws `element` with the network and the console watched: neither may be touched. */
function draw(element) {
  const network = installFakeNetwork();
  const quiet = captureConsole();
  try {
    return renderToString(element);
  } finally {
    quiet.restore();
    network.restore();
    assert.deepEqual(quiet.seen, [], 'something was written to the console');
    assert.deepEqual(network.requests, [], 'the network was asked something');
  }
}

/** HTML text with its tags and entities taken out, for looking for words. */
function text(html) {
  return html
    .replace(/<style[^>]*>.*?<\/style>/gs, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#x27;/g, '\'')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}

/** How many times `words` shows in `html`'s text. */
function count(html, words) {
  return text(html).split(words).length - 1;
}

/** Message keys that reached the page as they are, because no word was found for them. */
function bareKeys(html) {
  return Object.keys(MESSAGES.en).filter((key) => text(html).includes(key));
}

/** Every `<button>` and `<input>` that is not the kit's (a kit piece carries `data-slot`). */
function plainControls(html) {
  return [...html.matchAll(/<(?:button|input|select|textarea)\b[^>]*>/g)].map((match) => match[0]).filter((tag) => !/data-slot=/.test(tag));
}

/** The kit's buttons on the page: their words, and whether each rests. */
function buttons(html) {
  return [...html.matchAll(/<button\b([^>]*)>(.*?)<\/button>/gs)].map((match) => ({
    words: text(match[2]).trim(),
    resting: /\sdisabled(?:=""|\s|$)/.test(match[1]),
  }));
}

/** How many of the kit's badges on the page say `words`. */
function badges(html, words) {
  return [...html.matchAll(/<span\b[^>]*data-slot="badge"[^>]*>(.*?)<\/span>/gsu)].filter((match) => text(match[1]).trim() === words).length;
}

/** How many charts the page holds: the kit's chart piece, coloured by the desk's own mark. */
function charts(html) {
  const drawn = html.match(/<div\b[^>]*data-slot="chart"[^>]*>/gu) ?? [];
  if (drawn.length > 0) assert.match(html, /--color-price: var\(--sidebar-primary\);/u);
  return drawn.length;
}

/** The day and time written under the chart for its first and its last mark. */
function chartEnds(html) {
  const ends = html.match(/<div class="desk-ends">(.*?)<\/div>/su)?.[1] ?? '';
  return [...ends.matchAll(/<span>(.*?)<\/span>/gsu)].map((match) => text(match[1]).trim());
}

/**
 * What every drawn view is held to, whatever it shows. No first paint holds a
 * Stellar Expert link: only a list of real records has them (`explorer`), and
 * such a list is drawn after a reading, never on a first paint.
 */
function assertSound(html, { explorer = false } = {}) {
  assert.deepEqual(bareKeys(html), [], 'a message key reached the page');
  assert.deepEqual(plainControls(html), [], 'a control that is not a kit piece');
  if (!explorer) assert.doesNotMatch(html, /stellar\.expert/u, 'a Stellar Expert link on a first paint');
  assert.doesNotMatch(text(html), /[$€₺]|\bUSD\b/u, 'a currency sign or code');
}

const answer = (value) => ({ kind: 'answer', answer: value });
/** A reading that is underway. */
const READING_NOW = Object.freeze({ kind: 'reading' });
const livePrice = { ok: true, price: BigInt('11112968528664'), decimals: 14, pricedAt: 1796411700 };
const refused = (code) => ({ ok: false, reason: 'call-refused', code });
const gone = Object.freeze({ ok: false, reason: 'contract-not-found' });
const stored = (count) => ({
  ok: true,
  records: Array.from({ length: count }, (_, at) => ({
    price: BigInt('11000000000000') + BigInt(at) * BigInt('10000000000'),
    decimals: 14,
    pricedAt: 1796411700 + at * 300,
    recordedAt: 1796411760 + at * 300,
    recordedBy: ADDRESS,
  })),
});

/** A desk's state with both readings answered, and `over` on top. */
const deskState = (now, records, over = {}) => ({ ...DESK_START, now: answer(now), records: answer(records), ...over });

/** A wallet that is connected on the test network and holds test XLM, as the wallet card starts from it. */
const FUNDED = Object.freeze({ wallet: { kind: 'connected', address: ADDRESS }, balance: { kind: 'funded', testMoney: '9999.5000000' } });

/** The real desk, started in `desk` (and the wallet card in `wallet`) as a check may start it. */
function realDesk(locale, { contractId = CONTRACT_ID, serviceAddress = SERVICE, desk, wallet } = {}) {
  const example = exampleShown(EXAMPLE_PRICE_NOW, EXAMPLE_RECORDS, locale);
  return createElement(PriceDesk, { contractId, serviceAddress, locale, example, initial: { desk, wallet } });
}

/** Every element of a tree that was made but not drawn, the tree's own top first. */
function elementsOf(element, found = []) {
  if (Array.isArray(element)) {
    for (const child of element) elementsOf(child, found);
  } else if (typeof element === 'object' && element !== null) {
    found.push(element);
    elementsOf(element.props?.children, found);
  }
  return found;
}

/** The wallet card with nothing underway, and `over` on top. */
function walletCard(locale, over) {
  return createElement(WalletCardView, {
    locale,
    intro: t('watch.walletIntro', locale),
    needsTestMoney: t('watch.needsTestMoney', locale),
    wallet: { kind: 'checking' },
    balance: { kind: 'reading' },
    busy: false,
    connectWait: null,
    fundingWait: null,
    fundingProblem: null,
    fundingOutcome: null,
    onConnect() {},
    onGetTestMoney() {},
    onReadBalance() {},
    action: null,
    ...over,
  });
}

/** "Record the price now" as the wallet card hands it a connected wallet. */
function recordAction(locale, gate, contractId = CONTRACT_ID) {
  return createElement(RecordAction, {
    locale,
    contractId,
    gate,
    wallet: { address: ADDRESS, busy: false, onBusy() {}, onChanged() {} },
    onEnded() {},
  });
}

test('the pinned language is the one the page reads, whatever language.json holds', async () => {
  assert.equal(getLocale(), 'en');
  assert.equal(await inLanguage('tr', () => getLocale()), 'tr');
  assert.equal(getLocale(), 'en');
});

test('the first page follows the record Tellop writes on a publish: the example before it, the real readings after it', async () => {
  for (const locale of LANGUAGES) {
    await inLanguage(locale, async () => {
      const before = await inProjectFolder(null, async () => {
        assert.deepEqual(await loadContractRecord('price-log'), { published: false, reason: 'missing' });
        return draw(await Page());
      });
      const after = await inProjectFolder(PUBLISH_RECORD, async () => {
        assert.deepEqual(await loadContractRecord('price-log'), { published: true, ...PUBLISH_RECORD });
        return draw(await Page());
      });
      for (const html of [before, after]) {
        assertSound(html);
        // The opening is the same on both: what the app is, how it works, and that the price is for learning.
        assert.match(html, /^<main\b[^>]*data-tellop-app-marker="ok"/u);
        assert.match(html, new RegExp(`<h1[^>]*>${t('app.title', locale)}</h1>`, 'u'));
        assert.ok(text(html).includes(t('watch.howTitle', locale)) && text(html).includes(t('watch.learningOnly', locale)));
      }
      // Before: the example, marked twice, and what to do first.
      assert.equal(badges(before, t('watch.exampleBadge', locale)), 2);
      assert.equal(count(before, t('watch.setupTitle', locale)), 1);
      assert.ok(!text(before).includes(t('watch.readAgain', locale)));
      // After: no example and no guide; both readings underway, and "Read again" for later.
      assert.equal(badges(after, t('watch.exampleBadge', locale)), 0);
      for (const key of ['watch.exampleNote', 'watch.setupTitle', 'watch.clearedTitle']) assert.ok(!text(after).includes(t(key, locale)), `${locale} ${key}`);
      assert.equal(count(after, t('watch.nowReading', locale)), 1);
      assert.equal(count(after, t('watch.recordsReading', locale)), 1);
      assert.deepEqual(buttons(after), [{ words: t('watch.readAgain', locale), resting: false }]);
      assert.ok(!after.includes(CONTRACT_ID), 'the contract’s address is never shown');
    });
  }
});

test('in this folder, published or not, the first page draws the view its own record gives', async () => {
  // The store's copy has no record; on a person's Mac, Tellop writes one into this folder on a publish.
  const record = await loadContractRecord('price-log');
  for (const locale of LANGUAGES) {
    await inLanguage(locale, async () => {
      const html = draw(await Page());
      assertSound(html);
      assert.equal(badges(html, t('watch.exampleBadge', locale)), record.published ? 0 : 2);
      assert.equal(count(html, t('watch.nowReading', locale)), record.published ? 1 : 0);
    });
  }
});

test('before publishing, the first page says what the app is, how it works, and shows the example', async () => {
  for (const locale of LANGUAGES) {
    await inLanguage(locale, async () => {
      const html = await inProjectFolder(null, async () => draw(await Page()));
      const words = text(html);
      assertSound(html);

      // The outermost element carries Tellop's mark.
      assert.match(html, /^<main\b[^>]*data-tellop-app-marker="ok"/u);
      assert.equal(badges(html, t('stellar.testNetwork', locale)), 1);
      assert.match(html, new RegExp(`<h1[^>]*>${t('app.title', locale)}</h1>`, 'u'));

      // What it is, and below the working part what it shows about Stellar and how it works, in three steps.
      for (const key of ['app.tagline', 'watch.introStellar', 'watch.howTitle', 'watch.stepOneTitle', 'watch.stepOneWords', 'watch.stepTwoTitle', 'watch.stepTwoWords', 'watch.stepThreeTitle']) {
        assert.ok(words.includes(MESSAGES[locale][key]), `${locale} ${key}`);
      }
      assert.ok(words.includes(t('watch.stepThreeWords', locale, { most: String(MOST_PRICE_RECORDS) })));
      assert.equal((html.match(/<ol class="watch-steps">.*?<\/ol>/su)?.[0].match(/<li/gu) ?? []).length, 3);
      // The order a person meets: the test network and that the price is for learning, the name and what the app is,
      // the working part (the price, then its records), then how it works with what it shows about Stellar, then the foot.
      const order = [
        t('stellar.testNetwork', locale),
        t('watch.learningOnly', locale),
        '<h1',
        MESSAGES[locale]['app.tagline'],
        MESSAGES[locale]['watch.nowTitle'],
        MESSAGES[locale]['watch.recordsTitle'],
        MESSAGES[locale]['watch.howTitle'],
        MESSAGES[locale]['watch.introStellar'],
        MESSAGES[locale]['watch.stepOneTitle'],
        t('stellar.testMoneyApp', locale),
      ].map((part) => html.indexOf(part));
      assert.ok(order.every((at) => at >= 0), `${locale}: a part of the page is missing: ${order}`);
      assert.deepEqual([...order].sort((a, b) => a - b), order, 'the working part comes before how it works');

      // A price for learning, said in the opening and again beside the price.
      assert.equal(count(html, t('watch.learningOnly', locale)), 2);
      assert.equal(count(html, t('stellar.testMoneyApp', locale)), 1);

      // The example, marked as one on the desk and on the list, and explained once.
      assert.equal(badges(html, t('watch.exampleBadge', locale)), 2);
      assert.equal(count(html, t('watch.exampleNote', locale)), 1);
      const example = exampleShown(EXAMPLE_PRICE_NOW, EXAMPLE_RECORDS, locale);
      assert.ok(words.includes(`${example.price.text} ${t('watch.priceUnit', locale)}`));
      // The figure reads as one phrase in each language: the number, then its unit in words.
      assert.ok(words.includes(locale === 'tr' ? '0,112318 ABD doları (1 XLM için)' : '0.112318 US dollars for 1 XLM'), words);
      assert.ok(words.includes(t('watch.pricedAt', locale, { when: example.price.when })));

      // The chart: the kit's piece, said in words for someone who cannot see it, with both axes named.
      // (The piece draws its marks in the browser only; on the server it draws its frame.)
      assert.equal(charts(html), 1);
      assert.match(html, new RegExp(`role="img"[^>]*aria-label="${t('watch.chartWords', locale)}"|aria-label="${t('watch.chartWords', locale)}"[^>]*role="img"`, 'u'));
      assert.equal(html.split(`>${t('watch.priceUnit', locale)}</figcaption>`).length - 1, 1, 'the price axis names its unit');
      assert.equal(count(html, t('watch.chartTimeAxis', locale)), 1);
      const [oldest] = example.records.points;
      const newest = example.records.points[example.records.points.length - 1];
      assert.deepEqual(chartEnds(html), [oldest.when, newest.when]);
      assert.match(oldest.when, /2026/u, 'a day under the chart shows its year');

      // The list: one line for each example record, the newest first, by example wallets in words.
      const lines = [...html.matchAll(/<tr\b[^>]*data-slot="table-row"[^>]*>(.*?)<\/tr>/gsu)].map((match) => text(match[1]).trim());
      assert.equal(lines.length, EXAMPLE_RECORDS.length + 1);
      assert.ok(lines[0].includes(t('watch.colPrice', locale)) && lines[0].includes(t('watch.colRecordedBy', locale)));
      assert.ok(lines[1].startsWith(example.records.rows[0].price) && lines[1].endsWith(example.records.rows[0].by), lines[1]);
      assert.ok(lines[lines.length - 1].startsWith(example.records.rows[EXAMPLE_RECORDS.length - 1].price));
      assert.ok(words.includes(t('watch.recordsNote', locale, { most: String(MOST_PRICE_RECORDS) })));
      assert.doesNotMatch(words, /G[A-Z2-7]{55}/u, 'the example names no wallet address');

      // What to do first, with the price service's address for copying, read from the app's own list.
      const service = await loadOutsideContract('price-service', APP_ROOT);
      assert.equal(service.listed, true);
      assert.ok(isContractAddress(service.contractId));
      assert.notEqual(service.contractId, TEST_MONEY_CONTRACT);
      for (const key of ['watch.setupTitle', 'watch.setupIntro', 'watch.setupStepCopy', 'watch.setupStepPaste', 'watch.setupStepPublish', 'watch.serviceNote', 'watch.copyAddress']) {
        assert.ok(words.includes(MESSAGES[locale][key]), `${locale} ${key}`);
      }
      // The field is the kit's text area: the whole address shows on two or three lines, and nothing can be typed into it.
      const field = html.match(/<textarea\b([^>]*)>(.*?)<\/textarea>/su) ?? [];
      assert.equal(field[2], service.contractId);
      assert.match(field[1] ?? '', /readOnly=""/u);
      assert.match(field[1] ?? '', /data-slot="textarea"/u);
      assert.doesNotMatch(html, /<input\b/u);
      const label = html.match(new RegExp(`<label[^>]*for="([^"]+)"[^>]*>${t('watch.serviceAddressLabel', locale)}</label>`, 'u'));
      assert.ok(label !== null && (field[1] ?? '').includes(`id="${label[1]}"`), 'the label names the field');
      assert.equal(html.split(service.contractId).length - 1, 1, 'the address shows once, in its field');

      // The wallet card's first paint: it is still looking, and offers no record yet.
      assert.ok(words.includes(t('wallet.title', locale)) && words.includes(t('watch.walletIntro', locale)));
      assert.ok(words.includes(t('wallet.checking', locale)));
      assert.deepEqual(buttons(html).map((button) => button.words), [t('watch.copyAddress', locale)]);
      assert.ok(!words.includes(t('watch.readAgain', locale)), 'nothing to read again before publishing');
    });
  }
});

test('the first page’s headings are real headings, in order: the name, then each part, then each step', async () => {
  for (const locale of LANGUAGES) {
    await inLanguage(locale, async () => {
      const html = await inProjectFolder(null, async () => draw(await Page()));
      const headings = [...html.matchAll(/<h([1-6])\b[^>]*>(.*?)<\/h\1>/gsu)].map((match) => `${match[1]} ${text(match[2]).trim()}`);
      assert.deepEqual(headings, [
        `1 ${t('app.title', locale)}`,
        `2 ${t('watch.nowTitle', locale)}`,
        `3 ${t('watch.chartTitle', locale)}`,
        `2 ${t('watch.setupTitle', locale)}`,
        `2 ${t('wallet.title', locale)}`,
        `2 ${t('watch.recordsTitle', locale)}`,
        `2 ${t('watch.howTitle', locale)}`,
        `3 ${t('watch.stepOneTitle', locale)}`,
        `3 ${t('watch.stepTwoTitle', locale)}`,
        `3 ${t('watch.stepThreeTitle', locale)}`,
      ]);
      // The address to copy sits inside the step that says to copy it, the first of the three.
      const steps = html.match(/<ol class="watch-guide-steps">(.*?)<\/ol>/su)?.[1] ?? '';
      const [first, ...rest] = steps.split('</li>').filter((step) => step.includes('<li'));
      assert.equal(rest.length, 2);
      assert.ok(text(first).includes(t('watch.setupStepCopy', locale)) && /<textarea\b/u.test(first) && text(first).includes(t('watch.copyAddress', locale)));
      assert.ok(rest.every((step) => !/<input\b|<textarea\b|<button\b/u.test(step)));
    });
  }
});

test('a list of outside contracts that cannot be read is said in words, with no address and no steps', () => {
  for (const locale of LANGUAGES) {
    const example = exampleShown(EXAMPLE_PRICE_NOW, EXAMPLE_RECORDS, locale);
    const html = draw(createElement(PriceDesk, { contractId: null, serviceAddress: null, locale, example }));
    assertSound(html);
    assert.equal(count(html, t('watch.serviceListUnreadable', locale)), 1);
    assert.ok(text(html).includes(t('watch.setupTitle', locale)));
    assert.doesNotMatch(html, /<input\b|<textarea\b/u);
    assert.ok(!text(html).includes(t('watch.setupStepCopy', locale)));
    assert.deepEqual(buttons(html), []);
    assert.doesNotMatch(html, /C[A-Z2-7]{55}/u);
  }
});

test('a published contract’s first paint shows the readings underway and asks the network nothing', () => {
  for (const locale of LANGUAGES) {
    const html = draw(realDesk(locale));
    const words = text(html);
    assertSound(html);
    assert.equal(count(html, t('watch.nowReading', locale)), 1);
    assert.equal(count(html, t('watch.recordsReading', locale)), 1);
    assert.equal(count(html, t('watch.learningOnly', locale)), 1);
    // No example, no guide, no list yet, and neither address on the page.
    for (const key of ['watch.exampleNote', 'watch.setupTitle', 'watch.recordsNote']) {
      assert.ok(!words.includes(t(key, locale, { most: String(MOST_PRICE_RECORDS) })), `${locale} ${key}`);
    }
    assert.equal(badges(html, t('watch.exampleBadge', locale)), 0);
    assert.doesNotMatch(html, /data-slot="table"/u);
    assert.ok(!html.includes(CONTRACT_ID) && !html.includes(SERVICE));
    assert.equal(charts(html), 0);
    // "Read again" is there for later, and rests at no time by itself.
    assert.deepEqual(buttons(html), [{ words: t('watch.readAgain', locale), resting: false }]);
  }
});

/* ------------------------------------------------------------------------ */
/* The real desk, started in each state a page can reach                    */
/* ------------------------------------------------------------------------ */

test('the real desk with real readings: the price, the chart and the list, with nothing marked as an example', () => {
  for (const locale of LANGUAGES) {
    const html = draw(realDesk(locale, { desk: deskState(livePrice, stored(3)) }));
    const words = text(html);
    assertSound(html, { explorer: true });
    assert.ok(words.includes(`${priceText(livePrice.price, 14, locale)} ${t('watch.priceUnit', locale)}`));
    assert.equal(charts(html), 1);
    assert.equal((html.match(/<tr\b/gu) ?? []).length, 4, 'a heading line and three records');
    assert.equal(badges(html, t('watch.exampleBadge', locale)), 0, 'real records are never marked as an example');
    assert.ok(!words.includes(t('watch.exampleNote', locale)) && !words.includes(t('watch.setupTitle', locale)));
    assert.deepEqual(buttons(html), [{ words: t('watch.readAgain', locale), resting: false }]);

    // While the next reading is underway the button rests, and the numbers stay.
    const reading = draw(realDesk(locale, { desk: deskState(livePrice, stored(3), { busyReading: true }) }));
    assert.deepEqual(buttons(reading), [{ words: t('watch.readAgain', locale), resting: true }]);
    assert.ok(text(reading).includes(priceText(livePrice.price, 14, locale)));
  }
});

test('the real desk says one fault that stops both readings once, and offers to read again', () => {
  for (const locale of LANGUAGES) {
    const unreachable = { ok: false, reason: 'unreachable' };
    const html = draw(realDesk(locale, { desk: deskState(unreachable, unreachable) }));
    assertSound(html);
    assert.equal(count(html, problemWords('unreachable', locale)), 1, 'the fault is said twice');
    assert.ok(!text(html).includes(t('watch.chartTitle', locale)));
    assert.deepEqual(buttons(html), [{ words: t('watch.readAgain', locale), resting: false }]);
    assert.ok(!text(html).includes(t('watch.clearedTitle', locale)));

    // Two different faults are both said.
    const both = draw(realDesk(locale, { desk: deskState(unreachable, { ok: false, reason: 'busy' }) }));
    assert.equal(count(both, problemWords('unreachable', locale)), 1);
    assert.equal(count(both, problemWords('busy', locale)), 1);
  }
});

test('the real desk for a contract that is gone: said once, no "Read again", and the two steps that bring it back', () => {
  for (const locale of LANGUAGES) {
    const html = draw(realDesk(locale, { desk: deskState(gone, gone), wallet: FUNDED }));
    const words = text(html);
    assertSound(html);
    assert.equal(count(html, problemWords('contract-not-found', locale)), 1);
    assert.ok(!words.includes(t('watch.chartTitle', locale)));
    assert.ok(!words.includes(t('watch.readAgain', locale)), 'reading again cannot help');
    // The guide comes back, as the two steps Tellop's Stellar page needs after a clearing.
    for (const key of ['watch.clearedTitle', 'watch.clearedIntro', 'watch.clearedStepAccount', 'watch.clearedStepPublish', 'watch.clearedServiceNote']) {
      assert.equal(count(html, MESSAGES[locale][key]), 1, `${locale} ${key}`);
    }
    assert.equal((html.match(/<ol class="watch-guide-steps">.*?<\/ol>/su)?.[0].match(/<li/gu) ?? []).length, 2);
    // The value is already filled in, so nothing is offered for copying and no step says to paste.
    for (const key of ['watch.setupTitle', 'watch.setupStepCopy', 'watch.setupStepPaste', 'watch.serviceNote', 'watch.copyAddress']) {
      assert.ok(!words.includes(MESSAGES[locale][key]), `${locale} ${key}`);
    }
    assert.doesNotMatch(html, /<input\b|<textarea\b/u);
    assert.ok(!html.includes(SERVICE));
    // A connected wallet is told that a record would not go through, and gets no button.
    assert.equal(count(html, t('watch.recordWaitsPrice', locale)), 1);
    assert.deepEqual(buttons(html), []);
  }
});

test('the real desk offers "Record the price now" only where a record can go ahead', () => {
  for (const locale of LANGUAGES) {
    const record = { words: t('watch.recordAction', locale), resting: false };
    const again = { words: t('watch.readAgain', locale), resting: false };

    const open = draw(realDesk(locale, { desk: deskState(livePrice, stored(1)), wallet: FUNDED }));
    assertSound(open, { explorer: true });
    assert.deepEqual(buttons(open), [again, record]);

    // The price is still being read.
    const reading = draw(realDesk(locale, { wallet: FUNDED }));
    assert.deepEqual(buttons(reading), [again]);
    assert.equal(count(reading, t('watch.nowReading', locale)), 2, 'said on the desk and in the wallet card');

    // The price service does not answer: the record would be refused the same way.
    for (const code of [900, 901, 902]) {
      const shut = draw(realDesk(locale, { desk: deskState(refused(code), stored(1)), wallet: FUNDED }));
      assert.deepEqual(buttons(shut), [again], `${locale} ${code}`);
      assert.equal(count(shut, t('watch.recordWaitsPrice', locale)), 1);
      assert.equal(count(shut, refusalWords(code, locale)), 1);
    }

    // Not published: the example, and words in place of the button.
    const before = draw(realDesk(locale, { contractId: null, wallet: FUNDED }));
    assert.equal(count(before, t('watch.recordWaitsPublish', locale)), 1);
    assert.deepEqual(buttons(before), [{ words: t('watch.copyAddress', locale), resting: false }]);

    // A wallet that is not connected, or holds no test XLM, never gets it.
    const noMoney = draw(realDesk(locale, { desk: deskState(livePrice, stored(1)), wallet: { ...FUNDED, balance: { kind: 'not-funded' } } }));
    assert.ok(!text(noMoney).includes(t('watch.recordAction', locale)));
  }
});

test('the real desk after a press found the contract’s stored data archived: no button, and what to do', () => {
  for (const locale of LANGUAGES) {
    const html = draw(realDesk(locale, { desk: deskState(livePrice, stored(2), { archived: true }), wallet: FUNDED }));
    assertSound(html, { explorer: true });
    // A button whose every press refuses is not drawn; one line says how to record again.
    assert.ok(!text(html).includes(t('watch.recordAction', locale)));
    assert.equal(count(html, t('watch.recordArchived', locale)), 1);
    assert.deepEqual(buttons(html), [{ words: t('watch.readAgain', locale), resting: false }]);
    // The readings still answer, so the price and the records stay.
    assert.ok(text(html).includes(priceText(livePrice.price, 14, locale)));
    assert.equal(charts(html), 1);
  }
});

test('with no record yet, the desk asks for the first one only where a record can go ahead', () => {
  for (const locale of LANGUAGES) {
    const open = draw(realDesk(locale, { desk: deskState(livePrice, stored(0)), wallet: FUNDED }));
    assertSound(open);
    assert.equal(count(open, `${t('watch.noRecords', locale)} ${t('watch.noRecordsInvite', locale)}`), 1);
    assert.doesNotMatch(open, /data-slot="table"/u);

    // The price service does not answer: the desk must not ask for a record that the wallet card says cannot be made.
    const shut = draw(realDesk(locale, { desk: deskState(refused(900), stored(0)), wallet: FUNDED }));
    assert.equal(count(shut, t('watch.noRecords', locale)), 1);
    assert.ok(!text(shut).includes(t('watch.noRecordsInvite', locale)));
    assert.equal(count(shut, t('watch.recordWaitsPrice', locale)), 1);
  }
});

/* ------------------------------------------------------------------------ */
/* What a press does                                                        */
/* ------------------------------------------------------------------------ */

test('a press of "Read again" and the end of a record both reach the code that asks the network', () => {
  for (const locale of LANGUAGES) {
    const example = exampleShown(EXAMPLE_PRICE_NOW, EXAMPLE_RECORDS, locale);
    const heard = [];
    const watch = {
      start: () => heard.push('start'),
      again: () => heard.push('again'),
      recordEnded: (change) => heard.push(change),
    };
    // The desk's drawing part keeps nothing itself, so it can be asked what it would draw without a page.
    const made = PriceDeskView({ contractId: CONTRACT_ID, serviceAddress: SERVICE, locale, example, state: deskState(livePrice, stored(2)), watch });
    const all = elementsOf(made);

    const panel = all.find((element) => element.type === PricePanel);
    assert.equal(panel.props.example, false);
    panel.props.again.props.onClick();
    assert.deepEqual(heard, ['again']);

    // The wallet card is handed the record's part, for the wallet it finds.
    const card = all.find((element) => element.type === WalletCard);
    const wallet = { address: ADDRESS, busy: false, onBusy() {}, onChanged() {} };
    const action = card.props.action(wallet);
    assert.equal(action.type, RecordAction);
    assert.equal(action.props.contractId, CONTRACT_ID);
    assert.equal(action.props.gate, 'open');
    assert.equal(action.props.wallet, wallet);
    const change = { ok: true, hash: HASH };
    action.props.onEnded(change);
    assert.deepEqual(heard, ['again', change]);

    // The list is handed the real records, not marked as an example.
    const list = all.find((element) => element.type === PriceRecords);
    assert.equal(list.props.example, false);
    assert.equal(list.props.rows.length, 2);
    assert.equal(all.find((element) => element.type === SetupGuide), undefined);

    // While a reading is underway "Read again" rests; for a contract that is gone it is not made at all.
    const busy = elementsOf(PriceDeskView({ contractId: CONTRACT_ID, serviceAddress: SERVICE, locale, example, state: deskState(livePrice, stored(2), { busyReading: true }), watch }));
    assert.equal(busy.find((element) => element.type === PricePanel).props.again.props.disabled, true);
    const cleared = elementsOf(PriceDeskView({ contractId: CONTRACT_ID, serviceAddress: SERVICE, locale, example, state: deskState(gone, gone), watch }));
    assert.equal(cleared.find((element) => element.type === PricePanel).props.again, null);
    assert.equal(cleared.find((element) => element.type === SetupGuide).props.cleared, true);
    assert.equal(cleared.find((element) => element.type === WalletCard).props.action(wallet).props.gate, 'no-price');
  }
});

test('one press of "Record the price now": the outcome shows, the desk is told, and the balance is read again only after a record', async () => {
  for (const locale of LANGUAGES) {
    const press = async (change, { busy = false, contractId = CONTRACT_ID } = {}) => {
      const heard = [];
      await pressRecord({
        locale,
        contractId,
        wallet: { address: ADDRESS, busy, onBusy: (held) => heard.push(['busy', held]), onChanged: () => heard.push(['balance read again']) },
        run: watchChanges(() => {}).run,
        show: (outcome) => heard.push(['shown', outcome]),
        onEnded: (ended) => heard.push(['desk told', ended]),
        record: async (contract, address, onStage) => {
          heard.push(['record', contract, address]);
          onStage('approving');
          return change;
        },
      });
      return heard;
    };

    const done = { ok: true, hash: HASH };
    assert.deepEqual(await press(done), [
      ['shown', null],
      ['busy', true],
      ['record', CONTRACT_ID, ADDRESS],
      ['busy', false],
      ['shown', recordOutcome(done, locale)],
      ['desk told', done],
      ['balance read again'],
    ]);

    // A record that did not go through: its reason shows and the desk is told, and no fee was paid.
    for (const change of [
      { ok: false, reason: 'declined', hash: null },
      { ok: false, reason: 'call-refused', code: 900, hash: null },
      { ok: false, reason: 'contract-archived', hash: null },
    ]) {
      assert.deepEqual(await press(change), [
        ['shown', null],
        ['busy', true],
        ['record', CONTRACT_ID, ADDRESS],
        ['busy', false],
        ['shown', recordOutcome(change, locale)],
        ['desk told', change],
      ]);
    }

    // While another wallet button works, and before the contract is published, a press does nothing.
    assert.deepEqual(await press(done, { busy: true }), []);
    assert.deepEqual(await press(done, { contractId: null }), []);
  }
});

test('a press calls record_price on the app’s own contract with the connected wallet, and by itself asks the test network', async () => {
  const pressOn = async (record) => {
    const network = installFakeNetwork();
    const quiet = captureConsole();
    const asked = [];
    network.rpc('getLedgerEntries', () => ledgerEntriesForAccount(WALLET));
    network.rpc('simulateTransaction', (params) => {
      asked.push(invocationOf(readBack(params.transaction)));
      // The contract refuses before anything is signed, so no wallet is needed here.
      return simulationError('HostError: Error(Contract, #901)', { events: [diagnosticContractError(901)] });
    });
    const heard = [];
    try {
      await pressRecord({
        locale: 'en',
        contractId: CONTRACT_ID,
        wallet: { address: ADDRESS, busy: false, onBusy() {}, onChanged: () => heard.push('balance read again') },
        run: watchChanges(() => {}).run,
        show: (outcome) => heard.push(outcome),
        onEnded: (change) => heard.push(change),
        record,
      });
    } finally {
      quiet.restore();
      network.restore();
    }
    assert.deepEqual(quiet.seen, []);
    return { asked, heard, network };
  };

  // The app's own record call, pointed at the stand-in network: what the press hands it is what the network sees.
  const standIn = await pressOn((contract, address, onStage) => recordPrice(contract, address, onStage, ENDPOINTS));
  assert.equal(standIn.asked.length, 1);
  assert.equal(standIn.asked[0].contract, CONTRACT_ID);
  assert.equal(standIn.asked[0].name, 'record_price');
  assert.deepEqual(standIn.asked[0].args.map((value) => value.toXDR('base64')), [scAddress(ADDRESS).toXDR('base64')], 'the wallet’s address is the call’s one value');
  const refusal = { ok: false, reason: 'call-refused', code: 901, hash: null };
  assert.deepEqual(standIn.heard, [null, recordOutcome(refusal, 'en'), refusal]);
  assert.deepEqual(standIn.network.unexpected, []);

  // With nothing put in its place, the press asks the test network's own address. The stand-in answers nothing
  // there, so the press ends as a network that cannot be reached does, and no request leaves this Mac.
  const itself = await pressOn(undefined);
  assert.ok(itself.network.unexpected.length >= 1);
  for (const request of itself.network.unexpected) assert.ok(request.url.startsWith(TESTNET.rpcUrl), request.url);
  const unreachable = { ok: false, reason: 'unreachable', hash: null };
  assert.deepEqual(itself.heard, [null, recordOutcome(unreachable, 'en'), unreachable]);
});

test('the wallet card looks for the wallet once: inside Tellop’s preview it asks nothing, and with no browser there is none', async () => {
  // A page asks the kit where it is (`insideTellopPreview`, held by the kit's own checks); here the answer is given.
  assert.deepEqual(await findWallet(true), { kind: 'preview' });
  // No browser runs here, so outside the preview there is no wallet to find, and asking for one is not an error.
  assert.equal(typeof globalThis.window, 'undefined');
  assert.deepEqual(await findWallet(false), { kind: 'missing' });
  assert.deepEqual(await findWallet(), { kind: 'missing' });
});

test('the two lines that start the page’s work as it arrives are there, once each', () => {
  // No browser runs here, so React runs neither line. The code they start is checked above and in
  // `price-watch-readings.test.mjs`; this holds only that the lines themselves are not lost.
  const desk = readFileSync(new URL('../app/price-desk.tsx', import.meta.url), 'utf8');
  assert.equal((desk.match(/\buseEffect\(/gu) ?? []).length, 1);
  assert.match(desk, /const watch = useMemo\(\(\) => deskWatch\(contractId, setState\), \[contractId\]\);/u);
  assert.match(desk, /useEffect\(\(\) => \{\n {4}watch\.start\(\);\n {2}\}, \[watch\]\);/u);
  const card = readFileSync(new URL('../app/wallet-card.tsx', import.meta.url), 'utf8');
  assert.match(card, /void findWallet\(\)\.then\(\(found\) => \{\n {6}if \(wanted\) setWallet\(found\);\n {4}\}\);/u);
});

/* ------------------------------------------------------------------------ */
/* Each part, drawn by itself                                               */
/* ------------------------------------------------------------------------ */

test('the desk shows the price now with its unit and its time, and the chart of the stored records', () => {
  for (const locale of LANGUAGES) {
    const records = recordsShown(answer(stored(3)), locale);
    const html = draw(createElement(PricePanel, { locale, example: false, price: priceShown(answer(livePrice), locale), records, again: null }));
    const words = text(html);
    assertSound(html);
    assert.ok(words.includes(`${priceText(livePrice.price, 14, locale)} ${t('watch.priceUnit', locale)}`));
    assert.ok(words.includes(t('watch.pricedAt', locale, { when: whenWords(livePrice.pricedAt, locale) })));
    assert.equal(count(html, t('watch.learningOnly', locale)), 1);
    assert.equal(charts(html), 1);
    assert.deepEqual(chartEnds(html), [records.points[0].when, records.points[2].when]);
    assert.ok(!words.includes(t('watch.exampleBadge', locale)) && !words.includes(t('watch.noRecords', locale)));
  }
});

test('one stored record draws one mark with its one time, and none draws the empty line instead of a chart', () => {
  for (const locale of LANGUAGES) {
    const price = priceShown(answer(livePrice), locale);
    const one = recordsShown(answer(stored(1)), locale);
    const single = draw(createElement(PricePanel, { locale, example: false, price, records: one, again: null }));
    assertSound(single);
    assert.equal(charts(single), 1);
    assert.deepEqual(chartEnds(single), [one.points[0].when]);

    const none = draw(createElement(PricePanel, { locale, example: false, price, records: recordsShown(answer(stored(0)), locale), again: null }));
    assertSound(none);
    assert.equal(count(none, `${t('watch.noRecords', locale)} ${t('watch.noRecordsInvite', locale)}`), 1);
    assert.equal(charts(none), 0);
    assert.ok(text(none).includes(priceText(livePrice.price, 14, locale)), 'the price still shows');

    // The full count the contract keeps.
    const full = draw(createElement(PricePanel, { locale, example: false, price, records: recordsShown(answer(stored(MOST_PRICE_RECORDS)), locale), again: null }));
    assert.equal(charts(full), 1);
    assert.equal(chartEnds(full).length, 2);
  }
});

test('the desk’s mark follows what the desk shows, and dashes hold the figure’s place where there is no figure', () => {
  for (const locale of LANGUAGES) {
    const records = recordsShown(answer(stored(2)), locale);
    const example = exampleShown(EXAMPLE_PRICE_NOW, EXAMPLE_RECORDS, locale);
    const panel = (over) => draw(createElement(PricePanel, { locale, example: false, price: priceShown(answer(livePrice), locale), records, again: null, ...over }));
    const mark = (html) => html.match(/^<section\b[^>]*data-desk="([^"]*)"/u)?.[1];
    const blanks = (html) => (html.match(/<span aria-hidden="true" class="desk-blank"><\/span>/gu) ?? []).length;

    // A real price: the filled mark, the figure, no dashes.
    const live = panel({});
    assert.equal(mark(live), 'price');
    assert.match(live, /desk-number/u);
    assert.equal(blanks(live), 0);

    // The example is marked as the example, whatever its price shows.
    const shown = panel({ example: true, price: example.price, records: example.records });
    assert.equal(mark(shown), 'example');
    assert.equal(blanks(shown), 0);
    assert.equal(badges(shown, t('watch.exampleBadge', locale)), 1);

    // Being read, and no price: no figure is drawn, and the dashes say nothing to a screen reader.
    const reading = panel({ price: priceShown(READING_NOW, locale), records: recordsShown(READING_NOW, locale) });
    assert.equal(mark(reading), 'reading');
    assert.equal(blanks(reading), 1);
    assert.doesNotMatch(reading, /desk-number/u);
    for (const code of [900, 901, 902]) {
      const none = panel({ price: priceShown(answer(refused(code)), locale) });
      assert.equal(mark(none), 'problem', `${locale} ${code}`);
      assert.equal(blanks(none), 1);
      assert.doesNotMatch(none, /desk-number/u);
    }
  }
});

test('each refusal of the contract shows in its own words where the price would be, and the chart stays', () => {
  for (const locale of LANGUAGES) {
    const records = recordsShown(answer(stored(2)), locale);
    const seen = new Set();
    for (const code of [900, 901, 902]) {
      const html = draw(createElement(PricePanel, { locale, example: false, price: priceShown(answer(refused(code)), locale), records, again: null }));
      assertSound(html);
      assert.equal(count(html, refusalWords(code, locale)), 1, `${locale} ${code}`);
      assert.doesNotMatch(html, /desk-number/u);
      assert.equal(charts(html), 1);
      assert.equal(count(html, t('watch.learningOnly', locale)), 1);
      seen.add(refusalWords(code, locale));
    }
    assert.equal(seen.size, 3);
    // A number the contract does not have reads as the kit's general words.
    const other = draw(createElement(PricePanel, { locale, example: false, price: priceShown(answer(refused(903)), locale), records, again: null }));
    assert.equal(count(other, problemWords('call-refused', locale)), 1);
  }
});

test('the guide after a clearing names two steps and offers no address, whether or not the list can be read', () => {
  for (const locale of LANGUAGES) {
    for (const serviceAddress of [SERVICE, null]) {
      const guide = draw(createElement(SetupGuide, { locale, serviceAddress, cleared: true }));
      assertSound(guide);
      for (const key of ['watch.clearedTitle', 'watch.clearedIntro', 'watch.clearedStepAccount', 'watch.clearedStepPublish', 'watch.clearedServiceNote']) {
        assert.ok(text(guide).includes(MESSAGES[locale][key]), `${locale} ${key}`);
      }
      for (const key of ['watch.setupTitle', 'watch.serviceNote', 'watch.setupStepCopy', 'watch.setupStepPaste', 'watch.serviceListUnreadable']) {
        assert.ok(!text(guide).includes(MESSAGES[locale][key]), `${locale} ${key}`);
      }
      assert.doesNotMatch(guide, /<input\b|<textarea\b|<button\b/u);
      assert.ok(!guide.includes(SERVICE));
    }
  }
});

test('the other faults of a reading show in the kit’s words, on the desk', () => {
  for (const locale of LANGUAGES) {
    for (const reason of ['unreachable', 'busy', 'no-such-call', 'unexpected-answer']) {
      const html = draw(
        createElement(PricePanel, {
          locale,
          example: false,
          price: priceShown(answer({ ok: false, reason }), locale),
          records: recordsShown(answer({ ok: false, reason }), locale),
          again: null,
        }),
      );
      assertSound(html);
      assert.ok(count(html, problemWords(reason, locale)) >= 1, `${locale} ${reason}`);
    }
  }
});

test('the list shows each record’s price, both its times and who recorded it, the newest first', () => {
  for (const locale of LANGUAGES) {
    const shown = recordsShown(answer(stored(3)), locale);
    const html = draw(createElement(PriceRecords, { locale, example: false, rows: shown.rows }));
    assertSound(html, { explorer: true });
    const lines = [...html.matchAll(/<tr\b[^>]*>(.*?)<\/tr>/gsu)].map((match) => text(match[1]).trim());
    assert.equal(lines.length, 4);
    for (const key of ['watch.colPrice', 'watch.colPricedAt', 'watch.colRecordedAt', 'watch.colRecordedBy']) {
      assert.ok(lines[0].includes(MESSAGES[locale][key]), `${locale} ${key}`);
    }
    const newest = stored(3).records[2];
    const short = `${ADDRESS.slice(0, 4)}…${ADDRESS.slice(-4)}`;
    for (const part of [priceText(newest.price, 14, locale), whenWords(newest.pricedAt, locale), whenWords(newest.recordedAt, locale), short]) {
      assert.ok(lines[1].includes(part), `${locale}: ${lines[1]} lacks ${part}`);
    }
    assert.ok(!text(html).includes(ADDRESS), 'the line’s own words are the short address');
    assert.ok(!text(html).includes(t('watch.exampleBadge', locale)));

    // Outside Tellop's preview the short address is a link to the wallet's page on Stellar Expert, which a keyboard
    // and a touch screen can reach; there the whole address can be read and copied.
    const links = [...html.matchAll(/<a\b([^>]*)>(.*?)<\/a>/gsu)];
    assert.equal(links.length, 3);
    for (const [, attributes, words] of links) {
      assert.equal(words, short);
      assert.match(attributes, new RegExp(`href="https://stellar\\.expert/explorer/testnet/account/${ADDRESS}"`, 'u'));
      assert.match(attributes, new RegExp(`title="${ADDRESS}"`, 'u'));
      assert.match(attributes, new RegExp(`aria-label="${short}: ${t('wallet.seeOnExplorer', locale)}"`, 'u'));
      assert.match(attributes, /target="_blank"/u);
      assert.match(attributes, /rel="noopener noreferrer"/u);
    }
  }
});

test('the list’s tally shows how many of the places the contract keeps hold a record', () => {
  for (const locale of LANGUAGES) {
    const tally = (rows, example = false) => {
      const html = draw(createElement(PriceRecords, { locale, example, rows }));
      const cells = html.match(/<span aria-hidden="true" class="watch-tally-cells">(.*?)<\/span><span class="watch-tally-words">(.*?)<\/span>/su);
      assert.ok(cells, 'the tally was not drawn');
      return { all: (cells[1].match(/<span\b/gu) ?? []).length, on: (cells[1].match(/<span class="on">/gu) ?? []).length, words: text(cells[2]).trim() };
    };
    const most = String(MOST_PRICE_RECORDS);
    for (const held of [1, 7, MOST_PRICE_RECORDS]) {
      assert.deepEqual(tally(recordsShown(answer(stored(held)), locale).rows), {
        all: MOST_PRICE_RECORDS,
        on: held,
        words: t('watch.recordsHeld', locale, { count: String(held), most }),
      });
    }
    // The example's tally counts the example's own lines.
    const example = exampleShown(EXAMPLE_PRICE_NOW, EXAMPLE_RECORDS, locale);
    assert.deepEqual(tally(example.records.rows, true), {
      all: MOST_PRICE_RECORDS,
      on: EXAMPLE_RECORDS.length,
      words: t('watch.recordsHeld', locale, { count: String(EXAMPLE_RECORDS.length), most }),
    });
    assert.notEqual(t('watch.recordsHeld', locale, { count: '7', most }), t('watch.recordsHeld', locale, { count: most, most }));
  }
});

test('every value in the list carries its column’s name, for the narrow screen where the heading line is out of sight', () => {
  for (const locale of LANGUAGES) {
    const cellsOf = (html) =>
      [...html.matchAll(/<td\b([^>]*)>(.*?)<\/td>/gsu)].map((match) => ({ label: match[1].match(/data-label="([^"]*)"/u)?.[1] ?? null, words: text(match[2]).trim() }));
    const shown = recordsShown(answer(stored(3)), locale);
    const cells = cellsOf(draw(createElement(PriceRecords, { locale, example: false, rows: shown.rows, insidePreview: true })));
    assert.equal(cells.length, 12);
    for (const [at, row] of shown.rows.entries()) {
      // The price's name says what it is measured in; the wallet's says that it recorded.
      assert.deepEqual(cells.slice(at * 4, at * 4 + 4), [
        { label: t('watch.colPrice', locale), words: row.price },
        { label: t('watch.colPricedAt', locale), words: row.pricedAt },
        { label: t('watch.colRecordedAt', locale), words: row.recordedAt },
        { label: t('watch.colRecordedBy', locale), words: row.by },
      ]);
    }
    assert.ok(t('watch.colPrice', locale).includes(locale === 'tr' ? 'ABD doları' : 'US dollars'), 'the price’s name carries its unit');
    // The example's lines are named the same way, and so is a line whose wallet is a link.
    const example = exampleShown(EXAMPLE_PRICE_NOW, EXAMPLE_RECORDS, locale);
    for (const html of [
      draw(createElement(PriceRecords, { locale, example: true, rows: example.records.rows })),
      draw(createElement(PriceRecords, { locale, example: false, rows: shown.rows, insidePreview: false })),
    ]) {
      const drawn = cellsOf(html);
      assert.ok(drawn.length > 0 && drawn.every((cell) => cell.label !== null && cell.label !== ''), 'a value in the list has no name');
    }
  }
});

test('the list links a recording contract to its own page, and draws no link inside Tellop’s preview or for the example', () => {
  for (const locale of LANGUAGES) {
    // A contract can record too: its page on Stellar Expert is a contract's page.
    const byContract = recordsShown(answer({ ok: true, records: [{ ...stored(1).records[0], recordedBy: CONTRACT_ID }] }), locale);
    const contract = draw(createElement(PriceRecords, { locale, example: false, rows: byContract.rows }));
    assert.match(contract, new RegExp(`<a\\b[^>]*href="https://stellar\\.expert/explorer/testnet/contract/${CONTRACT_ID}"`, 'u'));

    // Inside Tellop's preview no link can open: the short address is words, with the whole one for a pointer.
    // (A page asks the kit where it is; here the answer is given.)
    const shown = recordsShown(answer({ ok: true, records: [stored(1).records[0], { ...stored(1).records[0], recordedBy: FRIEND.publicKey() }] }), locale);
    const inside = draw(createElement(PriceRecords, { locale, example: false, rows: shown.rows, insidePreview: true }));
    assertSound(inside);
    assert.doesNotMatch(inside, /<a\b/u);
    assert.match(inside, new RegExp(`<span title="${FRIEND.publicKey()}">${FRIEND.publicKey().slice(0, 4)}…${FRIEND.publicKey().slice(-4)}</span>`, 'u'));
    assert.match(inside, new RegExp(`<span title="${ADDRESS}">`, 'u'));

    // The example has no wallets: words only, with nothing behind them.
    const example = exampleShown(EXAMPLE_PRICE_NOW, EXAMPLE_RECORDS, locale);
    const drawn = draw(createElement(PriceRecords, { locale, example: true, rows: example.records.rows }));
    assertSound(drawn);
    assert.doesNotMatch(drawn, /<a\b|title=/u);
    assert.equal(badges(drawn, t('watch.exampleBadge', locale)), 1);
  }
  // The rule by itself: a link only for a real address, and only outside the preview.
  assert.equal(recordedByLink(ADDRESS, false), `https://stellar.expert/explorer/testnet/account/${ADDRESS}`);
  assert.equal(recordedByLink(CONTRACT_ID, false), `https://stellar.expert/explorer/testnet/contract/${CONTRACT_ID}`);
  assert.equal(recordedByLink(ADDRESS, true), null);
  assert.equal(recordedByLink(CONTRACT_ID, true), null);
  assert.equal(recordedByLink(null, false), null);
  assert.equal(recordedByLink('not an address', false), null);
  // With no browser, a page is not inside the preview.
  assert.equal(recordedByLink(ADDRESS), recordedByLink(ADDRESS, false));
});

test('the wallet card: inside Tellop’s preview it gives the one hint and no connect button', () => {
  for (const locale of LANGUAGES) {
    const html = draw(walletCard(locale, { wallet: { kind: 'preview' } }));
    assertSound(html);
    assert.equal(count(html, problemWords('open-in-browser', locale)), 1);
    assert.deepEqual(buttons(html), []);
  }
});

test('the wallet card: no wallet, not connected, said no, and waiting for Varial', () => {
  for (const locale of LANGUAGES) {
    const missing = draw(walletCard(locale, { wallet: { kind: 'missing' } }));
    assertSound(missing);
    assert.equal(count(missing, problemWords('wallet-missing', locale)), 1);
    // A resting connect button, never one whose every press refuses, and the way to get Varial.
    assert.deepEqual(buttons(missing), [{ words: t('wallet.connect', locale), resting: true }]);
    assert.match(missing, /<a\b[^>]*href="https:\/\/varialwallet\.com\/"[^>]*>/u);
    assert.ok(text(missing).includes(t('wallet.getFreighter', locale)));

    const ready = draw(walletCard(locale, { wallet: { kind: 'ready', problem: null } }));
    assertSound(ready);
    assert.deepEqual(buttons(ready), [{ words: t('wallet.connect', locale), resting: false }]);
    assert.doesNotMatch(ready, /role="alert"/u);

    const declined = draw(walletCard(locale, { wallet: { kind: 'ready', problem: 'declined' } }));
    assert.equal(count(declined, problemWords('declined', locale)), 1);
    assert.deepEqual(buttons(declined), [{ words: t('wallet.connect', locale), resting: false }]);

    const connecting = draw(walletCard(locale, { wallet: { kind: 'connecting' }, connectWait: { stage: 'connecting', slow: true } }));
    assertSound(connecting);
    assert.deepEqual(buttons(connecting), [{ words: t('wallet.connecting', locale), resting: true }]);
    assert.ok(text(connecting).includes(t('wallet.freighterOpening', locale)) && text(connecting).includes(t('wallet.freighterWhere', locale)));
  }
});

test('the wallet card: a wallet on another network is asked to switch, and offers no record', () => {
  for (const locale of LANGUAGES) {
    const html = draw(walletCard(locale, { wallet: { kind: 'wrong-network', address: ADDRESS, busy: false }, action: recordAction(locale, 'open') }));
    assertSound(html);
    assert.equal(count(html, t('wallet.wrongNetwork', locale)), 1);
    assert.deepEqual(buttons(html), [{ words: t('wallet.checkAgain', locale), resting: false }]);
    assert.ok(!text(html).includes(t('watch.recordAction', locale)));
  }
});

test('the wallet card: a wallet with no test XLM gets the reason and the free test XLM button, and no record', () => {
  for (const locale of LANGUAGES) {
    const connected = { wallet: { kind: 'connected', address: ADDRESS }, action: recordAction(locale, 'open') };
    const html = draw(walletCard(locale, { ...connected, balance: { kind: 'not-funded' } }));
    assertSound(html);
    assert.equal(count(html, t('watch.needsTestMoney', locale)), 1);
    assert.ok(text(html).includes(t('stellar.testMoney', locale, { amount: '0' })));
    assert.deepEqual(buttons(html), [{ words: t('wallet.getTestMoney', locale), resting: false }]);
    assert.ok(!text(html).includes(t('watch.recordAction', locale)));

    const getting = draw(walletCard(locale, { ...connected, balance: { kind: 'not-funded' }, busy: true, fundingWait: { stage: 'funding', slow: false } }));
    assert.deepEqual(buttons(getting), [{ words: t('wallet.gettingTestMoney', locale), resting: true }]);

    const failed = draw(walletCard(locale, { ...connected, balance: { kind: 'not-funded' }, fundingProblem: 'busy' }));
    assert.equal(count(failed, problemWords('busy', locale)), 1);

    const reading = draw(walletCard(locale, { ...connected, balance: { kind: 'reading' } }));
    assert.ok(text(reading).includes(t('wallet.balanceReading', locale)));
    assert.deepEqual(buttons(reading), []);

    const unread = draw(walletCard(locale, { ...connected, balance: { kind: 'problem', reason: 'unreachable' } }));
    assert.equal(count(unread, problemWords('unreachable', locale)), 1);
    assert.deepEqual(buttons(unread), [{ words: t('wallet.tryAgain', locale), resting: false }]);
  }
});

test('the wallet card: a connected wallet with test XLM gets "Record the price now", and only while a record can go ahead', () => {
  for (const locale of LANGUAGES) {
    const funded = { wallet: { kind: 'connected', address: ADDRESS }, balance: { kind: 'funded', testMoney: '9999.5000000' } };
    const amount = locale === 'tr' ? '9.999,5' : '9,999.5';

    const open = draw(walletCard(locale, { ...funded, action: recordAction(locale, 'open') }));
    assertSound(open);
    assert.ok(text(open).includes(t('stellar.testMoney', locale, { amount })), text(open));
    assert.ok(text(open).includes(`${ADDRESS.slice(0, 4)}…${ADDRESS.slice(-4)}`) && !text(open).includes(ADDRESS));
    assert.ok(text(open).includes(t('watch.recordExplain', locale)));
    assert.deepEqual(buttons(open), [{ words: t('watch.recordAction', locale), resting: false }]);

    // Not published yet, the price being read, no price to record, and stored data that is archived: words in place of the button.
    const waits = { 'not-published': 'watch.recordWaitsPublish', reading: 'watch.nowReading', 'no-price': 'watch.recordWaitsPrice', archived: 'watch.recordArchived' };
    for (const [gate, key] of Object.entries(waits)) {
      const html = draw(walletCard(locale, { ...funded, action: recordAction(locale, gate, gate === 'not-published' ? null : CONTRACT_ID) }));
      assertSound(html);
      assert.equal(count(html, MESSAGES[locale][key]), 1, `${locale} ${gate}`);
      assert.deepEqual(buttons(html), [], `${locale} ${gate}`);
    }

    // While another wallet button works, this one rests.
    const busy = createElement(RecordAction, { locale, contractId: CONTRACT_ID, gate: 'open', wallet: { address: ADDRESS, busy: true, onBusy() {}, onChanged() {} }, onEnded() {} });
    assert.deepEqual(buttons(draw(walletCard(locale, { ...funded, busy: true, action: busy }))), [{ words: t('watch.recordAction', locale), resting: true }]);
  }
});

test('how a record ended shows in words: recorded, said no, still on its way, and each refusal', () => {
  for (const locale of LANGUAGES) {
    const line = (change) => draw(createElement(RecordOutcomeLine, { locale, outcome: recordOutcome(change, locale) }));
    assert.equal(draw(createElement(RecordOutcomeLine, { locale, outcome: null })), '');

    const done = line({ ok: true, hash: HASH });
    assert.equal(count(done, t('watch.recorded', locale)), 1);
    assert.match(done, /role="status"/u);
    // Outside Tellop's preview the record's page on Stellar Expert is one press away.
    assert.match(done, new RegExp(`<a\\b[^>]*href="https://stellar\\.expert/explorer/testnet/tx/${HASH}"[^>]*>${t('wallet.seeOnExplorer', locale)}</a>`, 'u'));

    const declined = line({ ok: false, reason: 'declined', hash: null });
    assert.equal(count(declined, problemWords('declined', locale)), 1);
    assert.doesNotMatch(declined, /role="alert"|<a\b/u);
    assert.ok(!text(declined).includes(t('watch.nothingRecorded', locale)));

    const pending = line({ ok: false, reason: 'still-pending', hash: HASH });
    assert.equal(count(pending, problemWords('still-pending', locale)), 1);
    assert.match(pending, /<a\b/u);

    for (const code of [900, 901, 902]) {
      const html = line({ ok: false, reason: 'call-refused', code, hash: null });
      assert.equal(count(html, refusalWords(code, locale)), 1, `${locale} ${code}`);
      assert.equal(count(html, t('watch.nothingRecorded', locale)), 1);
      assert.match(html, /role="alert"/u);
      assert.doesNotMatch(html, /<a\b/u);
    }
    for (const reason of ['not-funded', 'wrong-account', 'wrong-network', 'unreachable', 'expired']) {
      assert.equal(count(line({ ok: false, reason, hash: null }), problemWords(reason, locale)), 1, `${locale} ${reason}`);
    }
  }
});

/** How many fault marks, and how many check marks, a drawing holds. */
const faultMarks = (html) => (html.match(/<svg\b[^>]*\bwatch-fault-mark\b/gu) ?? []).length;
const checkMarks = (html) => (html.match(/<svg\b[^>]*\bwatch-outcome-mark\b/gu) ?? []).length;
/** Whether the fault mark stands directly before `words`, inside the element that says them. */
function markBefore(html, words) {
  return [...html.matchAll(/<p\b[^>]*>(<svg\b[^>]*\bwatch-fault-mark\b[^>]*>.*?<\/svg>)([^<]*)<\/p>/gsu)].some((match) => text(match[2]).trim() === words);
}

test('a fault’s words start with the fault mark, and a notice, a wait and a plain end have none', () => {
  for (const locale of LANGUAGES) {
    const records = recordsShown(answer(stored(2)), locale);
    const panel = (over) => draw(createElement(PricePanel, { locale, example: false, price: priceShown(answer(livePrice), locale), records, again: null, ...over }));

    // The desk: a working desk has no mark; a refusal has one, before its words, and a screen reader skips it.
    assert.equal(faultMarks(panel({})), 0);
    assert.equal(faultMarks(panel({ price: priceShown(READING_NOW, locale), records: recordsShown(READING_NOW, locale) })), 0);
    for (const code of [900, 901, 902]) {
      const html = panel({ price: priceShown(answer(refused(code)), locale) });
      assert.equal(faultMarks(html), 1, `${locale} ${code}`);
      assert.ok(markBefore(html, refusalWords(code, locale)), `${locale} ${code}`);
    }
    // A price that reads while the records do not: the one fault is the records', and its mark is with it.
    const listFault = panel({ records: recordsShown(answer({ ok: false, reason: 'busy' }), locale) });
    assert.equal(faultMarks(listFault), 1);
    assert.ok(markBefore(listFault, problemWords('busy', locale)));
    assert.match(listFault.match(/<svg\b[^>]*\bwatch-fault-mark\b[^>]*>/u)?.[0] ?? '', /aria-hidden="true"/u);

    // The wallet slip: each of its three faults has the mark before its words.
    const connected = { wallet: { kind: 'connected', address: ADDRESS } };
    const declined = draw(walletCard(locale, { wallet: { kind: 'ready', problem: 'declined' } }));
    assert.equal(faultMarks(declined), 1);
    assert.ok(markBefore(declined, problemWords('declined', locale)));
    const noMoney = draw(walletCard(locale, { ...connected, balance: { kind: 'not-funded' }, fundingProblem: 'busy' }));
    assert.equal(faultMarks(noMoney), 1);
    assert.ok(markBefore(noMoney, problemWords('busy', locale)));
    const unread = draw(walletCard(locale, { ...connected, balance: { kind: 'problem', reason: 'unreachable' } }));
    assert.equal(faultMarks(unread), 1);
    assert.ok(markBefore(unread, problemWords('unreachable', locale)));

    // What is not a fault has no fault mark: looking, no wallet, ready, the preview's hint, another network, no test XLM yet.
    for (const over of [
      { wallet: { kind: 'checking' } },
      { wallet: { kind: 'missing' } },
      { wallet: { kind: 'ready', problem: null } },
      { wallet: { kind: 'preview' } },
      { wallet: { kind: 'wrong-network', address: ADDRESS, busy: false } },
      { ...connected, balance: { kind: 'not-funded' } },
      { ...connected, balance: { kind: 'funded', testMoney: '5.0000000' }, action: recordAction(locale, 'open') },
    ]) {
      assert.equal(faultMarks(draw(walletCard(locale, over))), 0, `${locale} ${JSON.stringify(over.wallet)}`);
    }

    // How a record ended: a refusal has the fault mark, a record that went through the check mark, a plain end neither.
    const line = (change) => draw(createElement(RecordOutcomeLine, { locale, outcome: recordOutcome(change, locale) }));
    const refusedLine = line({ ok: false, reason: 'call-refused', code: 901, hash: null });
    assert.deepEqual([faultMarks(refusedLine), checkMarks(refusedLine)], [1, 0]);
    const doneLine = line({ ok: true, hash: HASH });
    assert.deepEqual([faultMarks(doneLine), checkMarks(doneLine)], [0, 1]);
    for (const reason of ['declined', 'still-pending']) {
      const plain = line({ ok: false, reason, hash: reason === 'declined' ? null : HASH });
      assert.deepEqual([faultMarks(plain), checkMarks(plain)], [0, 0], `${locale} ${reason}`);
    }
    // The words, their second line and their link sit in one block, so they start on one edge beside the mark.
    const block = (html) => html.match(/<div class="watch-outcome-words">(.*)<\/div><\/div>$/su)?.[1] ?? '';
    assert.ok(text(block(doneLine)).includes(t('watch.recorded', locale)) && /<a\b/u.test(block(doneLine)));
    assert.ok(text(block(refusedLine)).includes(refusalWords(901, locale)) && text(block(refusedLine)).includes(t('watch.nothingRecorded', locale)));
    assert.doesNotMatch(block(doneLine), /<svg\b/u);
  }
});

test('the wallet card: another network’s wallet shows on the readout, and free test XLM that arrived gets the check mark', () => {
  for (const locale of LANGUAGES) {
    const short = `${ADDRESS.slice(0, 4)}…${ADDRESS.slice(-4)}`;
    const readout = (html) => [...html.matchAll(/<dl class="watch-readout">(.*?)<\/dl>/gsu)].map((match) => match[1]);

    // A wallet on another network: its short address is a value on the readout, under the same name as a connected wallet's.
    const other = draw(walletCard(locale, { wallet: { kind: 'wrong-network', address: ADDRESS, busy: false } }));
    assert.equal(readout(other).length, 1);
    assert.deepEqual(
      [...readout(other)[0].matchAll(/<d([td])\b[^>]*>(.*?)<\/d\1>/gsu)].map((match) => `${match[1]} ${text(match[2]).trim()}`),
      [`t ${t('wallet.address', locale)}`, `d ${short}`],
    );
    assert.ok(!text(other).includes(ADDRESS), 'the whole address is not written out');

    // A connected wallet whose test XLM could not be read: the value's place is empty (the look draws a dash there), never a made-up amount.
    const unread = draw(walletCard(locale, { wallet: { kind: 'connected', address: ADDRESS }, balance: { kind: 'problem', reason: 'unreachable' } }));
    assert.match(readout(unread)[0], new RegExp(`<dt>${t('wallet.balance', locale)}</dt><dd></dd>$`, 'u'));

    // Free test XLM that just arrived: the words once, with the check mark; no mark before any arrives.
    const funded = { wallet: { kind: 'connected', address: ADDRESS }, balance: { kind: 'funded', testMoney: '10000.0000000' } };
    const arrived = draw(walletCard(locale, { ...funded, fundingOutcome: { hash: HASH, words: t('wallet.funded', locale) } }));
    assertSound(arrived, { explorer: true });
    assert.equal(count(arrived, t('wallet.funded', locale)), 1);
    assert.deepEqual([checkMarks(arrived), faultMarks(arrived)], [1, 0]);
    assert.match(arrived, new RegExp(`<a\\b[^>]*href="https://stellar\\.expert/explorer/testnet/tx/${HASH}"`, 'u'));
    assert.equal(checkMarks(draw(walletCard(locale, funded))), 0);
  }
});

/**
 * Words the app's own sentences never use: a developer's word for what Stellar
 * does, the main network, or anything that says a contract was checked or is
 * safe. English is matched as whole words with their common endings; Turkish
 * by the word's stem at the start of a word, because Turkish adds its endings
 * to the stem ("denetlendi", "güvenlidir", "sözleşmeyi").
 */
const NOT_PLAIN = Object.freeze({
  en: /(?<![\p{L}\p{N}])(?:transactions?|hash(?:es)?|xdr|oracles?|tokens?|smart contracts?|mainnet|main network|audit(?:s|ed|or|ors)?|verif(?:y|ied|ies|ication)|reviews?|reviewed|approved|approval|checked|guarantee[ds]?|safe(?:r|ly|ty)?|secur(?:e|ed|ely|ity)|usd)(?![\p{L}\p{N}])|[$€₺]/u,
  tr: /(?<![\p{L}\p{N}])(?:işlem|hash|xdr|oracle|token|jeton|akıllı sözleşme|ana ağ|mainnet|denetle|denetim|onaylan|onaylı|incelen|doğrulan|kontrol edil|güven|emniyet|garanti|sat[ıi]r|usd(?![\p{L}\p{N}]))|[$€₺]/u,
});

/** The first word of `sentence` that is not plain, or `null`. Each language is lowered by its own rules ("İ" to "i"). */
function wordNotPlain(sentence, locale) {
  return NOT_PLAIN[locale].exec(sentence.toLocaleLowerCase(locale))?.[0] ?? null;
}

test('the guard on the app’s words catches a word in its ordinary forms, and lets plain sentences through', () => {
  const caught = {
    en: {
      'Each record costs two tokens.': 'tokens',
      'See your transactions here.': 'transactions',
      'This contract was checked.': 'checked',
      'Reviewed by Tellop.': 'reviewed',
      'The contract is safe.': 'safe',
      'An audited contract.': 'audited',
      'Approved by Pathnomic.': 'approved',
      'A Smart Contract stores it.': 'smart contract',
      'Use the main network.': 'main network',
      'The price is 5 USD.': 'usd',
      'It costs $5.': '$',
    },
    tr: {
      'Bu sözleşme denetlendi.': 'denetle',
      'Tellop tarafından onaylandı.': 'onaylan',
      'Bu sözleşme güvenlidir.': 'güven',
      'Akıllı sözleşmeyi yayımla.': 'akıllı sözleşme',
      'İşlem kaydı burada.': 'işlem',
      'İŞLEMLER': 'işlem',
      'Ana ağda yayımla.': 'ana ağ',
      'Bu sözleşme incelendi.': 'incelen',
      'İki tokenın var.': 'token',
      'Tabloya bir satır ekle.': 'satır',
      'Fiyat 5 USD.': 'usd',
    },
  };
  for (const locale of LANGUAGES) {
    for (const [sentence, word] of Object.entries(caught[locale])) assert.equal(wordNotPlain(sentence, locale), word, sentence);
  }
  // Ordinary words that only look alike stay allowed.
  for (const sentence of ['Varial asks you to approve.', 'Ask the AI to check the list.', 'Save it for later.', 'A record costs a small network fee.']) {
    assert.equal(wordNotPlain(sentence, 'en'), null, sentence);
  }
  for (const sentence of ['Varial senden onay ister.', 'Cüzdanında onayla.', 'Alım satım için asla kullanma.', 'Listeye bak.', 'Kullandığın cüzdan.']) {
    assert.equal(wordNotPlain(sentence, 'tr'), null, sentence);
  }
});

test('every word of the app’s own is used by a file, is in both languages, and keeps to plain words', () => {
  const own = Object.keys(MESSAGES.en).filter((key) => key.startsWith('watch.'));
  assert.ok(own.length > 40, 'the app’s own words were not found');
  const folder = new URL('../app/', import.meta.url);
  const source = readdirSync(folder)
    .filter((name) => /\.tsx?$/u.test(name))
    .map((name) => readFileSync(new URL(name, folder), 'utf8'))
    .join('\n');
  for (const key of own) {
    assert.ok(source.includes(`'${key}'`), `no file under app/ uses ${key}`);
    assert.equal(typeof MESSAGES.tr[key], 'string', `no Turkish words for ${key}`);
    if (!/^\{[a-z]+\}/u.test(MESSAGES.en[key])) assert.notEqual(MESSAGES.tr[key], MESSAGES.en[key], `${key} is the same in both languages`);
  }
  // What the app says in its own words, held to the store's rules for a Stellar app's words.
  for (const key of [...own, 'app.title', 'app.tagline']) {
    assert.equal(wordNotPlain(MESSAGES.en[key], 'en'), null, `en ${key}`);
    assert.equal(wordNotPlain(MESSAGES.tr[key], 'tr'), null, `tr ${key}`);
  }
  // The kit's starting words are gone from every language, so no language shows them above the app.
  for (const [locale, words] of Object.entries(MESSAGES)) {
    if (LANGUAGES.includes(locale)) continue;
    assert.equal(Object.hasOwn(words, 'app.title'), false, `${locale} still carries the starting title`);
    assert.equal(t('app.title', locale), MESSAGES.en['app.title']);
  }
});
