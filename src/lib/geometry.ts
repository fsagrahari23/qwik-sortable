/**
 * Pure layout maths, along one axis. "Others" are the items of a list without the dragged one, at
 * the positions they had when the drag started.
 */
export interface Span {
  start: number;
  end: number;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const middle = (span: Span) => (span.start + span.end) / 2;

/**
 * Index at which the dragged span would land. `from` is the dragged item's original index, or -1
 * when it comes from another list.
 */
export function indexAt(others: Span[], dragged: Span, from: number): number {
  if (from < 0) {
    return others.filter((span) => middle(span) < middle(dragged)).length;
  }
  let index = 0;
  for (let i = 0; i < others.length; i++) {
    // An item swaps once the dragged item's leading edge crosses its middle.
    const edge = i < from ? dragged.start : dragged.end;
    if (edge > middle(others[i]) || (i < from && edge === middle(others[i]))) {
      index++;
    }
  }
  return index;
}

/** How far the other item at `i` moves to make or close the gap. */
export function shiftOf(i: number, from: number, to: number, distance: number): number {
  // `from` / `to` are -1 when the dragged item does not start / end in this list.
  const closesGap = from >= 0 && i >= from;
  const opensGap = to >= 0 && i >= to;
  return (opensGap ? distance : 0) - (closesGap ? distance : 0);
}

/** Where the dragged item starts once it is dropped at index `to`. */
export function slotStart(
  others: Span[],
  own: Span | undefined,
  from: number,
  to: number,
  size: number,
  gap: number,
  contentStart: number,
): number {
  if (own && from === to) {
    return own.start;
  }
  if (own && to > from) {
    return others[to - 1].end - size;
  }
  if (to < others.length) {
    return others[to].start;
  }
  return others.length ? others[others.length - 1].end + gap : contentStart;
}

/** Distance from a point to a box, 0 when inside. */
export function distanceTo(box: Box, x: number, y: number): number {
  const dx = Math.max(box.left - x, 0, x - box.right);
  const dy = Math.max(box.top - y, 0, y - box.bottom);
  return Math.hypot(dx, dy);
}

/** Auto-scroll speed in px per frame for a pointer near the edge of a scroll area. */
export function edgeSpeed(pointer: number, start: number, end: number): number {
  const zone = Math.min(56, (end - start) / 4);
  const max = 14;
  if (pointer < start + zone) {
    return -Math.ceil(max * Math.min(1, (start + zone - pointer) / zone));
  }
  if (pointer > end - zone) {
    return Math.ceil(max * Math.min(1, (pointer - end + zone) / zone));
  }
  return 0;
}
