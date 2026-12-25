/**
 * The drag engine. It is only imported inside event handlers, so it loads with the first press and
 * never runs on the server.
 *
 * While dragging it changes inline styles only. The DOM order stays as Qwik rendered it until the
 * app handles `onSort$` and re-renders.
 */
import {
  distanceTo,
  edgeSpeed,
  indexAt,
  shiftOf,
  slotStart,
  type Box,
  type Span,
} from "./geometry";
import type { SortableMessages, SortEvent } from "./types";

export interface EngineOptions {
  root: HTMLElement;
  messages: SortableMessages;
  onSort: (event: SortEvent) => unknown;
}

interface Item {
  el: HTMLElement;
  /** Position relative to the list's scrolled content, so scrolling does not invalidate it. */
  box: Box;
}

interface List {
  el: HTMLElement;
  id: string;
  horizontal: boolean;
  /** Items without the dragged one. */
  others: Item[];
  gap: number;
  contentStart: { x: number; y: number };
}

const DURATION = 180;
const MOVE_THRESHOLD = 4;
const HOLD_DELAY = 200;
const HOLD_TOLERANCE = 8;
/** How long to wait for the app to render the new order before giving up. */
const RENDER_TIMEOUT = 500;

const ROOT = "[data-sortable-root]";
const LIST = "[data-sortable-list]";
const ITEM = "[data-sortable-item]";
const HANDLE = "[data-sortable-handle]";
const INTERACTIVE = "a[href],button,input,select,textarea,summary,[contenteditable]";

/** Only one press or drag can exist at a time. */
let busy = false;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Finds what a press or key on `target` would drag. */
function resolveDrag(target: EventTarget | null, root: HTMLElement) {
  const handle = target instanceof Element ? target.closest<HTMLElement>(HANDLE) : null;
  const item = handle?.closest<HTMLElement>(ITEM);
  const list = item?.closest<HTMLElement>(LIST);
  // The last check leaves handles of a nested sortable to that sortable.
  if (!handle || !item || !list || list.closest(ROOT) !== root) {
    return null;
  }
  if (item.hasAttribute("data-sortable-disabled") || list.hasAttribute("data-sortable-disabled")) {
    return null;
  }
  return { handle, item, list };
}

export function pressPointer(event: PointerEvent, options: EngineOptions): void {
  const { root } = options;
  const found = resolveDrag(event.target, root);
  if (busy || !found || event.button !== 0 || !event.isPrimary || event.ctrlKey) {
    return;
  }
  // The inline handler keeps "id,x,y" here until the release. If it is gone, the press ended while
  // this module was still loading.
  const [pressId, nowX, nowY] = (root.getAttribute("data-sortable-press") ?? "")
    .split(",")
    .map(Number);
  if (nowY === undefined || pressId !== event.pointerId) {
    return;
  }
  const { handle, item } = found;
  const control = (event.target as Element).closest(INTERACTIVE);
  if (control && control !== handle && handle.contains(control)) {
    return;
  }

  busy = true;
  const { pointerId, clientX, clientY } = event;
  const needsHold = event.pointerType === "touch" && handle === item;
  const listeners = new AbortController();
  const { signal } = listeners;
  const release = () => {
    listeners.abort();
    clearTimeout(holdTimer);
  };
  const abort = () => {
    release();
    busy = false;
  };
  const activate = (x: number, y: number) => {
    release();
    startDrag(found, options, { pointerId, startX: clientX, startY: clientY, x, y });
  };
  const holdTimer = needsHold
    ? setTimeout(() => activate(clientX, clientY), HOLD_DELAY)
    : undefined;

  const track = (x: number, y: number) => {
    const distance = Math.hypot(x - clientX, y - clientY);
    if (needsHold && distance > HOLD_TOLERANCE) {
      abort();
    } else if (!needsHold && distance >= MOVE_THRESHOLD) {
      activate(x, y);
    }
  };
  window.addEventListener(
    "pointermove",
    (move) => {
      if (move.pointerId !== pointerId) {
        return;
      }
      if (move.buttons === 0) {
        abort();
      } else {
        track(move.clientX, move.clientY);
      }
    },
    { signal },
  );
  window.addEventListener("pointerup", abort, { signal });
  window.addEventListener("pointercancel", abort, { signal });
  // Native dragging of links and images would take over the pointer.
  window.addEventListener("dragstart", (e) => e.preventDefault(), { signal });
  // Catch up with movement from before this module was loaded.
  track(nowX, nowY);
}

