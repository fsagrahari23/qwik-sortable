import {
  $,
  Slot,
  component$,
  createContextId,
  sync$,
  useComputed$,
  useContext,
  useContextProvider,
  useId,
  type CSSProperties,
  type PropsOf,
  type QRL,
  type Signal,
} from "@qwik.dev/core";
import { pressKey, pressPointer } from "./engine";
import type { Orientation, SortableMessages, SortEvent } from "./types";

interface ItemInfo {
  disabled: boolean;
  label?: string;
}

const InstructionsId = createContextId<{ id: string }>("qwik-sortable.instructions");
const ItemContext = createContextId<Signal<ItemInfo>>("qwik-sortable.item");

const defaultMessages: SortableMessages = {
  instructions:
    "Press Space or Enter to pick up. Use the arrow keys to move, Space or Enter to drop, Escape to cancel.",
  pickedUp: "Picked up {item}. Position {position} of {total} in {list}.",
  moved: "{item} moved to position {position} of {total} in {list}.",
  dropped: "{item} dropped at position {position} of {total} in {list}.",
  cancelled: "Move cancelled. {item} is back at position {position} of {total} in {list}.",
};

const visuallyHidden = {
  position: "absolute",
  width: "1px",
  height: "1px",
  margin: "-1px",
  overflow: "hidden",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
} as const;

const overlayHost = {
  position: "fixed",
  inset: "0 auto auto 0",
  width: "max-content",
  height: "max-content",
  margin: "0",
  padding: "0",
  border: "0",
  overflow: "visible",
  background: "transparent",
  pointerEvents: "none",
  zIndex: "2147483647",
} as const;

const wholeItemStyle: CSSProperties = {
  userSelect: "none",
  WebkitUserSelect: "none",
  WebkitTouchCallout: "none",
  touchAction: "manipulation",
  cursor: "grab",
};

/** Puts the user's styles, which Qwik accepts as an object or a string, after our own. */
const mergeStyle = (own: CSSProperties, style: CSSProperties | string | undefined) => {
  if (typeof style !== "string") {
    return { ...own, ...style };
  }
  const text = Object.entries(own).map(
    ([name, value]) => `${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${value};`,
  );
  return text.join("") + style;
};

export type SortableProps = Omit<PropsOf<"div">, "onPointerDown$" | "onKeyDown$"> & {
  /**
   * Called once after an item was dropped in a new place. Update your data here. Return `false` to
   * reject the move.
   */
  onSort$: QRL<(event: SortEvent) => unknown>;
  /** Replaces the English screen reader texts. */
  messages?: Partial<SortableMessages>;
};

/** Wraps one or more lists. Items can move between all lists inside it. */
export const Sortable = component$<SortableProps>(({ onSort$, messages, ...rest }) => {
  const id = useId();
  useContextProvider(InstructionsId, { id });

  return (
    <div
      {...rest}
      data-sortable-root
      onPointerDown$={[
        // Inlined in the HTML: tracks the press, so the engine can catch up once loaded. Touch scrolling can only be
        // stopped by a listener that exists before the touch starts.
        sync$((event: PointerEvent, root: HTMLElement) => {
          const options = { capture: true, passive: false };
          const hold = (e: Event) => {
            if (root.hasAttribute("data-sortable-active") && e.cancelable) {
              e.preventDefault();
            }
          };
          const track = (e: PointerEvent) => {
            if (e.pointerId === event.pointerId) {
              root.setAttribute("data-sortable-press", `${e.pointerId},${e.clientX},${e.clientY}`);
            }
          };
          const end = (e: PointerEvent) => {
            if (e.pointerId === event.pointerId) {
              root.removeAttribute("data-sortable-press");
              window.removeEventListener("pointermove", track, options);
              window.removeEventListener("touchmove", hold, options);
              window.removeEventListener("contextmenu", hold, options);
              window.removeEventListener("pointerup", end, options);
              window.removeEventListener("pointercancel", end, options);
            }
          };
          if (event.isPrimary) {
            track(event);
            window.addEventListener("pointermove", track, options);
            window.addEventListener("touchmove", hold, options);
            window.addEventListener("contextmenu", hold, options);
            window.addEventListener("pointerup", end, options);
            window.addEventListener("pointercancel", end, options);
          }
        }),
        $((event: PointerEvent, root: HTMLElement) =>
          pressPointer(event, {
            root,
            onSort: onSort$,
            messages: { ...defaultMessages, ...messages },
          }),
        ),
      ]}
      onKeyDown$={[
        // Space would scroll the page before the engine has loaded.
        sync$((event: KeyboardEvent) => {
          const isHandle = (event.target as Element).hasAttribute("data-sortable-handle");
          if (isHandle && (event.key === " " || event.key === "Enter")) {
            event.preventDefault();
          }
        }),
        $((event: KeyboardEvent, root: HTMLElement) =>
          pressKey(event, {
            root,
            onSort: onSort$,
            messages: { ...defaultMessages, ...messages },
          }),
        ),
      ]}
    >
      <Slot />
      <div id={id} hidden>
        {messages?.instructions ?? defaultMessages.instructions}
      </div>
      <div data-sortable-live aria-live="assertive" aria-atomic="true" style={visuallyHidden} />
      <div data-sortable-host popover="manual" aria-hidden="true" style={overlayHost} />
    </div>
  );
});

