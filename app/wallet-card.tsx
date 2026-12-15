'use client';

import { Check } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';

import { formatDecimal } from '../lib/format.js';
import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';
import { connectWallet, freighterStatus, insideTellopPreview } from '../lib/stellar/freighter.ts';
import type { ConnectResult } from '../lib/stellar/freighter.ts';
import { fundWithTestMoney } from '../lib/stellar/friendbot.ts';
import { loadBalances } from '../lib/stellar/horizon.ts';
import { balanceToStroops, explorerTxUrl, formatTestMoney } from '../lib/stellar/network.ts';
import type { StellarProblem } from '../lib/stellar/network.ts';

import { FaultMark } from './fault-mark.tsx';
import { shortAddress } from './price-text.ts';
import { problemWords } from './stellar-problems.ts';
import { waitView, watchChanges } from './wallet-wait.ts';
import type { ChangeWait } from './wallet-wait.ts';

/**
 * The app's one wallet card: the kit's own card, with its form for sending
 * test XLM taken out and one place put in, `action`, where the page draws what
 * a connected wallet can do here ("Record the price now").
 *
 * The card finds things out ({@link WalletCard}) and draws them
 * ({@link WalletCardView}): Varial (the wallet once called Freighter), the
 * network it is set to, and its test XLM, which every change needs for the
 * network's small fee.
 *
 * The rules it keeps:
 *  - Inside Tellop's preview no wallet can run, so the card only says how to
 *    open the app in a browser, and draws no button to connect.
 *  - A browser without Varial gets words and a resting connect button.
 *  - A wallet on another network is asked to switch to the test network.
 *  - A wallet with no test XLM gets the free test XLM button first; `action`
 *    is drawn only for a wallet that can pay the fee.
 *  - As the page loads, the one wallet call is `freighterStatus()`; the
 *    balance waits until the person connects.
 *
 * A connected wallet's address and test XLM show on a small graphite readout
 * (`watch-readout`), like the desk's figures. A condition that is not a fault
 * (the preview, another network) is a cyan-marked notice (`watch-notice`). A
 * fault's words start with the fault mark (`watch-fault`), and free test XLM
 * that arrived gets the same check mark as a record that went through.
 */

const VARIAL_SITE = 'https://varialwallet.com/';

/** The person's wallet, as far as the page has found out. */
export type WalletState =
  | { readonly kind: 'checking' }
  | { readonly kind: 'preview' }
  | { readonly kind: 'missing' }
  | { readonly kind: 'ready'; readonly problem: StellarProblem | null }
  | { readonly kind: 'connecting' }
  | { readonly kind: 'wrong-network'; readonly address: string; readonly busy: boolean }
  | { readonly kind: 'connected'; readonly address: string };

/** The connected wallet's test XLM. */
export type BalanceState =
  | { readonly kind: 'reading' }
  | { readonly kind: 'not-funded' }
  | { readonly kind: 'funded'; readonly testMoney: string }
  | { readonly kind: 'problem'; readonly reason: StellarProblem };

/** How getting free test XLM ended. */
export type FundingOutcome = { readonly hash: string | null; readonly words: string };

/** What `action` is handed: a wallet connected on the test network that holds test XLM. */
export type ConnectedWallet = {
  readonly address: string;
  /** Whether a wallet button on the card is working, so that every other one rests. */
  readonly busy: boolean;
  readonly onBusy: (busy: boolean) => void;
  /** The wallet's test XLM changed (a fee was paid): read it again, once. */
  readonly onChanged: () => void;
};

function afterConnect(answer: ConnectResult): WalletState {
  if (answer.ok) return { kind: 'connected', address: answer.address };
  if (answer.reason === 'wrong-network') return { kind: 'wrong-network', address: answer.address, busy: false };
  if (answer.reason === 'wallet-missing') return { kind: 'missing' };
  if (answer.reason === 'open-in-browser') return { kind: 'preview' };
  return { kind: 'ready', problem: answer.reason };
}