export function pressKey(event: KeyboardEvent, options: EngineOptions): void {
  const isPickUp = event.key === " " || event.key === "Enter";
  if (busy || !isPickUp || event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
    return;
  }
  const found = resolveDrag(event.target, options.root);
  if (found && found.handle === event.target) {
    busy = true;
    startDrag(found, options);
  }
}

interface PointerStart {
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
}

function startDrag(
  found: { handle: HTMLElement; item: HTMLElement; list: HTMLElement },
  { root, messages, onSort }: EngineOptions,
  pointer?: PointerStart,
): void {
  const { handle, item } = found;
  if (!item.isConnected) {
    busy = false;
    return;
  }

  const duration = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : DURATION;
  const itemId = item.getAttribute("data-sortable-item")!;
  const itemLabel = labelOf(item) ?? item.textContent?.trim().slice(0, 80) ?? itemId;
  const itemRect = item.getBoundingClientRect();
  const size = { x: itemRect.width, y: itemRect.height };

  const lists = Array.from(root.querySelectorAll<HTMLElement>(LIST))
    .filter(
      (el) =>
        el === found.list ||
        (el.closest(ROOT) === root &&
          !el.hasAttribute("data-sortable-disabled") &&
          !item.contains(el) &&
          el.getClientRects().length > 0),
    )
    .map((el) => measureList(el, item));
  const source = lists.find((list) => list.el === found.list)!;
  const fromIndex = itemsOf(source.el).indexOf(item);
  const ownBox = relativeBox(itemRect, source.el);

  let target = source;
  let toIndex = fromIndex;
  let phase: "dragging" | "dropping" | "rendering" = "dragging";
  let onRendered = () => {};
  let frame = 0;

  // Copied before the original is hidden below.
  const overlay = createOverlay(item, itemRect);

  // --- Styles, restored when the drag ends ---

  const restores: (() => void)[] = [];
  const setStyle = (el: HTMLElement, name: string, value: string) => {
    const before = el.style.getPropertyValue(name);
    const priority = el.style.getPropertyPriority(name);
    el.style.setProperty(name, value, "important");
    restores.push(() => el.style.setProperty(name, before, priority));
  };
  const moving = lists.flatMap((list) => list.others.map((other) => other.el));
  for (const el of moving) {
    setStyle(el, "transform", "none");
    setStyle(el, "transition", duration ? `transform ${duration}ms ease` : "none");
  }
  // Not `visibility`, which would drop keyboard focus.
  setStyle(item, "opacity", "0");
  setStyle(document.documentElement, "user-select", "none");
  setStyle(document.documentElement, "-webkit-user-select", "none");
  if (pointer) {
    setStyle(document.documentElement, "cursor", "grabbing");
    getSelection()?.removeAllRanges();
  }
  root.setAttribute("data-sortable-active", "");
  item.setAttribute("data-sortable-dragging", "");

  // --- Overlay: a copy in the top layer, so no scroll area can clip it ---

  const host = root.querySelector<HTMLElement>(":scope > [data-sortable-host]")!;
  host.replaceChildren(overlay);
  host.showPopover?.();
  const placeOverlay = (x: number, y: number, animate: boolean) => {
    host.style.transition = animate && duration ? `transform ${duration}ms ease` : "none";
    host.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  };
  placeOverlay(itemRect.left, itemRect.top, false);

  // --- Layout ---

  const slotPosition = () => {
    const axis = target.horizontal ? "x" : "y";
    const same = target === source;
    const main = slotStart(
      spansOf(target),
      same ? spanOf(ownBox, target.horizontal) : undefined,
      same ? fromIndex : -1,
      toIndex,
      size[axis],
      target.gap,
      target.contentStart[axis],
    );
    const crossBox = same ? ownBox : target.others[0]?.box;
    const origin = originOf(target.el);
    return target.horizontal
      ? { x: origin.x + main, y: origin.y + (crossBox?.top ?? target.contentStart.y) }
      : { x: origin.x + (crossBox?.left ?? target.contentStart.x), y: origin.y + main };
  };

  const applyLayout = () => {
    for (const list of lists) {
      const axis = list.horizontal ? "x" : "y";
      const distance = size[axis] + list.gap;
      const from = list === source ? fromIndex : -1;
      const to = list === target ? toIndex : -1;
      list.others.forEach((other, i) => {
        const shift = shiftOf(i, from, to, distance);
        const value = shift ? `translate${axis.toUpperCase()}(${shift}px)` : "none";
        other.el.style.setProperty("transform", value, "important");
      });
      list.el.toggleAttribute("data-sortable-over", list === target);
    }
  };

  let undoRoom = () => {};
  const moveTo = (list: List, index: number) => {
    if (list === target && index === toIndex) {
      return false;
    }
    if (list !== target) {
      undoRoom();
      undoRoom = list === source ? () => {} : makeRoom(list, size);
    }
    target = list;
    toIndex = index;
    applyLayout();
    return true;
  };

  // --- Announcements ---

  const live = root.querySelector<HTMLElement>(":scope > [data-sortable-live]");
  const announce = (message: string) => {
    if (live) {
      const values: Record<string, string> = {
        item: itemLabel,
        list: labelOf(target.el) ?? target.id,
        position: String(toIndex + 1),
        total: String(target.others.length + 1),
      };
      live.textContent = message.replace(/\{(\w+)\}/g, (all, key) => values[key] ?? all);
    }
  };

  // --- Ending ---

  const listeners = new AbortController();
  const { signal } = listeners;

  const finish = (message: string) => {
    observer.disconnect();
    listeners.abort();
    cancelAnimationFrame(frame);
    // Remove the shifts without animating them: the real order is in place now.
    for (const el of moving) {
      el.style.setProperty("transition", "none", "important");
      el.style.setProperty("transform", "none", "important");
    }
    undoRoom();
    void root.offsetHeight;
    restores.reverse().forEach((restore) => restore());
    host.hidePopover?.();
    host.replaceChildren();
    host.style.removeProperty("transform");
    host.style.removeProperty("transition");
    lists.forEach((list) => list.el.removeAttribute("data-sortable-over"));
    item.removeAttribute("data-sortable-dragging");
    root.removeAttribute("data-sortable-active");
    announce(message);
    busy = false;
  };

  const settle = () => {
    phase = "dropping";
    listeners.abort();
    cancelAnimationFrame(frame);
    const slot = slotPosition();
    placeOverlay(slot.x, slot.y, true);
    return wait(duration);
  };

  const cancel = async () => {
    if (phase !== "dragging") {
      return;
    }
    moveTo(source, fromIndex);
    await settle();
    finish(messages.cancelled);
  };

  const drop = async () => {
    if (phase !== "dragging") {
      return;
    }
    const hadFocus = handle === document.activeElement;
    await settle();
    let accepted = true;
    try {
      if (target !== source || toIndex !== fromIndex) {
        phase = "rendering";
        const rendered = new Promise<void>((resolve) => (onRendered = resolve));
        accepted =
          (await onSort({
            id: itemId,
            from: { list: source.id, index: fromIndex },
            to: { list: target.id, index: toIndex },
          })) !== false;
        if (accepted) {
          await Promise.race([rendered, wait(RENDER_TIMEOUT)]);
        }
      }
    } finally {
      if (!accepted) {
        moveTo(source, fromIndex);
      }
      finish(accepted ? messages.dropped : messages.cancelled);
      if (hadFocus) {
        restoreFocus(root, itemId);
      }
    }
  };

  // Items added or removed by the app: during a drag the measurements are stale, after a drop it
  // means the new order is on screen. Observers run before the next paint, so nothing flickers.
  const observer = new MutationObserver((records) => {
    const changed = records.some((record) =>
      [...record.addedNodes, ...record.removedNodes].some(
        (node) => node instanceof Element && (node.matches(ITEM) || node.querySelector(ITEM)),
      ),
    );
    if (!changed) {
      return;
    }
    if (phase === "rendering") {
      onRendered();
    } else if (phase === "dragging") {
      phase = "dropping";
      moveTo(source, fromIndex);
      finish(messages.cancelled);
    }
  });
  lists.forEach((list) => observer.observe(list.el, { childList: true, subtree: true }));

  const width = window.innerWidth;
  window.addEventListener("resize", () => window.innerWidth !== width && cancel(), { signal });

  announce(messages.pickedUp);
  applyLayout();

  // --- Pointer ---

  if (pointer) {
    const grab = { x: pointer.startX - itemRect.left, y: pointer.startY - itemRect.top };
    let { x, y } = pointer;

    const update = () => {
      const left = x - grab.x;
      const top = y - grab.y;
      placeOverlay(left, top, false);
      let nearest = target;
      let best = Infinity;
      for (const list of lists) {
        const distance = distanceTo(list.el.getBoundingClientRect(), x, y);
        if (distance < best) {
          best = distance;
          nearest = list;
        }
      }
      const origin = originOf(nearest.el);
      const dragged = nearest.horizontal
        ? { start: left - origin.x, end: left - origin.x + size.x }
        : { start: top - origin.y, end: top - origin.y + size.y };
      moveTo(nearest, indexAt(spansOf(nearest), dragged, nearest === source ? fromIndex : -1));
    };

    const autoScroll = () => {
      if (scrollNear(target.el, x, y, x - pointer.startX, y - pointer.startY)) {
        update();
      }
      frame = requestAnimationFrame(autoScroll);
    };

    window.addEventListener(
      "pointermove",
      (event) => {
        if (event.pointerId !== pointer.pointerId) {
          return;
        }
        if (event.buttons === 0) {
          cancel();
          return;
        }
        x = event.clientX;
        y = event.clientY;
        update();
      },
      { signal },
    );
    window.addEventListener(
      "pointerup",
      (event) => {
        if (event.pointerId === pointer.pointerId) {
          swallowClick();
          drop();
        }
      },
      { signal },
    );
    window.addEventListener("pointercancel", cancel, { signal });
    window.addEventListener("scroll", update, { signal, capture: true, passive: true });
    window.addEventListener("dragstart", (event) => event.preventDefault(), { signal });
    window.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          cancel();
        }
      },
      { signal, capture: true },
    );
    update();
    frame = requestAnimationFrame(autoScroll);
    return;
  }

  // --- Keyboard ---

  const follow = (animate: boolean) => {
    const slot = slotPosition();
    placeOverlay(slot.x, slot.y, animate);
  };

  const moveByKey = (key: string): boolean => {
    const last = target.others.length;
    const [previous, next, previousList, nextList] = target.horizontal
      ? ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]
      : ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
    let list = target;
    let index = toIndex;
    if (key === previous) {
      index = Math.max(0, index - 1);
    } else if (key === next) {
      index = Math.min(last, index + 1);
    } else if (key === "Home") {
      index = 0;
    } else if (key === "End") {
      index = last;
    } else if (key === previousList || key === nextList) {
      list = lists[lists.indexOf(target) + (key === nextList ? 1 : -1)] ?? target;
      index = Math.min(index, list.others.length);
    } else {
      return false;
    }
    if (moveTo(list, index)) {
      const neighbour = target.others[toIndex] ?? target.others[toIndex - 1];
      (neighbour?.el ?? target.el).scrollIntoView({ block: "nearest", inline: "nearest" });
      follow(true);
      announce(messages.moved);
    }
    return true;
  };

  window.addEventListener(
    "keydown",
    (event) => {
      let handled = true;
      if (event.key === "Escape") {
        cancel();
      } else if (event.key === " " || event.key === "Enter") {
        if (!event.repeat) {
          drop();
        }
      } else {
        handled = moveByKey(event.key);
      }
      if (handled) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    { signal, capture: true },
  );
  window.addEventListener("scroll", () => follow(false), { signal, capture: true, passive: true });
  window.addEventListener("pointerdown", cancel, { signal, capture: true });
  handle.addEventListener("blur", cancel, { signal });
}

