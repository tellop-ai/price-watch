'use client';

import { RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';

import { PricePanel } from './price-panel.tsx';
import { deskWatch } from './price-readings.ts';
import type { DeskWatch } from './price-readings.ts';
import { PriceRecords } from './price-records.tsx';
import { DESK_START, deskShown } from './price-view.ts';
import type { DeskState, ExampleShown } from './price-view.ts';
import { RecordAction } from './record-action.tsx';
import { SetupGuide } from './setup-guide.tsx';
import { WalletCard } from './wallet-card.tsx';
import type { WalletStart } from './wallet-card.tsx';

/**
 * The working part of the first page: the desk with the price now and the
 * chart, the stored records, the wallet card with "Record the price now", and,
 * while the contract is not published, what to do first.
 *
 * Three small parts, each with one job:
 *  - `deskShown` (`price-view.ts`) decides what shows for what the page knows;
 *  - `deskWatch` (`price-readings.ts`) decides when the network is asked;
 *  - {@link PriceDeskView} draws, and {@link PriceDesk} keeps the state.
 *
 * What is asked of the network, and when (AGENTS.md rule 3):
 *  - Before the contract is published, nothing: the example comes with the
 *    page, made on the server from fixed numbers.
 *  - Once it is published, the contract's two readings as the page loads (the
 *    price now and the stored records), once each.
 *  - After a record goes through, both readings again, once. Otherwise only
 *    when the person presses "Read again". Never on a timer.
 *    While a reading is underway "Read again" rests, and its mark turns to
 *    say why.
 * Every price comes through the app's own contract: no page asks the price
 * service itself.
 */

type DeskProps = {
  /** The published contract's address, or `null` before the person publishes it. */
  readonly contractId: string | null;
  /** The price service's address from the app's list of outside contracts, or `null` when the list cannot be read. */
  readonly serviceAddress: string | null;
  readonly locale: Locale;
  /** The example view, shown until the contract is published. */
  readonly example: ExampleShown;
};

/**
 * Draws the desk for `state`, and tells `watch` what the person pressed. It
 * keeps nothing itself, so a check can hand it any state and read what it
 * draws.
 */
export function PriceDeskView(
  props: DeskProps & {
    readonly state: DeskState;
    readonly watch: DeskWatch;
    /** For checks only: where the wallet card starts. */
    readonly walletStart?: WalletStart;
  },
) {
  const { contractId, locale, watch } = props;
  const shown = deskShown(contractId, props.state, props.example, locale);

  return (
    <section aria-label={t('watch.workLabel', locale)} className="watch-work">
      <PricePanel
        again={
          shown.again === 'none' ? null : (
            <Button disabled={shown.again === 'resting'} onClick={watch.again} size="sm" variant="outline">
              <RefreshCw
                aria-hidden="true"
                className={shown.again === 'resting' ? 'animate-spin motion-reduce:animate-none' : undefined}
                data-icon="inline-start"
              />
              {t('watch.readAgain', locale)}
            </Button>
          )
        }
        example={shown.example}
        locale={locale}
        price={shown.price}
        records={shown.records}
      />

      <div className="watch-side">
        {shown.guide === null ? null : (
          <SetupGuide cleared={shown.guide === 'cleared'} locale={locale} serviceAddress={props.serviceAddress} />
        )}
        <WalletCard
          action={(wallet) => (
            <RecordAction contractId={contractId} gate={shown.gate} locale={locale} onEnded={watch.recordEnded} wallet={wallet} />
          )}
          initial={props.walletStart}
          intro={t('watch.walletIntro', locale)}
          locale={locale}
          needsTestMoney={t('watch.needsTestMoney', locale)}
        />
      </div>

      {shown.rows === null ? null : <PriceRecords example={shown.example} locale={locale} rows={shown.rows} />}
    </section>
  );
}

/**
 * The desk with its state: it starts with both readings underway, lets
 * `deskWatch` read the contract as the page loads, and draws each change.
 */
export function PriceDesk(
  props: DeskProps & {
    /** For checks only: the state the desk and the wallet card start in. A page always starts as `DESK_START`. */
    readonly initial?: { readonly desk?: DeskState; readonly wallet?: WalletStart };
  },
) {
  const { contractId } = props;
  const [state, setState] = useState<DeskState>(props.initial?.desk ?? DESK_START);
  const watch = useMemo(() => deskWatch(contractId, setState), [contractId]);

  useEffect(() => {
    watch.start();
  }, [watch]);

  return (
    <PriceDeskView
      contractId={contractId}
      example={props.example}
      locale={props.locale}
      serviceAddress={props.serviceAddress}
      state={state}
      walletStart={props.initial?.wallet}
      watch={watch}
    />
  );
}
