import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, tick, hit, envelope } from "./support/posts-page.mjs";
import { delayOpen, holdTransactions } from "./support/cache-database.mjs";
import { clock } from "./support/clock.mjs";

const title = (app) =>
  app.document.querySelector(".entry-list h2.title > a")?.textContent;
const navigate = (app, hash) => {
  app.window.location.hash = hash;
  app.window.dispatchEvent(new app.window.HashChangeEvent("hashchange"));
};

async function seededDatabase(t) {
  const seed = setup({
    url: "https://bgm.tv/user/sai/blog#posts/group",
    respond: (offset, limit) =>
      envelope(offset ? [] : [hit(1, { title: "Cached" })], offset, limit),
  });
  t.after(() => seed.dom.window.close());
  await tick();
  return seed.window.indexedDB;
}

test("a delayed database falls back after two seconds and late opening cannot replace network data", async (t) => {
  const timers = clock();
  let release;
  const app = setup({
    url: "https://bgm.tv/user/sai/blog#posts/group",
    timers,
    cacheTimers: timers,
    beforeStart(window) {
      release = delayOpen(window.indexedDB);
    },
    respond: (offset, limit, url) =>
      envelope(
        offset
          ? []
          : [
              hit(1, {
                title: "Network",
                kind: url.pathname.endsWith("subject-topics") ? 1 : 0,
              }),
            ],
        offset,
        limit,
      ),
  });
  t.after(() => app.dom.window.close());
  await tick();
  assert.equal(app.requests.length, 0);
  timers.advance(1999);
  await tick();
  assert.equal(app.requests.length, 0);
  timers.advance(1);
  await tick();
  assert.equal(title(app), "Network");
  release();
  await tick();
  assert.equal(title(app), "Network");
  navigate(app, "#posts/subject");
  await tick();
  assert.equal(title(app), "Network");
  assert.match(
    app.document.querySelector("[role=status]").textContent,
    /缓存保存失败/,
  );
});

test("a stalled cache read falls back without accepting its late old prefix", async (t) => {
  const indexedDB = await seededDatabase(t);
  const release = holdTransactions(indexedDB, "readonly");
  const timers = clock();
  const app = setup({
    url: "https://bgm.tv/user/sai/blog#posts/group",
    timers,
    cacheTimers: timers,
    beforeStart: (window) =>
      Object.defineProperty(window, "indexedDB", { value: indexedDB }),
    respond: (offset, limit) =>
      envelope(offset ? [] : [hit(1, { title: "Fresh" })], offset, limit),
  });
  t.after(() => {
    release();
    app.dom.window.close();
  });
  await tick();
  assert.equal(app.requests.length, 0);
  timers.advance(2000);
  await tick();
  assert.equal(title(app), "Fresh");
  release();
  await tick();
  assert.equal(title(app), "Fresh");
  navigate(app, "#other");
  navigate(app, "#posts/group");
  await tick();
  assert.equal(title(app), "Fresh");
  assert.equal(app.requests.length, 2);
});

test("pending saves do not block browsing or a higher target and the latest complete prefix survives reopening", async (t) => {
  let release;
  const app = setup({
    url: "https://bgm.tv/user/sai/blog#posts/group",
    beforeStart(window) {
      release = holdTransactions(window.indexedDB, "readwrite");
    },
    respond: (offset, limit) =>
      envelope(
        Array.from({ length: limit }, (_, i) => hit(offset + i + 1)),
        offset,
        limit,
      ),
  });
  t.after(() => {
    release();
    app.dom.window.close();
  });
  await tick();
  assert.equal(title(app), "Topic 1");
  assert.equal(app.requests.length, 2);
  app.document.querySelector("[data-page-link='4']").click();
  await tick();
  assert.equal(title(app), "Topic 31");
  assert.equal(app.requests.length, 4);
  release();
  await tick();
  const reopened = setup({
    url: "https://bgm.tv/user/sai/blog#posts/group",
    beforeStart: (window) =>
      Object.defineProperty(window, "indexedDB", {
        value: app.window.indexedDB,
      }),
    respond: (offset, limit) =>
      envelope(
        Array.from({ length: limit }, (_, i) => hit(offset + i + 1)),
        offset,
        limit,
      ),
  });
  t.after(() => reopened.dom.window.close());
  await tick();
  reopened.document.querySelector("[data-page-link='4']").click();
  await tick();
  reopened.document.querySelector("[data-page-link='11']").click();
  await tick();
  assert.equal(title(reopened), "Topic 101");
  assert.equal(reopened.requests.length, 1);
});