// --- DOM helpers ---

function labelOf(el: HTMLElement): string | undefined {
  return el.getAttribute("data-sortable-label") ?? undefined;
}

function itemsOf(list: HTMLElement): HTMLElement[] {
  return Array.from(list.querySelectorAll<HTMLElement>(ITEM)).filter(
    (el) => el.closest(LIST) === list,
  );
}

/** Viewport position of a list's scrolled content. */
function originOf(list: HTMLElement) {
  const rect = list.getBoundingClientRect();
  return { x: rect.left - list.scrollLeft, y: rect.top - list.scrollTop };
}

function relativeBox(rect: DOMRect, list: HTMLElement): Box {
  const { x, y } = originOf(list);
  return { left: rect.left - x, right: rect.right - x, top: rect.top - y, bottom: rect.bottom - y };
}

function spanOf(box: Box, horizontal: boolean): Span {
  return horizontal ? { start: box.left, end: box.right } : { start: box.top, end: box.bottom };
}

function spansOf(list: List): Span[] {
  return list.others.map((other) => spanOf(other.box, list.horizontal));
}

function measureList(el: HTMLElement, dragged: HTMLElement): List {
  const horizontal = el.getAttribute("data-sortable-axis") === "horizontal";
  const all = itemsOf(el).map((item) => ({
    el: item,
    box: relativeBox(item.getBoundingClientRect(), el),
  }));
  const style = getComputedStyle(el);
  let gap = parseFloat(horizontal ? style.columnGap : style.rowGap) || 0;
  if (all.length > 1) {
    // Measured, so margins count too.
    gap = spanOf(all[1].box, horizontal).start - spanOf(all[0].box, horizontal).end;
  }
  return {
    el,
    id: el.getAttribute("data-sortable-list")!,
    horizontal,
    others: all.filter((item) => item.el !== dragged),
    gap,
    contentStart: {
      x: parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft),
      y: parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop),
    },
  };
}

