export interface SortPosition {
  /** The `id` of the `SortableList`. */
  list: string;
  /** Zero-based position in that list. */
  index: number;
}

export interface SortEvent {
  /** The `id` of the `SortableItem` that moved. */
  id: string;
  from: SortPosition;
  /** `to.index` is the item's final index, counted after it was removed from `from`. */
  to: SortPosition;
}

/**
 * Screen reader texts. Placeholders: `{item}`, `{list}`, `{position}` and `{total}`.
 */
export interface SortableMessages {
  instructions: string;
  pickedUp: string;
  moved: string;
  dropped: string;
  cancelled: string;
}

export type Orientation = "vertical" | "horizontal";
