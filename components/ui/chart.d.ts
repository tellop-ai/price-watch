/**
 * What `chart.jsx` takes, for screens written in TypeScript, for only what
 * they use: the container that colours a figure by its settings, and the
 * tooltip with its content. It describes the piece and changes nothing in it.
 */

import type { ComponentProps, JSX, ReactElement, ReactNode } from 'react';
import type { Tooltip } from 'recharts';

/** One setting of a figure: its words and its colour, a name of the look such as `var(--chart-1)`. */
export type ChartSetting = { readonly label?: ReactNode; readonly color?: string };

/** A figure's settings by name: letters, digits, `-` and `_`, fixed in the code. */
export type ChartConfig = Readonly<Record<string, ChartSetting>>;

export declare function ChartContainer(
  props: Omit<ComponentProps<'div'>, 'children'> & {
    readonly config: ChartConfig;
    /** The figure itself: one Recharts chart. */
    readonly children: ReactElement;
    /** The size the figure is drawn at before the browser has measured it. */
    readonly initialDimension?: { readonly width: number; readonly height: number };
  },
): JSX.Element;

export declare const ChartTooltip: typeof Tooltip;

/** One mark under the pointer, as Recharts hands it over. */
export type ChartTooltipItem = { readonly payload?: unknown };

export declare function ChartTooltipContent(props: {
  readonly className?: string;
  readonly hideLabel?: boolean;
  readonly hideIndicator?: boolean;
  readonly indicator?: 'dot' | 'line' | 'dashed';
  /** The line above the values. */
  readonly labelFormatter?: (value: unknown, payload: readonly ChartTooltipItem[]) => ReactNode;
  /** One value's line, drawn in place of the piece's own. */
  readonly formatter?: (value: unknown, name: unknown, item: ChartTooltipItem, index: number, payload: unknown) => ReactNode;
}): JSX.Element | null;