/** Grows a list so an item from another list fits. Returns the undo function. */
function makeRoom(list: List, size: { x: number; y: number }): () => void {
  const name = list.horizontal ? "padding-right" : "padding-bottom";
  const before = list.el.style.getPropertyValue(name);
  const current = parseFloat(getComputedStyle(list.el).getPropertyValue(name)) || 0;
  const extra = (list.horizontal ? size.x : size.y) + (list.others.length ? list.gap : 0);
  list.el.style.setProperty(name, `${current + extra}px`);
  return () => list.el.style.setProperty(name, before);
}

function createOverlay(item: HTMLElement, rect: DOMRect): HTMLElement {
  const copy = item.cloneNode(true) as HTMLElement;
  for (const el of [copy, ...copy.querySelectorAll("*")]) {
    for (const name of el.getAttributeNames()) {
      // Ids must stay unique, and Qwik must not see its own markers twice.
      if (name === "id" || /^(q[:-]|:|on)/.test(name)) {
        el.removeAttribute(name);
      }
    }
  }
  const fields = "input,select,textarea";
  const values = item.querySelectorAll<HTMLInputElement>(fields);
  copy.querySelectorAll<HTMLInputElement>(fields).forEach((field, i) => {
    if (field.type !== "file") {
      field.value = values[i].value;
      field.checked = values[i].checked;
    }
  });
  // Text styles the list would have passed down.
  const style = getComputedStyle(item);
  for (const name of ["color", "font", "letter-spacing", "text-align", "list-style"]) {
    copy.style.setProperty(name, style.getPropertyValue(name));
  }
  Object.assign(copy.style, {
    boxSizing: "border-box",
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    margin: "0",
  });
  copy.setAttribute("data-sortable-overlay", "");
  copy.inert = true;
  return copy;
}

