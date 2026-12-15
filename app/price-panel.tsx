import type { ReactNode } from 'react';

import { Badge } from '@/components/ui/badge';
import { Spinner } from '@/components/ui/spinner';

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';

import { FaultMark } from './fault-mark.tsx';
import { PriceChart } from './price-chart.tsx';
import type { PriceShown, RecordsShown } from './price-view.ts';

/**
 * The desk: the price now as one large figure with its day and time, and
 * under it the stored records as a chart. It draws what it is handed and finds
 * nothing out itself (`price-desk.tsx` reads the contract; `price-view.ts`
 * decides the words).
 *
 * It always says that the price is a test-network price for learning. Before
 * the contract is published it shows the example, marked as one.
 *
 * The small mark beside the title follows what the desk shows (`data-desk`,
 * drawn in `price-watch-look.css`): open for the example, filled for a real
 * price, pulsing while the price is read, grey when there is no price. Where
 * there is no figure, a row of dashes holds its place, so the desk keeps its
 * shape in every state. A fault's words start with the fault mark.
 */
export function PricePanel(props: {
  readonly locale: Locale;
  /** Whether the numbers are the fixed example, shown before the contract is published. */
  readonly example: boolean;
  readonly price: PriceShown;
  readonly records: RecordsShown;
  /** The "Read again" button, or `null` where reading again has no use. */
  readonly again: ReactNode;
}) {
  const { locale, price, records } = props;
  return (
    <section aria-labelledby="desk-title" className="desk" data-desk={props.example ? 'example' : price.kind}>
      <header className="desk-head">
        <h2 className="desk-title" id="desk-title">
          <span aria-hidden="true" className="desk-dot" />
          {t('watch.nowTitle', locale)}
        </h2>
        {props.example ? <Badge>{t('watch.exampleBadge', locale)}</Badge> : props.again}
      </header>

      <div className="desk-readout">
        {price.kind === 'price' ? (
          <>
            <p className="desk-figure-now">
              <span className="desk-number">{price.text}</span>
              <span className="desk-unit">{t('watch.priceUnit', locale)}</span>
            </p>
            <p className="desk-when">{t('watch.pricedAt', locale, { when: price.when })}</p>
          </>
        ) : (
          <span aria-hidden="true" className="desk-blank" />
        )}

        {price.kind === 'reading' ? (
          <p className="desk-quiet flex items-center gap-2" role="status">
            <Spinner aria-hidden="true" aria-label={undefined} className="motion-reduce:animate-none" role={undefined} />
            {t('watch.nowReading', locale)}
          </p>
        ) : null}

        {price.kind === 'problem' ? (
          <p className="desk-problem" role="status">
            <FaultMark />
            {price.words}
          </p>
        ) : null}

        <p className="desk-caution">{t('watch.learningOnly', locale)}</p>
      </div>

      {records.kind === 'quiet' ? null : (
        <div className="desk-records">
          <h3 className="desk-subtitle">{t('watch.chartTitle', locale)}</h3>
          {records.kind === 'reading' ? (
            <p className="desk-empty" role="status">
              <Spinner aria-hidden="true" aria-label={undefined} className="motion-reduce:animate-none" role={undefined} />
              {t('watch.recordsReading', locale)}
            </p>
          ) : null}
          {records.kind === 'none' ? (
            <p className="desk-empty">
              {t('watch.noRecords', locale)}
              {records.invite ? ` ${t('watch.noRecordsInvite', locale)}` : null}
            </p>
          ) : null}
          {records.kind === 'problem' ? (
            <p className="desk-problem" role="status">
              <FaultMark />
              {records.words}
            </p>
          ) : null}
          {records.kind === 'records' ? <PriceChart locale={locale} points={records.points} /> : null}
        </div>
      )}

      {props.example ? <p className="desk-note">{t('watch.exampleNote', locale)}</p> : null}
    </section>
  );
}
