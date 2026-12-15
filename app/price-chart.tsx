'use client';

import { useId } from 'react';
import { Area, AreaChart, CartesianGrid, ReferenceDot, XAxis, YAxis } from 'recharts';

import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import type { ChartConfig } from '@/components/ui/chart';

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';

import { axisText, chartAxis } from './price-view.ts';
import type { ChartPoint } from './price-view.ts';

/**
 * The stored records as a small chart: one mark for each record, the oldest on
 * the left, drawn with the kit's chart piece on the desk (the look's side
 * surface, so its one colour is that surface's own mark, `--sidebar-primary`).
 * The marks are joined by straight lines: a curve would draw prices between
 * two records that nobody recorded. A ring is drawn around the newest mark.
 *
 * The chart piece draws in the browser only: on the server it draws its frame,
 * and the marks come once the page runs.
 *
 * Each axis names its unit in words beside the chart (rule 6d): the price axis
 * is US dollars for 1 XLM, the other is when each record was made. Under the
 * chart, the first and the last mark's day and time are written out, with the
 * year. The list under the chart says the same in words, for someone who
 * cannot see the chart.
 *
 * The price axis and the values written on it are decided in `price-view.ts`
 * (`chartAxis`), not by the chart piece, so that the axis never writes one
 * number twice.
 *
 * The box under the pointer (`desk-tip`) is the look's popover pair: without
 * it, it would take the desk's pale words onto the kit's pale box.
 */

/** The figure's one setting, fixed here: its name and its colour are never typed, stored or fetched. */
const SERIES = 'price';
const SERIES_COLOUR = 'var(--sidebar-primary)';

/** The mark under the pointer, read from what Recharts hands the tooltip. */
function pointOf(item: { readonly payload?: unknown } | undefined): ChartPoint | null {
  const point = item?.payload;
  if (typeof point !== 'object' || point === null) return null;
  const { when, words } = point as Partial<ChartPoint>;
  return typeof when === 'string' && typeof words === 'string' ? (point as ChartPoint) : null;
}

export function PriceChart({ points, locale }: { readonly points: readonly ChartPoint[]; readonly locale: Locale }) {
  const fillId = `price-fill-${useId().replace(/[^A-Za-z0-9-]/gu, '')}`;
  const config: ChartConfig = { [SERIES]: { label: t('watch.priceUnit', locale), color: SERIES_COLOUR } };
  const first = points[0];
  const last = points[points.length - 1];
  if (first === undefined || last === undefined) return null;
  const axis = chartAxis(points);

  return (
    <figure className="desk-figure">
      <figcaption className="desk-axis">{t('watch.priceUnit', locale)}</figcaption>
      <ChartContainer aria-label={t('watch.chartWords', locale)} className="desk-chart" config={config} role="img">
        <AreaChart accessibilityLayer={false} data={[...points]} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
          <defs>
            <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={`var(--color-${SERIES})`} stopOpacity={0.2} />
              <stop offset="100%" stopColor={`var(--color-${SERIES})`} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="2 4" vertical={false} />
          <XAxis dataKey="at" hide padding={{ left: 12, right: 12 }} />
          <YAxis
            axisLine={false}
            domain={[axis.low, axis.high]}
            tickFormatter={(value: number) => axisText(value, locale)}
            tickLine={false}
            tickMargin={6}
            ticks={[...axis.values]}
            width={80}
          />
          <ChartTooltip
            content={
              <ChartTooltipContent
                className="desk-tip"
                formatter={(_value, _name, item) => <span>{pointOf(item)?.words ?? ''}</span>}
                hideIndicator
                labelFormatter={(_value, payload) => pointOf(payload[0])?.when ?? ''}
              />
            }
            cursor={false}
          />
          <Area
            activeDot={{ r: 5 }}
            dataKey={SERIES}
            dot={{ r: 3, fill: `var(--color-${SERIES})`, strokeWidth: 0 }}
            fill={`url(#${fillId})`}
            isAnimationActive={false}
            stroke={`var(--color-${SERIES})`}
            strokeWidth={2}
            type="linear"
          />
          <ReferenceDot fill="none" r={7} stroke={`var(--color-${SERIES})`} strokeWidth={1.5} x={last.at} y={last.price} />
        </AreaChart>
      </ChartContainer>
      <div className="desk-ends">
        <span>{first.when}</span>
        {last.at === first.at ? null : <span>{last.when}</span>}
      </div>
      <p className="desk-axis desk-axis-time">{t('watch.chartTimeAxis', locale)}</p>
    </figure>
  );
}
