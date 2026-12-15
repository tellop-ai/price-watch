/**
 * What `table.jsx` takes, for screens written in TypeScript, for only what
 * they use: each part is its own HTML element with every property optional.
 * It describes the piece and changes nothing in it.
 */

import type { ComponentProps, JSX } from 'react';

export declare function Table(props: ComponentProps<'table'>): JSX.Element;
export declare function TableHeader(props: ComponentProps<'thead'>): JSX.Element;
export declare function TableBody(props: ComponentProps<'tbody'>): JSX.Element;
export declare function TableRow(props: ComponentProps<'tr'>): JSX.Element;
export declare function TableHead(props: ComponentProps<'th'>): JSX.Element;
export declare function TableCell(props: ComponentProps<'td'>): JSX.Element;
export declare function TableCaption(props: ComponentProps<'caption'>): JSX.Element;
