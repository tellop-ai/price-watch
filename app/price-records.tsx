import { Badge } from '@/components/ui/badge';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';
import { insideTellopPreview } from '../lib/stellar/freighter.ts';
import { explorerAccountUrl, explorerContractUrl } from '../lib/stellar/network.ts';
import { MOST_PRICE_RECORDS } from '../lib/stellar/price-log.ts';

import type { RecordRow } from './price-view.ts';

/**
 * Where "who recorded" links to: the page of that wallet, or of that contract,
 * on Stellar Expert. `null` means no link: an example line has no address, and
 * inside Tellop's preview no link can open. A page asks where it is; a check
 * may say (`insidePreview`).
 */
export function recordedByLink(whole: string | null, insidePreview: boolean = insideTellopPreview()): string | null {
  if (whole === null || insidePreview) return null;
  return explorerAccountUrl(whole) ?? explorerContractUrl(whole);
}

/**
 * Who recorded a price, shortened for reading. Outside Tellop's preview it is
 * a link to that wallet's page on Stellar Expert, where the whole address can
 * be read and copied with a keyboard or on a touch screen. Inside the preview,
 * and for an example line, it is words only.
 */
function RecordedBy(props: { readonly row: RecordRow; readonly locale: Locale; readonly insidePreview?: boolean }) {
  const { row, locale } = props;
  const whole = row.byWhole;
  const link = recordedByLink(whole, props.insidePreview);
  if (whole === null || link === null) return <span title={whole ?? undefined}>{row.by}</span>;
  return (
    <a
      aria-label={`${row.by}: ${t('wallet.seeOnExplorer', locale)}`}
      className="underline underline-offset-4"
      href={link}
      rel="noopener noreferrer"
      target="_blank"
      title={whole}
    >
      {row.by}
    </a>
  );
}

/**
 * The stored records as a list, the newest first: each price, when the price
 * service set it, when it was recorded and which wallet recorded it. It draws
 * the lines it is handed (`price-view.ts` decides the words), and it is drawn
 * only when there are records: the desk says so when there are none.
 *
 * Above the lines, a tally shows how many of the places the contract keeps
 * hold a record: one small cell for each place, filled (`on`) for each line.
 *
 * On a narrow screen each line stacks (`price-watch-look.css`). The heading
 * line is out of sight there, so every cell carries its column's name in
 * `data-label` and shows it before its value.
 */
export function PriceRecords(props: {
  readonly locale: Locale;
  /** Whether the lines are the fixed example, shown before the contract is published. */
  readonly example: boolean;
  /** The newest first. */
  readonly rows: readonly RecordRow[];
  /** For checks only: draw the list as inside Tellop's preview, or as outside it. A page asks where it is. */
  readonly insidePreview?: boolean;
}) {
  const { locale } = props;
  const held = Math.min(props.rows.length, MOST_PRICE_RECORDS);
  return (
    <Card className="watch-slip watch-records">
      <CardHeader>
        <CardTitle>
          <h2>{t('watch.recordsTitle', locale)}</h2>
        </CardTitle>
        <CardDescription>{t('watch.recordsNote', locale, { most: String(MOST_PRICE_RECORDS) })}</CardDescription>
        {props.example ? (
          <CardAction>
            <Badge variant="secondary">{t('watch.exampleBadge', locale)}</Badge>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="watch-tally">
          <span aria-hidden="true" className="watch-tally-cells">
            {Array.from({ length: MOST_PRICE_RECORDS }, (_, at) => (
              <span className={at < held ? 'on' : undefined} key={at} />
            ))}
          </span>
          <span className="watch-tally-words">
            {t('watch.recordsHeld', locale, { count: String(held), most: String(MOST_PRICE_RECORDS) })}
          </span>
        </p>
        <Table className="watch-table">
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('watch.colPrice', locale)}</TableHead>
              <TableHead scope="col">{t('watch.colPricedAt', locale)}</TableHead>
              <TableHead scope="col">{t('watch.colRecordedAt', locale)}</TableHead>
              <TableHead scope="col">{t('watch.colRecordedBy', locale)}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {props.rows.map((row) => (
              <TableRow key={row.key}>
                <TableCell className="watch-number" data-label={t('watch.colPrice', locale)}>
                  {row.price}
                </TableCell>
                <TableCell data-label={t('watch.colPricedAt', locale)}>{row.pricedAt}</TableCell>
                <TableCell data-label={t('watch.colRecordedAt', locale)}>{row.recordedAt}</TableCell>
                <TableCell className="watch-by" data-label={t('watch.colRecordedBy', locale)}>
                  <RecordedBy insidePreview={props.insidePreview} locale={locale} row={row} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
