# qwik-sortable

Sortable drag and drop lists for **Qwik 2**, for mouse, touch and keyboard.

- Reorder a list, or move items between lists such as the columns of a board.
- Keyboard support and screen reader announcements are built in.
- The drag engine (about 4 KB gzipped) is a separate chunk that is not needed until the first press.
- Nothing re-renders during a drag. You get one event at the end and update your own data.
- No dependencies, and no styles to override.

## Install

```bash
npm install qwik-sortable
```

Needs `@qwik.dev/core` 2.0.0-rc.6 or later. Qwik 1 (`@builder.io/qwik`) is not supported.

## A sortable list

```tsx
import { component$, useSignal } from "@qwik.dev/core";
import { Sortable, SortableHandle, SortableItem, SortableList, reorder } from "qwik-sortable";

export const Tracks = component$(() => {
  const tracks = useSignal([
    { id: "a", title: "Intro" },
    { id: "b", title: "River Road" },
  ]);

  return (
    <Sortable
      onSort$={({ from, to }) => {
        tracks.value = reorder(tracks.value, from.index, to.index);
      }}
    >
      <SortableList id="tracks" label="Track list">
        {tracks.value.map((track) => (
          <SortableItem key={track.id} id={track.id} label={track.title}>
            <SortableHandle>⠿</SortableHandle>
            {track.title}
          </SortableItem>
        ))}
      </SortableList>
    </Sortable>
  );
});
```

Two rules:

1. Give every item a `key` that belongs to the data, not the array index.
2. Update your data inside `onSort$` right away. Save to a server afterwards, otherwise the item
   jumps back while the request runs.

## Moving between lists

Put several lists in one `Sortable`. `applySort` updates a record keyed by list id:

```tsx
const board = useSignal<Record<string, Task[]>>({ todo: [...], done: [] });

<Sortable onSort$={(event) => { board.value = applySort(board.value, event); }}>
  {Object.entries(board.value).map(([id, tasks]) => (
    <SortableList key={id} id={id} style={{ minHeight: "6rem" }}>
      {tasks.map((task) => (
        <SortableItem key={task.id} id={task.id} dragBy="item">{task.title}</SortableItem>
      ))}
    </SortableList>
  ))}
</Sortable>
```

Give lists a `min-height` so empty ones are easy to hit.

## API

### `Sortable`

| Prop       | Description                                                                                    |
| ---------- | ---------------------------------------------------------------------------------------------- |
| `onSort$`  | Called after a drop in a new place with `{ id, from, to }`. Return `false` to reject the move. |
| `messages` | Replaces the English screen reader texts, see below.                                           |

`from` and `to` are `{ list, index }`. `to.index` is the item's final index.

### `SortableList` (a `<ul>`)

| Prop          | Description                                      |
| ------------- | ------------------------------------------------ |
| `id`          | Required. Used in events, not set as the DOM id. |
| `label`       | Name for screen readers.                         |
| `orientation` | `"vertical"` (default) or `"horizontal"`.        |
| `disabled`    | Items cannot leave or enter.                     |

### `SortableItem` (an `<li>`)

| Prop       | Description                                                                               |
| ---------- | ----------------------------------------------------------------------------------------- |
| `id`       | Required. Used in events, not set as the DOM id.                                          |
| `label`    | Name for screen readers. Defaults to the item's text.                                     |
| `dragBy`   | `"handle"` (default) needs a `SortableHandle` inside. `"item"` makes all of it draggable. |
| `disabled` | Cannot be dragged. Other items can still move past it.                                    |

With `dragBy="item"`, touch users hold for 200 ms so that swiping still scrolls. Links, buttons and
form fields inside the item keep working.

### `SortableHandle` (a `<button>`)

All components pass other props, such as `class`, on to their element.

### Helpers

- `reorder(items, from, to)` returns a copy with one item moved.
- `applySort(lists, event)` applies an event to a record of arrays.

## Keyboard

| Key                    | Action                           |
| ---------------------- | -------------------------------- |
| Space or Enter         | Pick up, then drop               |
| Arrows along the list  | Move one place                   |
| Arrows across the list | Move to the previous / next list |
| Home / End             | Move to the start / end          |
| Escape or Tab          | Cancel                           |

## Styling

| Selector                  | Matches                                   |
| ------------------------- | ----------------------------------------- |
| `[data-sortable-overlay]` | The copy that follows the pointer         |
| `[data-sortable-over]`    | The list the item would land in           |
| `[data-sortable-active]`  | The `Sortable` while something is dragged |

Style items by their own class. The copy lives outside the list, so a selector such as
`.list > li` does not reach it. Animations are off when the user prefers reduced motion.

## Translating

```tsx
<Sortable
  messages={{
    pickedUp: "{item} aufgenommen. Position {position} von {total} in {list}.",
  }}
/>
```

Keys: `instructions`, `pickedUp`, `moved`, `dropped`, `cancelled`. Placeholders: `{item}`, `{list}`,
`{position}`, `{total}`. Set `aria-label` on `SortableHandle` to translate its "Reorder" label.

## Limits

- One row or one column per list. Wrapping grids are not supported.
- Horizontal lists assume left-to-right order.
- If the app adds or removes items during a drag, the drag is cancelled.

## Development

```bash
npm install
npm run dev        # demo
npm test           # unit tests
npm run test.e2e   # browser tests, uses the installed Google Chrome
npm run build
npm run build.demo # static demo site in dist/
```

## Author

Made with ❤️ by **Monu Agrahari** ([codewithmonu](https://www.linkedin.com/in/codewithmonu))

- GitHub: [@fsagrahari23](https://github.com/fsagrahari23)
- LinkedIn: [codewithmonu](https://www.linkedin.com/in/codewithmonu)
