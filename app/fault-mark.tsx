import { TriangleAlert } from 'lucide-react';

/**
 * The mark before a fault's words, on the desk and on a slip: a small warning
 * triangle. It lets a person tell a fault from a plain notice by its shape,
 * not by its colour alone. It says nothing itself (the words beside it do), so
 * a screen reader skips it.
 *
 * It takes the colour of the words it stands before (`price-watch-look.css`).
 */
export function FaultMark() {
  return <TriangleAlert aria-hidden="true" className="watch-fault-mark" />;
}
