import { $, component$, useSignal } from "@qwik.dev/core";
import type { DocumentHead } from "@qwik.dev/router";
import {
  Sortable,
  SortableHandle,
  SortableItem,
  SortableList,
  applySort,
  reorder,
  type SortEvent,
} from "qwik-sortable";

const Grip = () => (
  <svg viewBox="0 0 10 16" width="10" height="16" fill="currentColor" aria-hidden="true">
    {[2, 8, 14].map((y) => [
      <circle key={`l${y}`} cx="2" cy={y} r="1.5" />,
      <circle key={`r${y}`} cx="8" cy={y} r="1.5" />,
    ])}
  </svg>
);

const TrackList = component$(() => {
  const tracks = useSignal([
    { id: "intro", title: "Intro", note: "0:42" },
    {
      id: "river",
      title: "River Road",
      note: "3:58, with a long note that wraps on small screens",
    },
    { id: "static", title: "Static", note: "2:17" },
    { id: "harbour", title: "Harbour Lights", note: "5:03" },
  ]);
  const last = useSignal<SortEvent>();
  return (
    <section id="tracks">
      <h2>List with handles</h2>
      <Sortable
        onSort$={(event) => {
          tracks.value = reorder(tracks.value, event.from.index, event.to.index);
          last.value = event;
        }}
      >
        <SortableList id="tracks" label="Track list" class="list">
          {tracks.value.map((track) => (
            <SortableItem key={track.id} id={track.id} label={track.title} class="card row">
              <SortableHandle class="grip">
                <Grip />
              </SortableHandle>
              <span>
                <strong>{track.title}</strong>
                <small>{track.note}</small>
              </span>
            </SortableItem>
          ))}
        </SortableList>
      </Sortable>
      <output>{last.value ? JSON.stringify(last.value) : "No moves yet"}</output>
    </section>
  );
});

type Task = { id: string; title: string };

const Board = component$(() => {
  const board = useSignal<Record<string, Task[]>>({
    todo: [
      { id: "copy", title: "Write launch copy" },
      { id: "icons", title: "Export the icon set" },
      { id: "faq", title: "Collect questions for the FAQ page from support" },
    ],
    doing: [{ id: "pricing", title: "Pricing page" }],
    done: [],
  });
  const opened = useSignal(0);
  const names: Record<string, string> = { todo: "To do", doing: "Doing", done: "Done" };
  return (
    <section id="board">
      <h2>Board</h2>
      <Sortable
        class="board"
        onSort$={(event) => {
          board.value = applySort(board.value, event);
        }}
      >
        {Object.entries(board.value).map(([id, tasks]) => (
          <div key={id} class="column">
            <h3>
              {names[id]} <span class="count">{tasks.length}</span>
            </h3>
            <SortableList id={id} label={names[id]} class="list scroll">
              {tasks.map((task) => (
                <SortableItem
                  key={task.id}
                  id={task.id}
                  label={task.title}
                  dragBy="item"
                  class="card"
                >
                  <p>{task.title}</p>
                  <button type="button" class="open" onClick$={() => opened.value++}>
                    Open
                  </button>
                </SortableItem>
              ))}
            </SortableList>
          </div>
        ))}
      </Sortable>
      <p>
        Opened <span id="opened">{opened.value}</span> times
      </p>
    </section>
  );
});

const Stages = component$(() => {
  const stages = useSignal(["Draft", "Review", "Approved", "Live"]);
  return (
    <section id="stages">
      <h2>Horizontal, rejects "Live" anywhere but last</h2>
      <Sortable
        onSort$={(event) => {
          const next = reorder(stages.value, event.from.index, event.to.index);
          if (next[next.length - 1] !== "Live") {
            return false;
          }
          stages.value = next;
        }}
      >
        <SortableList id="stages" label="Stages" orientation="horizontal" class="list across">
          {stages.value.map((stage) => (
            <SortableItem key={stage} id={stage} label={stage} dragBy="item" class="card">
              {stage}
            </SortableItem>
          ))}
        </SortableList>
      </Sortable>
    </section>
  );
});

const LongList = component$(() => {
  const rows = useSignal(Array.from({ length: 40 }, (_, i) => `Row ${i + 1}`));
  const sort = $((event: SortEvent) => {
    rows.value = reorder(rows.value, event.from.index, event.to.index);
  });
  return (
    <section id="long">
      <h2>Scrolling list, row 2 is locked</h2>
      <Sortable onSort$={sort}>
        <SortableList id="rows" label="Rows" class="list scroll tall">
          {rows.value.map((row) => (
            <SortableItem
              key={row}
              id={row}
              disabled={row === "Row 2"}
              class="card row"
              label={row}
            >
              <SortableHandle class="grip">
                <Grip />
              </SortableHandle>
              {row}
            </SortableItem>
          ))}
        </SortableList>
      </Sortable>
    </section>
  );
});

export default component$(() => (
  <main>
    <header>
      <h1>qwik-sortable</h1>
      <p>
        Drag with a mouse or finger. With a keyboard: Tab to an item, Space to pick up, arrow keys
        to move, Space to drop, Escape to cancel.
      </p>
    </header>
    <TrackList />
    <Board />
    <Stages />
    <LongList />
  </main>
));

export const head: DocumentHead = { title: "qwik-sortable demo" };