/**
 * Where the wallet stands as the card arrives on the page. Inside Tellop's
 * preview no wallet can run, so nothing is asked: the card says how to open
 * the app in a browser. Anywhere else, Varial is asked one thing only, whether
 * it is there (`freighterStatus`). Plain code, so that a check can run it; a
 * page asks where it is, and a check may say (`insidePreview`).
 */
export async function findWallet(insidePreview: boolean = insideTellopPreview()): Promise<WalletState> {
  if (insidePreview) return { kind: 'preview' };
  const status = await freighterStatus();
  return status.available ? { kind: 'ready', problem: null } : { kind: 'missing' };
}

/** Where the card starts. A page always starts by looking for the wallet; a check may start it anywhere. */
export type WalletStart = { readonly wallet: WalletState; readonly balance: BalanceState };

function testMoneyWords(amount: string, locale: Locale): string {
  const stroops = balanceToStroops(amount);
  const readable = stroops === null ? amount : formatDecimal(formatTestMoney(stroops), locale);
  return t('stellar.testMoney', locale, { amount: readable });
}

/** One button's wait (`wallet-wait.ts`): followed while the button is on the page, ended however its work ends. */
export function useWait() {
  const [wait, setWait] = useState<ChangeWait | null>(null);
  const [watch] = useState(() => watchChanges(setWait));
  useEffect(() => {
    watch.start();
    return watch.stop;
  }, [watch]);
  return { wait, run: watch.run };
}

/**
 * A wallet button: its own words at rest; while it works, a working mark and
 * its busy words instead, and under it the lines about Varial.
 */
export function WaitButton(props: {
  readonly wait: ChangeWait | null;
  readonly locale: Locale;
  readonly busy: boolean;
  readonly variant?: 'outline';
  readonly onClick?: () => void;
  readonly children: ReactNode;
}) {
  const view = waitView(props.wait, props.locale);
  return (
    <div className="flex flex-col items-start">
      <Button disabled={props.busy} onClick={props.onClick} variant={props.variant}>
        {view.working ? (
          <Spinner
            aria-hidden="true"
            aria-label={undefined}
            className="motion-reduce:animate-none"
            data-icon="inline-start"
            role={undefined}
          />
        ) : null}
        {view.step ?? props.children}
      </Button>
      <div aria-atomic="false" role="status">
        {view.lines.map((line) => (
          <p className="m-0 mt-2 text-sm text-muted-foreground" key={line}>
            {line}
          </p>
        ))}
      </div>
    </div>
  );
}

/** A link to Stellar Expert for `hash`, drawn only outside Tellop's preview. */
export function ExplorerLink({ hash, locale }: { readonly hash: string | null; readonly locale: Locale }) {
  const link = hash !== null && !insideTellopPreview() ? explorerTxUrl(hash) : null;
  if (link === null) return null;
  return (
    <a className="text-sm underline underline-offset-4" href={link} rel="noopener noreferrer" target="_blank">
      {t('wallet.seeOnExplorer', locale)}
    </a>
  );
}

