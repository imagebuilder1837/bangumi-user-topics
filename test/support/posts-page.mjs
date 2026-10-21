import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { IDBFactory } from "fake-indexeddb";
import { start } from "../../src/entry.mjs";

export const html = readFileSync(
  new URL("../fixtures/blog.html", import.meta.url),
  "utf8",
);
export const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    // IndexedDB dispatches request and transaction events in separate tasks.
    for (let task = 0; task < 8; task++)
      await new Promise((resolve) => setImmediate(resolve));
  }
};
export const hit = (id, extras = {}) => ({
  id,
  kind: 0,
  parentID: 2,
  title: `Topic ${id}`,
  replyCount: 0,
  createdAt: 1697285544 - id,
  updatedAt: 1697285550,
  parentName: "站务论坛",
  ...extras,
});
export const envelope = (rows, offset, limit) => ({
  data: rows,
  pagination: { total: 400, offset, limit, totalIsEstimate: true },
  meta: { executionMs: 1 },
});
export function setup({
  url = "https://bgm.tv/user/sai/blog?mode=1",
  respond = (offset, limit) => envelope([], offset, limit),
  markup = html,
  fetchOverride,
  beforeStart = () => {},
  cacheTimers,
  // Most fixtures need completed retry cycles, not real seconds of wall time.
  // Timing-specific tests inject a manual clock instead.
  timers = {
    setTimeout: (fn, ms) => setTimeout(fn, ms === 15000 ? ms : 0),
    clearTimeout,
  },
} = {}) {
  const dom = new JSDOM(markup, { url });
  const scrolls = [];
  dom.window.scrollTo = (...point) => scrolls.push(point);
  const requests = [];
  const fetch = async (input, init) => {
    const request = new URL(input);
    requests.push({ request, init });
    const result = await respond(
      Number(request.searchParams.get("offset")),
      Number(request.searchParams.get("limit")),
      request,
    );
    return { ok: true, json: async () => result };
  };
  Object.defineProperty(dom.window, "indexedDB", {
    configurable: true,
    value: new IDBFactory(),
  });
  const ready = beforeStart(dom.window);
  const launch = () =>
    start(dom.window, { fetch: fetchOverride || fetch, timers, cacheTimers });
  if (ready?.then) ready.then(launch);
  else launch();
  return {
    window: dom.window,
    document: dom.window.document,
    requests,
    scrolls,
    dom,
  };
}
export function enter(app) {
  app.window.location.hash = "#posts/group";
  app.window.dispatchEvent(new app.window.HashChangeEvent("hashchange"));
}