function restoreFocus(root: HTMLElement, itemId: string): void {
  const item = root.querySelector<HTMLElement>(`[data-sortable-item="${CSS.escape(itemId)}"]`);
  const handle = item?.matches(HANDLE) ? item : item?.querySelector<HTMLElement>(HANDLE);
  if (handle && handle !== document.activeElement) {
    handle.focus({ preventScroll: true });
  }
}

/** The browser fires a click after a drag, which must not follow links or press buttons. */
function swallowClick(): void {
  const stop = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  window.addEventListener("click", stop, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 0);
}

/** Scrolls the innermost scroll area whose edge the pointer is near. */
function scrollNear(from: HTMLElement, x: number, y: number, dx: number, dy: number): boolean {
  const page = document.scrollingElement as HTMLElement | null;
  for (let el: HTMLElement | null = from; el; el = el.parentElement) {
    const isPage = el === page;
    const style = getComputedStyle(el);
    const canX = isPage || /auto|scroll/.test(style.overflowX);
    const canY = isPage || /auto|scroll/.test(style.overflowY);
    if (!canX && !canY) {
      continue;
    }
    const box = isPage
      ? { left: 0, top: 0, right: innerWidth, bottom: innerHeight }
      : el.getBoundingClientRect();
    if (!isPage && distanceTo(box, x, y) > 0) {
      continue;
    }
    const speedX = canX ? edgeSpeed(x, box.left, box.right) : 0;
    const speedY = canY ? edgeSpeed(y, box.top, box.bottom) : 0;
    const { scrollLeft, scrollTop } = el;
    // Only towards where the pointer went, so picking up an item near an edge does not scroll.
    el.scrollBy({
      left: speedX * dx > 0 ? speedX : 0,
      top: speedY * dy > 0 ? speedY : 0,
      behavior: "instant",
    });
    if (el.scrollLeft !== scrollLeft || el.scrollTop !== scrollTop) {
      return true;
    }
  }
  return false;
}