/** Everything the card draws, decided by what it is handed: no state of its own. */
export function WalletCardView(props: {
  readonly locale: Locale;
  /** What connecting is for in this app, under the card's title. */
  readonly intro: string;
  readonly wallet: WalletState;
  readonly balance: BalanceState;
  readonly busy: boolean;
  readonly connectWait: ChangeWait | null;
  readonly fundingWait: ChangeWait | null;
  readonly fundingProblem: StellarProblem | null;
  readonly fundingOutcome: FundingOutcome | null;
  /** Why a wallet with no test XLM needs some here, above the free test XLM button. */
  readonly needsTestMoney: string;
  readonly onConnect: () => void;
  readonly onGetTestMoney: (address: string) => void;
  readonly onReadBalance: (address: string) => void;
  /** What a connected wallet with test XLM can do here. */
  readonly action: ReactNode;
}) {
  const { locale, wallet, balance } = props;
  return (
    <Card className="watch-slip watch-wallet" data-stellar-wallet-panel="">
      <CardHeader>
        <CardTitle>
          <h2>{t('wallet.title', locale)}</h2>
        </CardTitle>
        <CardDescription>{props.intro}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {wallet.kind === 'checking' ? (
          <p className="m-0 flex items-center gap-2 text-muted-foreground" role="status">
            <Spinner aria-hidden="true" aria-label={undefined} className="motion-reduce:animate-none" role={undefined} />
            {t('wallet.checking', locale)}
          </p>
        ) : null}

        {wallet.kind === 'preview' ? <p className="watch-notice">{problemWords('open-in-browser', locale)}</p> : null}

        {wallet.kind === 'missing' ? (
          <div className="flex flex-col items-start gap-3">
            <p className="m-0">{problemWords('wallet-missing', locale)}</p>
            <div className="flex flex-wrap items-center gap-4">
              <Button disabled>{t('wallet.connect', locale)}</Button>
              <a className="text-sm underline underline-offset-4" href={VARIAL_SITE} rel="noopener noreferrer" target="_blank">
                {t('wallet.getFreighter', locale)}
              </a>
            </div>
          </div>
        ) : null}

        {wallet.kind === 'ready' || wallet.kind === 'connecting' ? (
          <div className="flex flex-col items-start gap-3">
            {wallet.kind === 'ready' && wallet.problem !== null ? (
              <p className="watch-fault" role="alert">
                <FaultMark />
                {problemWords(wallet.problem, locale)}
              </p>
            ) : null}
            <WaitButton busy={wallet.kind === 'connecting'} locale={locale} onClick={props.onConnect} wait={props.connectWait}>
              {t('wallet.connect', locale)}
            </WaitButton>
          </div>
        ) : null}

        {wallet.kind === 'wrong-network' ? (
          <div className="flex flex-col items-start gap-3">
            <dl className="watch-readout">
              <dt>{t('wallet.address', locale)}</dt>
              <dd className="watch-readout-address" title={wallet.address}>
                {shortAddress(wallet.address)}
              </dd>
            </dl>
            <p className="watch-notice" role="alert">
              {t('wallet.wrongNetwork', locale)}
            </p>
            <WaitButton busy={wallet.busy} locale={locale} onClick={props.onConnect} variant="outline" wait={props.connectWait}>
              {t('wallet.checkAgain', locale)}
            </WaitButton>
          </div>
        ) : null}

        {wallet.kind === 'connected' ? (
          <>
            <dl className="watch-readout">
              <dt>{t('wallet.address', locale)}</dt>
              <dd className="watch-readout-address" title={wallet.address}>
                {shortAddress(wallet.address)}
              </dd>
              <dt>{t('wallet.balance', locale)}</dt>
              <dd>
                {balance.kind === 'funded' ? testMoneyWords(balance.testMoney, locale) : null}
                {balance.kind === 'not-funded' ? testMoneyWords('0', locale) : null}
                {balance.kind === 'reading' ? (
                  <span className="watch-readout-quiet" role="status">
                    {t('wallet.balanceReading', locale)}
                  </span>
                ) : null}
              </dd>
            </dl>

            {props.fundingOutcome === null ? null : (
              <div className="watch-outcome">
                <Check aria-hidden="true" className="watch-outcome-mark" />
                <div className="watch-outcome-words">
                  <p role="status">{props.fundingOutcome.words}</p>
                  <ExplorerLink hash={props.fundingOutcome.hash} locale={locale} />
                </div>
              </div>
            )}

            {balance.kind === 'not-funded' ? (
              <div className="flex flex-col items-start gap-3">
                <p className="m-0 text-sm">{props.needsTestMoney}</p>
                {props.fundingProblem === null ? null : (
                  <p className="watch-fault" role="alert">
                    <FaultMark />
                    {problemWords(props.fundingProblem, locale)}
                  </p>
                )}
                <WaitButton
                  busy={props.busy}
                  locale={locale}
                  onClick={() => props.onGetTestMoney(wallet.address)}
                  wait={props.fundingWait}
                >
                  {t('wallet.getTestMoney', locale)}
                </WaitButton>
              </div>
            ) : null}

            {balance.kind === 'problem' ? (
              <div className="flex flex-col items-start gap-3">
                <p className="watch-fault" role="alert">
                  <FaultMark />
                  {problemWords(balance.reason, locale)}
                </p>
                <Button onClick={() => props.onReadBalance(wallet.address)} variant="outline">
                  {t('wallet.tryAgain', locale)}
                </Button>
              </div>
            ) : null}

            {balance.kind === 'funded' ? props.action : null}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** The wallet card with its own state: it looks for Varial, connects it, reads its test XLM and gets free test XLM. */
export function WalletCard(props: {
  readonly locale: Locale;
  readonly intro: string;
  readonly needsTestMoney: string;
  /** What a connected wallet with test XLM can do here. */
  readonly action: (wallet: ConnectedWallet) => ReactNode;
  /** For checks only: where the card starts. */
  readonly initial?: WalletStart;
}) {
  const { locale } = props;
  const [wallet, setWallet] = useState<WalletState>(props.initial?.wallet ?? { kind: 'checking' });
  const [balance, setBalance] = useState<BalanceState>(props.initial?.balance ?? { kind: 'reading' });
  const [fundingProblem, setFundingProblem] = useState<StellarProblem | null>(null);
  const [fundingOutcome, setFundingOutcome] = useState<FundingOutcome | null>(null);
  const [busy, setBusy] = useState(false);
  const connectWait = useWait();
  const fundingWait = useWait();
  const balanceTurn = useRef(0);

  useEffect(() => {
    let wanted = true;
    void findWallet().then((found) => {
      if (wanted) setWallet(found);
    });
    return () => {
      wanted = false;
    };
  }, []);

  const readBalance = useCallback((address: string, keep: boolean) => {
    balanceTurn.current += 1;
    const turn = balanceTurn.current;
    if (!keep) setBalance({ kind: 'reading' });
    void loadBalances(address).then((answer) => {
      if (turn !== balanceTurn.current) return;
      if (!answer.ok) setBalance({ kind: 'problem', reason: answer.reason });
      else setBalance(answer.state === 'funded' ? { kind: 'funded', testMoney: answer.testMoney } : { kind: 'not-funded' });
    });
  }, []);

  const connect = async () => {
    setWallet(wallet.kind === 'wrong-network' ? { ...wallet, busy: true } : { kind: 'connecting' });
    const answer = await connectWait.run((onStage) => {
      onStage('connecting');
      return connectWallet();
    });
    const next = afterConnect(answer);
    setWallet(next);
    if (next.kind === 'connected') readBalance(next.address, false);
  };

  const getTestMoney = async (address: string) => {
    setFundingProblem(null);
    const answer = await fundingWait.run((onStage) => {
      onStage('funding');
      return fundWithTestMoney(address);
    }, setBusy);
    setFundingProblem(answer.ok ? null : answer.reason);
    if (!answer.ok) return;
    if (answer.state === 'funded') setFundingOutcome({ hash: answer.hash, words: t('wallet.funded', locale) });
    readBalance(address, true);
  };

  const action =
    wallet.kind === 'connected' && balance.kind === 'funded'
      ? props.action({ address: wallet.address, busy, onBusy: setBusy, onChanged: () => readBalance(wallet.address, true) })
      : null;

  return (
    <WalletCardView
      action={action}
      balance={balance}
      busy={busy}
      connectWait={connectWait.wait}
      fundingOutcome={fundingOutcome}
      fundingProblem={fundingProblem}
      fundingWait={fundingWait.wait}
      intro={props.intro}
      locale={locale}
      needsTestMoney={props.needsTestMoney}
      onConnect={() => void connect()}
      onGetTestMoney={(address) => void getTestMoney(address)}
      onReadBalance={(address) => readBalance(address, false)}
      wallet={wallet}
    />
  );
}