test("an older successful save cannot hide a newer failure after storage has timed out", async (t) => {
  const timers = clock();
  let release;
  const app = setup({
    url: "https://bgm.tv/user/sai/blog#posts/group",
    cacheTimers: timers,
    beforeStart(window) {
      release = holdTransactions(window.indexedDB, "readwrite");
    },
    respond: (offset, limit, url) =>
      envelope(
        Array.from({ length: limit }, (_, i) =>
          hit(offset + i + 1, {
            kind: url.pathname.endsWith("subject-topics") ? 1 : 0,
          }),
        ),
        offset,
        limit,
      ),
  });
  t.after(() => {
    release();
    app.dom.window.close();
  });
  await tick();
  assert.equal(title(app), "Topic 1");
  navigate(app, "#posts/subject");
  await tick();
  timers.advance(2000);
  await tick();
  navigate(app, "#posts/group");
  await tick();
  app.document.querySelector("[data-page-link='4']").click();
  await tick();
  assert.equal(title(app), "Topic 31");
  assert.match(
    app.document.querySelector("[role=status]").textContent,
    /缓存保存失败/,
  );
  release();
  await tick();
  assert.match(
    app.document.querySelector("[role=status]").textContent,
    /缓存保存失败/,
  );
});

test("finishing a cache read after exit does not reopen the view and reentry reuses its verification", async (t) => {
  const indexedDB = await seededDatabase(t);
  const release = holdTransactions(indexedDB, "readonly");
  const app = setup({
    url: "https://bgm.tv/user/sai/blog#posts/group",
    beforeStart: (window) =>
      Object.defineProperty(window, "indexedDB", { value: indexedDB }),
    respond: (offset, limit) =>
      envelope(offset ? [] : [hit(1, { title: "Cached" })], offset, limit),
  });
  t.after(() => {
    release();
    app.dom.window.close();
  });
  await tick();
  navigate(app, "#other");
  release();
  await tick();
  assert.equal(app.document.querySelector("[data-user-topics-view]"), null);
  assert.equal(app.requests.length, 1);
  navigate(app, "#posts/group");
  await tick();
  assert.equal(title(app), "Cached");
  assert.equal(app.requests.length, 1);
});

test("legacy localStorage is neither read nor cleaned when IndexedDB caching is used", async (t) => {
  let legacy,
    accesses = 0;
  const app = setup({
    url: "https://bgm.tv/user/sai/blog#posts/group",
    beforeStart(window) {
      legacy = window.localStorage;
      legacy.setItem("bangumi-user-topics:stream:sai:group", "Legacy cache");
      legacy.setItem("host-preference", "Keep");
      Object.defineProperty(window, "localStorage", {
        get() {
          accesses++;
          throw new Error("must not access legacy storage");
        },
      });
    },
    respond: (offset, limit) => envelope(offset ? [] : [hit(1)], offset, limit),
  });
  t.after(() => app.dom.window.close());
  await tick();
  assert.equal(title(app), "Topic 1");
  assert.equal(accesses, 0);
  assert.equal(
    legacy.getItem("bangumi-user-topics:stream:sai:group"),
    "Legacy cache",
  );
  assert.equal(legacy.getItem("host-preference"), "Keep");
});
