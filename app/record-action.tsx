'use client';

import { useState } from 'react';

import { Check } from 'lucide-react';

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';
import { recordPrice } from '../lib/stellar/price-log.ts';
import type { RecordChange } from '../lib/stellar/price-log.ts';

import { FaultMark } from './fault-mark.tsx';
import { recordOutcome } from './price-view.ts';
import type { RecordGate, RecordOutcome } from './price-view.ts';
import { ExplorerLink, WaitButton, useWait } from './wallet-card.tsx';
import type { ConnectedWallet } from './wallet-card.tsx';
import type { ChangeWatch } from './wallet-wait.ts';

/**
 * How a press ended, as words: a recorded price reads plainly, with the look's
 * check mark; a fault is an alert, with the fault mark. The second line and the
 * Stellar Expert link sit under the words, on the words' own edge.
 */
export function RecordOutcomeLine({ outcome, locale }: { readonly outcome: RecordOutcome | null; readonly locale: Locale }) {
  if (outcome === null) return null;
  return (
    <div className={outcome.look === 'problem' ? 'watch-outcome watch-outcome-fault' : 'watch-outcome'}>
      {outcome.look === 'done' ? <Check aria-hidden="true" className="watch-outcome-mark" /> : null}
      {outcome.look === 'problem' ? <FaultMark /> : null}
      <div className="watch-outcome-words">
        <p role={outcome.look === 'problem' ? 'alert' : 'status'}>{outcome.words}</p>
        {outcome.more === null ? null : <p className="watch-outcome-more">{outcome.more}</p>}
        <ExplorerLink hash={outcome.hash} locale={locale} />
      </div>
    </div>
  );
}

/** Everything one press of "Record the price now" needs; see {@link pressRecord}. */
export type RecordPress = {
  readonly locale: Locale;
  /** The published contract's address, or `null` before it is published. */
  readonly contractId: string | null;
  readonly wallet: ConnectedWallet;
  /** Runs the record with its steps shown on the button (`useWait`). */
  readonly run: ChangeWatch['run'];
  /** Shows how the press ended, or nothing while a new press is underway. */
  readonly show: (outcome: RecordOutcome | null) => void;
  /** The press ended, well or not: the desk reads again after a record that went through. */
  readonly onEnded: (change: RecordChange) => void;
  /** For checks only: the record itself, in place of the app's call to its contract. */
  readonly record?: typeof recordPrice;
};

/**
 * One press of "Record the price now", from the press to its end: the wallet
 * approves, the record is sent, the outcome shows, and the desk is told. Only
 * a record that went through changed the wallet's test XLM (the fee), so only
 * then is the balance read again. Plain code, so that a check can run it.
 */
export async function pressRecord(press: RecordPress): Promise<void> {
  const { contractId, wallet } = press;
  if (contractId === null || wallet.busy) return;
  const record = press.record ?? recordPrice;
  press.show(null);
  const change = await press.run((onStage) => record(contractId, wallet.address, onStage), wallet.onBusy);
  press.show(recordOutcome(change, press.locale));
  press.onEnded(change);
  if (change.ok) wallet.onChanged();
}

/**
 * "Record the price now", for a connected wallet that holds test XLM: the
 * wallet approves, the app's contract asks the price service and stores the
 * price. Drawn inside the wallet card.
 *
 * The button is drawn only while a record can go ahead (`gate`, from
 * `price-view.ts`); otherwise a line says what it waits for, or why it rests.
 * The three steps of a record show on the button, as on every wallet button
 * of the kit.
 */
export function RecordAction(props: {
  readonly locale: Locale;
  /** The published contract's address, or `null` before it is published. */
  readonly contractId: string | null;
  readonly gate: RecordGate;
  readonly wallet: ConnectedWallet;
  /** A press ended, well or not (`deskWatch` reads again after a record that went through). */
  readonly onEnded: (change: RecordChange) => void;
}) {
  const { locale, contractId, gate, wallet } = props;
  const [outcome, setOutcome] = useState<RecordOutcome | null>(null);
  const { wait, run } = useWait();

  return (
    <div className="watch-record flex flex-col items-start gap-3">
      <h3 className="watch-record-title">{t('watch.recordTitle', locale)}</h3>
      {gate === 'not-published' ? <p className="m-0 text-sm">{t('watch.recordWaitsPublish', locale)}</p> : null}
      {gate === 'reading' ? (
        <p className="m-0 text-sm text-muted-foreground" role="status">
          {t('watch.nowReading', locale)}
        </p>
      ) : null}
      {gate === 'no-price' ? <p className="m-0 text-sm">{t('watch.recordWaitsPrice', locale)}</p> : null}
      {gate === 'open' ? (
        <>
          <p className="m-0 text-sm text-muted-foreground">{t('watch.recordExplain', locale)}</p>
          <WaitButton
            busy={wallet.busy}
            locale={locale}
            onClick={() => void pressRecord({ locale, contractId, wallet, run, show: setOutcome, onEnded: props.onEnded })}
            wait={wait}
          >
            {t('watch.recordAction', locale)}
          </WaitButton>
        </>
      ) : null}
      <RecordOutcomeLine locale={locale} outcome={outcome} />
      {gate === 'archived' ? <p className="m-0 text-sm">{t('watch.recordArchived', locale)}</p> : null}
    </div>
  );
}