export type SortableListProps = Omit<PropsOf<"ul">, "id"> & {
  /** Identifies the list in sort events. Unique within its `Sortable`. */
  id: string;
  /** Name read by screen readers. Defaults to the id. */
  label?: string;
  /** Direction the items flow in. Defaults to `vertical`. */
  orientation?: Orientation;
  /** Items cannot leave or enter this list. */
  disabled?: boolean;
};

/** A `<ul>` of sortable items. */
export const SortableList = component$<SortableListProps>(
  ({ id, label, orientation, disabled, ...rest }) => (
    <ul
      aria-label={label}
      {...rest}
      data-sortable-list={id}
      data-sortable-label={label}
      data-sortable-axis={orientation ?? "vertical"}
      data-sortable-disabled={disabled ? "" : undefined}
    >
      <Slot />
    </ul>
  ),
);

export type SortableItemProps = Omit<PropsOf<"li">, "id"> & {
  /** Identifies the item in sort events. Unique within its `Sortable`. */
  id: string;
  /** Name read by screen readers. Defaults to the item's text. */
  label?: string;
  /**
   * `handle` (default): drag with a `SortableHandle` inside the item. `item`: drag anywhere on the
   * item, on touch after a short hold.
   */
  dragBy?: "handle" | "item";
  /** The item cannot be dragged. Other items can still move past it. */
  disabled?: boolean;
};

/** An `<li>`. Give it a `key` that stays the same when the order changes. */
export const SortableItem = component$<SortableItemProps>((props) => {
  const { id, label, dragBy, disabled, style, ...rest } = props;
  const instructions = useContext(InstructionsId);
  const info = useComputed$<ItemInfo>(() => ({ disabled: !!props.disabled, label: props.label }));
  useContextProvider(ItemContext, info);

  const whole = dragBy === "item";
  return (
    <li
      {...(whole && {
        tabIndex: disabled ? undefined : 0,
        "aria-roledescription": "sortable item",
        "aria-describedby": instructions.id,
      })}
      {...rest}
      style={whole && !disabled ? mergeStyle(wholeItemStyle, style) : style}
      data-sortable-item={id}
      data-sortable-label={label}
      data-sortable-handle={whole ? "" : undefined}
      data-sortable-disabled={disabled ? "" : undefined}
    >
      <Slot />
    </li>
  );
});

export type SortableHandleProps = PropsOf<"button">;

/** A `<button>` that drags the item it is in. */
export const SortableHandle = component$<SortableHandleProps>(({ style, ...rest }) => {
  const instructions = useContext(InstructionsId);
  const item = useContext(ItemContext);
  return (
    <button
      type="button"
      aria-label={item.value.label ? `Reorder ${item.value.label}` : "Reorder"}
      aria-describedby={instructions.id}
      disabled={item.value.disabled}
      {...rest}
      style={mergeStyle(
        { touchAction: "none", cursor: item.value.disabled ? "default" : "grab" },
        style,
      )}
      data-sortable-handle
    >
      <Slot />
    </button>
  );
});
