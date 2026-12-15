import { Badge } from '@/components/ui/badge';

import { getLocale, t } from '../lib/i18n/index.js';
import { EXAMPLE_PRICE_NOW, EXAMPLE_RECORDS } from '../lib/price-watch/example-records.ts';
import { MOST_PRICE_RECORDS } from '../lib/stellar/price-log.ts';
import { loadContractRecord, loadOutsideContract } from '../lib/stellar/server.ts';

import { PriceDesk } from './price-desk.tsx';
import { exampleShown } from './price-view.ts';

/**
 * The first page, top to bottom: a slim status line (the test network, and
 * that the price is for learning), the name and one line on what the app is,
 * the working part (`price-desk.tsx`), then how it works in three steps with
 * what it shows about Stellar, and the foot.
 *
 * `data-tellop-app-marker` is what Tellop looks for to know that the page has
 * really drawn. Keep it on the outermost element of the first page.
 *
 * The server reads two files on every request and asks the network nothing:
 *  - the record of the app's own contract, `price-log`, which Tellop writes
 *    when the person publishes it. Until then the page shows the example;
 *  - the price service's address from the app's list of outside contracts. The
 *    page shows it for copying before the contract is published, because the
 *    person gives it to the contract as its one value.
 * Neither file is imported, and no address is written in the code. The example
 * is made here, on the server, so the browser draws exactly the same words.
 *
 * The look is `price-watch-look.css`, inside the `watch-page` class.
 */
export const dynamic = 'force-dynamic';

const STEPS = Object.freeze([
  { title: 'watch.stepOneTitle', words: 'watch.stepOneWords' },
  { title: 'watch.stepTwoTitle', words: 'watch.stepTwoWords' },
  { title: 'watch.stepThreeTitle', words: 'watch.stepThreeWords' },
]);

export default async function Page() {
  const locale = getLocale();
  const record = await loadContractRecord('price-log');
  const service = await loadOutsideContract('price-service');

  return (
    <main className="watch-page" data-tellop-app-marker="ok">
      <div className="watch-shell">
        <header className="watch-header">
          <div className="watch-status">
            <Badge variant="outline">{t('stellar.testNetwork', locale)}</Badge>
            <p className="watch-caution">{t('watch.learningOnly', locale)}</p>
          </div>
          <h1 className="watch-title">{t('app.title', locale)}</h1>
          <p className="watch-lead">{t('app.tagline', locale)}</p>
        </header>

        <PriceDesk
          contractId={record.published ? record.contractId : null}
          example={exampleShown(EXAMPLE_PRICE_NOW, EXAMPLE_RECORDS, locale)}
          locale={locale}
          serviceAddress={service.listed ? service.contractId : null}
        />

        <section aria-labelledby="how-title" className="watch-how">
          <div className="watch-how-head">
            <h2 id="how-title">{t('watch.howTitle', locale)}</h2>
            <p className="watch-intro">{t('watch.introStellar', locale)}</p>
          </div>
          <ol className="watch-steps">
            {STEPS.map((step) => (
              <li key={step.title}>
                <h3>{t(step.title, locale)}</h3>
                <p>{t(step.words, locale, { most: String(MOST_PRICE_RECORDS) })}</p>
              </li>
            ))}
          </ol>
        </section>

        <p className="watch-foot">{t('stellar.testMoneyApp', locale)}</p>
      </div>
    </main>
  );
}
