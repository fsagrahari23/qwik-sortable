import { expect, test, type Locator, type Page } from "@playwright/test";

const ids = (list: Locator) =>
  list
    .locator(":scope > [data-sortable-item]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-sortable-item")));

const list = (page: Page, id: string) => page.locator(`[data-sortable-list="${id}"]`);
const item = (page: Page, id: string) =>
  page.locator(`[data-sortable-list] > [data-sortable-item="${id}"]`);
const handle = (page: Page, id: string) => item(page, id).locator("[data-sortable-handle]");

const center = async (locator: Locator) => {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** Presses on `from` and moves to `to`, without releasing. */
const drag = async (page: Page, from: Locator, to: { x: number; y: number }) => {
  await from.scrollIntoViewIfNeeded();
  const start = await center(from);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 3, start.y + 6, { steps: 2 });
  await expect(page.locator("[data-sortable-active]")).toHaveCount(1);
  await page.mouse.move(to.x, to.y, { steps: 10 });
};

/** Nothing the engine added may stay behind. */
const expectClean = async (page: Page) => {
  await expect(page.locator("[data-sortable-active]")).toHaveCount(0);
  const leftovers = await page.evaluate(() => ({
    overlay: document.querySelectorAll("[data-sortable-overlay]").length,
    marks: document.querySelectorAll(
      "[data-sortable-dragging],[data-sortable-over],[data-sortable-press]",
    ).length,
    styled: [...document.querySelectorAll<HTMLElement>("[data-sortable-item],[data-sortable-list]")]
      .filter((el) => /transform|transition|opacity|padding/.test(el.getAttribute("style") ?? ""))
      .map((el) => el.outerHTML.slice(0, 200)),
    html: document.documentElement.getAttribute("style") ?? "",
  }));
  expect(leftovers).toEqual({ overlay: 0, marks: 0, styled: [], html: "" });
};

let errors: string[];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  await page.goto("/");
  await expect(page.locator("h1")).toBeVisible();
});
test.afterEach(() => {
  expect(errors.filter((error) => !/favicon|404/.test(error))).toEqual([]);
});

