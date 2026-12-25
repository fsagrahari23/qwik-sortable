import type { SortEvent } from "./types";

/** Returns a copy of `items` with one entry moved to a new index. */
export function reorder<T>(items: readonly T[], from: number, to: number): T[] {
  const next = items.slice();
  if (from < 0 || from >= next.length) {
    return next;
  }
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/**
 * Applies a sort event to a record of lists keyed by list id. Lists that did not change keep their
 * identity.
 */
export function applySort<L extends Record<string, readonly unknown[]>>(
  lists: L,
  event: SortEvent,
): L {
  const { from, to } = event;
  const source = lists[from.list];
  const target = lists[to.list];
  if (!source || !target || from.index < 0 || from.index >= source.length) {
    return lists;
  }
  if (from.list === to.list) {
    return { ...lists, [from.list]: reorder(source, from.index, to.index) };
  }
  const nextTarget = target.slice();
  nextTarget.splice(to.index, 0, source[from.index]);
  return {
    ...lists,
    [from.list]: source.filter((_, index) => index !== from.index),
    [to.list]: nextTarget,
  };
}
