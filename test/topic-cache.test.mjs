import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { createTopicCache } from "../src/topic-cache.mjs";
import { hit } from "./support/posts-page.mjs";
import { interceptTransactions, delayOpen } from "./support/cache-database.mjs";

const identity = { user: "sai", kind: "group", origin: "https://bgm.tv" };
const prefix = (title = "Cached", count = 100) => {
  const rows = Array.from({ length: count }, (_, i) => ({
    data: hit(i + 1, { title }),
  }));
  return { rows, head: rows.slice(0, 50), offset: count, exhausted: false };
};

test("a complete prefix is readable through a new cache instance", async () => {
  const indexedDB = new IDBFactory();
  const cache = createTopicCache(() => indexedDB);
  assert.equal(await cache.write(identity, prefix(), 100), null);
  const reopened = createTopicCache(() => indexedDB);
  const result = await reopened.read(identity);
  assert.equal(result.rows.length, 100);
  assert.equal(result.rows[0].title, "Cached");
  assert.equal(result.offset, 100);
});

test("a successful put followed by transaction abort retains the last successful prefix and a later save can recover", async () => {
  const indexedDB = new IDBFactory();
  const original = createTopicCache(() => indexedDB);
  await original.write(identity, prefix("Old"), 100);
  let abort = true;
  interceptTransactions(indexedDB, (tx, mode) => {
    if (mode !== "readwrite" || !abort) return;
    const objectStore = tx.objectStore.bind(tx);
    tx.objectStore = (...args) => {
      const store = objectStore(...args);
      const put = store.put.bind(store);
      store.put = (...params) => {
        const request = put(...params);
        request.addEventListener("success", () => tx.abort());
        return request;
      };
      return store;
    };
  });
  const cache = createTopicCache(() => indexedDB);
  assert.match(
    (await cache.write(identity, prefix("Aborted"), 100)).message,
    /缓存保存失败/,
  );
  assert.equal((await cache.read(identity)).rows[0].title, "Old");
  abort = false;
  assert.equal(
    await cache.write(identity, prefix("Recovered", 200), 200),
    null,
  );
  const result = await original.read(identity);
  assert.equal(result.rows[0].title, "Recovered");
  assert.equal(result.rows.length, 200);
});

test("concurrent saves capture complete snapshots and the later target remains readable", async () => {
  const indexedDB = new IDBFactory();
  const release = delayOpen(indexedDB);
  const cache = createTopicCache(() => indexedDB);
  const stream = prefix("First");
  const first = cache.write(identity, stream, 100);
  Object.assign(stream, prefix("Latest", 200));
  const latest = cache.write(identity, stream, 200);
  stream.rows[0].data.title = "Mutation after saving";
  release();
  assert.deepEqual(await Promise.all([first, latest]), [null, null]);
  const result = await createTopicCache(() => indexedDB).read(identity);
  assert.equal(result.rows.length, 200);
  assert.equal(result.rows[0].title, "Latest");
});

test("an opening failure disables persistence across users until the next document cache instance", async () => {
  const indexedDB = new IDBFactory();
  let available = false;
  const cache = createTopicCache(() => {
    if (!available) throw new Error("browser policy");
    return indexedDB;
  });
  assert.equal(await cache.read(identity), null);
  available = true;
  assert.match(
    (await cache.write(identity, prefix(), 100)).message,
    /缓存保存失败/,
  );
  assert.equal(await cache.read({ ...identity, user: "alice" }), null);
  const nextDocument = createTopicCache(() => indexedDB);
  assert.equal(await nextDocument.write(identity, prefix(), 100), null);
  assert.equal((await nextDocument.read(identity)).rows[0].title, "Cached");
});