test.describe("mouse", () => {
  test("reorders a list and reports the move", async ({ page }) => {
    const to = await center(handle(page, "static"));
    await drag(page, handle(page, "intro"), { x: to.x, y: to.y + 12 });
    await page.mouse.up();
    await expect
      .poll(() => ids(list(page, "tracks")))
      .toEqual(["river", "static", "intro", "harbour"]);
    await expect(page.locator("#tracks output")).toHaveText(
      '{"id":"intro","from":{"list":"tracks","index":0},"to":{"list":"tracks","index":2}}',
    );
    await expectClean(page);
  });

  test("shows the final layout before the drop, so nothing jumps", async ({ page }) => {
    const to = await center(handle(page, "harbour"));
    await drag(page, handle(page, "river"), { x: to.x, y: to.y + 30 });
    await page.waitForTimeout(300);
    const tops = () =>
      page.evaluate(() =>
        Object.fromEntries(
          ["intro", "static", "harbour"].map((id) => [
            id,
            document
              .querySelector(`[data-sortable-list] > [data-sortable-item="${id}"]`)!
              .getBoundingClientRect().top,
          ]),
        ),
      );
    const before = await tops();
    // Samples every painted frame from the drop until the end.
    await page.evaluate(() => {
      const samples: number[] = [];
      Object.assign(window, { samples });
      const sample = () => {
        const el = document.querySelector('[data-sortable-list] > [data-sortable-item="static"]');
        samples.push(el!.getBoundingClientRect().top);
        requestAnimationFrame(sample);
      };
      sample();
    });
    await page.mouse.up();
    await expect
      .poll(() => ids(list(page, "tracks")))
      .toEqual(["intro", "static", "harbour", "river"]);
    await expectClean(page);
    await page.waitForTimeout(250);
    const after = await tops();
    for (const id of Object.keys(before)) {
      expect(Math.abs(after[id] - before[id]), id).toBeLessThan(1);
    }
    const samples = await page.evaluate(() => (window as never as { samples: number[] }).samples);
    expect(Math.max(...samples) - Math.min(...samples)).toBeLessThan(1);
  });

  test("moves between lists, into an empty one too", async ({ page }) => {
    await list(page, "done").scrollIntoViewIfNeeded();
    await drag(page, item(page, "icons").locator("p"), await center(list(page, "done")));
    await page.mouse.up();
    await expect.poll(() => ids(list(page, "done"))).toEqual(["icons"]);
    expect(await ids(list(page, "todo"))).toEqual(["copy", "faq"]);
    await expectClean(page);

    // The moved item is a fresh element and must still work.
    const target = await center(item(page, "pricing"));
    await drag(page, item(page, "icons").locator("p"), { x: target.x, y: target.y - 30 });
    await page.mouse.up();
    await expect.poll(() => ids(list(page, "doing"))).toEqual(["icons", "pricing"]);
    await expectClean(page);
  });

  test("a visible copy follows the pointer, on every drag", async ({ page }) => {
    const overlay = page.locator("[data-sortable-overlay]");
    for (let round = 0; round < 2; round++) {
      const grip = handle(page, "intro");
      const to = await center(handle(page, "static"));
      await drag(page, grip, to);
      const look = await overlay.evaluate((el) => ({
        opacity: getComputedStyle(el).opacity,
        text: el.textContent,
        topLayer: el.parentElement!.matches(":popover-open"),
      }));
      expect(look).toEqual({ opacity: "1", text: "Intro0:42", topLayer: true });
      const copy = await center(overlay.locator("[data-sortable-handle]"));
      expect(Math.abs(copy.x - to.x)).toBeLessThan(2);
      expect(Math.abs(copy.y - to.y)).toBeLessThan(2);
      await expect(item(page, "intro")).toHaveCSS("opacity", "0");
      await page.keyboard.press("Escape");
      await expect(page.locator("[data-sortable-active]")).toHaveCount(0);
      await page.mouse.up();
      await expect(item(page, "intro")).toHaveCSS("opacity", "1");
    }
  });

  test("Escape puts the item back", async ({ page }) => {
    await drag(page, handle(page, "intro"), await center(handle(page, "harbour")));
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-sortable-active]")).toHaveCount(0);
    await page.mouse.up();
    await expectClean(page);
    expect(await ids(list(page, "tracks"))).toEqual(["intro", "river", "static", "harbour"]);
    await expect(page.locator("#tracks output")).toHaveText("No moves yet");
  });

  test("leaves clicks and buttons inside items alone", async ({ page }) => {
    const open = item(page, "pricing").locator(".open");
    await open.click();
    await expect(page.locator("#opened")).toHaveText("1");
    const at = await center(open);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x - 200, at.y, { steps: 5 });
    await expect(page.locator("[data-sortable-active]")).toHaveCount(0);
    await page.mouse.up();
    expect(await ids(list(page, "doing"))).toEqual(["pricing"]);
  });

  test("a rejected move goes back", async ({ page }) => {
    const to = await center(item(page, "Live"));
    await drag(page, item(page, "Draft"), { x: to.x + 40, y: to.y });
    await page.mouse.up();
    await expectClean(page);
    expect(await ids(list(page, "stages"))).toEqual(["Draft", "Review", "Approved", "Live"]);
    const review = await center(item(page, "Approved"));
    await drag(page, item(page, "Draft"), review);
    await page.mouse.up();
    await expect
      .poll(() => ids(list(page, "stages")))
      .toEqual(["Review", "Approved", "Draft", "Live"]);
  });

  test("scrolls a long list while dragging, disabled items stay put", async ({ page }) => {
    const rows = list(page, "rows");
    await rows.scrollIntoViewIfNeeded();
    await expect(handle(page, "Row 2")).toBeDisabled();
    const box = (await rows.boundingBox())!;
    await drag(page, handle(page, "Row 1"), { x: box.x + 30, y: box.y + box.height - 4 });
    await expect
      .poll(() => rows.evaluate((el) => el.scrollTop), { timeout: 10_000 })
      .toBeGreaterThan(600);
    await page.mouse.move(box.x + 30, box.y + box.height / 2, { steps: 4 });
    await page.mouse.up();
    await expect.poll(async () => (await ids(rows))[0]).toBe("Row 2");
    const order = await ids(rows);
    expect(order).toHaveLength(40);
    const index = order.indexOf("Row 1");
    expect(index).toBeGreaterThan(8);
    await expectClean(page);
    const dropped = await center(item(page, "Row 1"));
    expect(Math.abs(dropped.y - (box.y + box.height / 2))).toBeLessThan(70);
  });
});

test.describe("keyboard", () => {
  test("moves, announces and keeps focus", async ({ page }) => {
    const live = page.locator("#tracks [data-sortable-live]");
    await handle(page, "intro").focus();
    await page.keyboard.press("Space");
    await expect(live).toHaveText("Picked up Intro. Position 1 of 4 in Track list.");
    await page.keyboard.press("ArrowDown");
    await expect(live).toHaveText("Intro moved to position 2 of 4 in Track list.");
    await page.keyboard.press("End");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Space");
    await expect(live).toHaveText("Intro dropped at position 3 of 4 in Track list.");
    expect(await ids(list(page, "tracks"))).toEqual(["river", "static", "intro", "harbour"]);
    await expect(handle(page, "intro")).toBeFocused();
    await expectClean(page);
  });

  test("moves across lists and keeps focus on the new element", async ({ page }) => {
    await item(page, "copy").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#board [data-sortable-active]")).toHaveCount(1);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect.poll(() => ids(list(page, "doing"))).toEqual(["pricing", "copy"]);
    await expectClean(page);
    await expect(item(page, "copy")).toBeFocused();
  });

  test("Escape and Tab cancel", async ({ page }) => {
    for (const key of ["Escape", "Tab"]) {
      await handle(page, "river").focus();
      await page.keyboard.press("Space");
      await expect(page.locator("[data-sortable-active]")).toHaveCount(1);
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press(key);
      await expectClean(page);
      expect(await ids(list(page, "tracks"))).toEqual(["intro", "river", "static", "harbour"]);
    }
  });

  test("Enter on a button inside an item does not start a drag", async ({ page }) => {
    await item(page, "pricing").locator(".open").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#opened")).toHaveText("1");
    await expect(page.locator("[data-sortable-active]")).toHaveCount(0);
  });
});

test.describe("touch", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 780 } });

  const touch = async (page: Page) => {
    const client = await page.context().newCDPSession(page);
    return (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
      client.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y }],
      });
  };

  test("a handle drags at once, without scrolling the page", async ({ page }) => {
    const send = await touch(page);
    const start = await center(handle(page, "intro"));
    const end = await center(handle(page, "harbour"));
    const scroll = await page.evaluate(() => scrollY);
    await send("touchStart", start.x, start.y);
    for (let i = 1; i <= 10; i++) {
      await send("touchMove", start.x, start.y + ((end.y + 10 - start.y) * i) / 10);
      await page.waitForTimeout(30);
    }
    await expect(page.locator("[data-sortable-active]")).toHaveCount(1);
    expect(await page.evaluate(() => scrollY)).toBe(scroll);
    await send("touchEnd");
    await expect.poll(async () => (await ids(list(page, "tracks"))).at(-1)).toBe("intro");
    await expectClean(page);
  });

  test("a whole item drags after a hold", async ({ page }) => {
    const send = await touch(page);
    await item(page, "copy").evaluate((el) => el.scrollIntoView({ block: "center" }));
    const start = await center(item(page, "copy").locator("p"));
    const end = await center(item(page, "icons"));
    await send("touchStart", start.x, start.y);
    await expect(page.locator("[data-sortable-active]")).toHaveCount(1);
    const scroll = await page.evaluate(() => scrollY);
    for (let i = 1; i <= 8; i++) {
      await send("touchMove", start.x, start.y + ((end.y + 10 - start.y) * i) / 8);
      await page.waitForTimeout(30);
    }
    expect(await page.evaluate(() => scrollY)).toBe(scroll);
    await send("touchEnd");
    await expect.poll(() => ids(list(page, "todo"))).toEqual(["icons", "copy", "faq"]);
    await expectClean(page);
  });

  test("a quick swipe over a whole item scrolls the page", async ({ page }) => {
    const send = await touch(page);
    await item(page, "pricing").evaluate((el) => el.scrollIntoView({ block: "center" }));
    const start = await center(item(page, "pricing").locator("p"));
    const scroll = await page.evaluate(() => scrollY);
    await send("touchStart", start.x, start.y);
    for (let i = 1; i <= 10; i++) {
      await send("touchMove", start.x, start.y - i * 20);
      await page.waitForTimeout(16);
    }
    await send("touchEnd");
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(scroll + 50);
    await expectClean(page);
    expect(await ids(list(page, "doing"))).toEqual(["pricing"]);
  });
});

test.describe("slow network", () => {
  test("a drag that began before the engine loaded catches up", async ({ page }) => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await page.route(/engine/, async (route) => {
      await gate;
      await route.continue();
    });
    await page.reload();
    const start = await center(handle(page, "intro"));
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x, start.y + 90, { steps: 5 });
    release();
    await expect(page.locator("[data-sortable-active]")).toHaveCount(1);
    await page.mouse.up();
    await expect.poll(async () => (await ids(list(page, "tracks")))[0]).toBe("river");
    await expectClean(page);
  });

  test("a click released before the engine loads never starts a drag", async ({ page }) => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await page.route(/engine/, async (route) => {
      await gate;
      await route.continue();
    });
    await page.reload();
    const start = await center(handle(page, "intro"));
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.up();
    release();
    await page.waitForTimeout(500);
    await page.mouse.move(start.x, start.y + 150, { steps: 5 });
    await expectClean(page);
    // And the next press works.
    await drag(page, handle(page, "intro"), { x: start.x, y: start.y + 90 });
    await page.mouse.up();
    await expect.poll(async () => (await ids(list(page, "tracks")))[0]).toBe("river");
  });
});

test("a list that changes during a drag cancels it", async ({ page }) => {
  await drag(page, handle(page, "intro"), await center(handle(page, "static")));
  await page.evaluate(() => {
    const el = document.createElement("li");
    el.setAttribute("data-sortable-item", "new");
    document.querySelector('[data-sortable-list="tracks"]')!.append(el);
  });
  await expect(page.locator("[data-sortable-active]")).toHaveCount(0);
  await page.mouse.up();
  await expectClean(page);
  await expect(page.locator("#tracks output")).toHaveText("No moves yet");
});
