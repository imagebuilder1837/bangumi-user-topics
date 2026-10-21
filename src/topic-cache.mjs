import { normalizeBatch } from "./search-encore.mjs";

export const headFingerprint = (items) =>
  JSON.stringify(items.map(({ data, received, ...item }) => item));

// One instance belongs to a document; user sessions share its connection.
export function createTopicCache(
  getIndexedDB,
  {
    setTimeout: delay = globalThis.setTimeout,
    clearTimeout: cancel = globalThis.clearTimeout,
  } = {},
) {
  let connection,
    database,
    disabled = false;
  const unavailable = () => new Error("缓存存储不可用");
  function disable() {
    disabled = true;
    database?.close();
    database = null;
  }
  function deadline(operation) {
    return new Promise((resolve, reject) => {
      const timer = delay(() => {
        disable();
        reject(unavailable());
      }, 2000);
      operation.then(
        (value) => {
          cancel(timer);
          resolve(value);
        },
        (error) => {
          cancel(timer);
          reject(error);
        },
      );
    });
  }
  function connect() {
    if (disabled) return Promise.reject(unavailable());
    return (connection ||= deadline(
      new Promise((resolve, reject) => {
        const request = getIndexedDB().open("bangumi-user-topics", 1);
        request.onupgradeneeded = () => {
          if (disabled) request.transaction.abort();
          else request.result.createObjectStore("streams");
        };
        request.onsuccess = () => {
          const opened = request.result;
          if (disabled) {
            opened.close();
            reject(unavailable());
            return;
          }
          database = opened;
          opened.onversionchange = () => {
            opened.close();
            if (database === opened) database = connection = null;
          };
          resolve(opened);
        };
        request.onerror = () => reject(request.error);
      }),
    ).catch((error) => {
      disable();
      throw error;
    }));
  }
  async function transaction(mode, action) {
    const database = await connect();
    return new Promise((resolve, reject) => {
      const tx = database.transaction("streams", mode);
      const request = action(tx.objectStore("streams"));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error || new Error("缓存事务已中止"));
    });
  }
  const key = ({ user, kind }) =>
    `bangumi-user-topics:stream:${encodeURIComponent(user)}:${kind}`;
  const normalize = (data, kind, origin) =>
    normalizeBatch(
      {
        data,
        pagination: {
          offset: 0,
          limit: data.length,
          total: 0,
          totalIsEstimate: false,
        },
        meta: { executionMs: 0 },
      },
      { offset: 0, limit: data.length, origin, kind },
    );
  return {
    async read(identity) {
      const { user, kind, origin } = identity;
      try {
        const record = await deadline(
          transaction("readonly", (store) => store.get(key(identity))),
        );
        if (
          record?.version !== 1 ||
          record.user !== user ||
          record.kind !== kind ||
          !Array.isArray(record.rows) ||
          !Array.isArray(record.head) ||
          !Number.isSafeInteger(record.offset) ||
          record.offset < record.rows.length ||
          record.offset > 5050 ||
          typeof record.exhausted !== "boolean" ||
          !Number.isSafeInteger(record.goal) ||
          record.goal < 100 ||
          record.goal % 100 !== 0 ||
          (!record.exhausted && record.rows.length < record.goal) ||
          record.head.length > Math.min(50, record.offset) ||
          (!record.head.length &&
            (record.offset !== 0 || record.rows.length || !record.exhausted))
        )
          return null;
        const rows = normalize(record.rows, kind, origin);
        const head = normalize(record.head, kind, origin);
        const identities = new Set(rows.map((item) => item.key));
        const initial = new Map();
        for (const item of head)
          if (!initial.has(item.key)) initial.set(item.key, item);
        if (
          identities.size !== rows.length ||
          head.some((item) => !identities.has(item.key)) ||
          headFingerprint([...initial.values()]) !==
            headFingerprint(rows.slice(0, initial.size))
        )
          return null;
        return {
          rows,
          head,
          offset: record.offset,
          exhausted: record.exhausted,
        };
      } catch {
        return null;
      }
    },
    async write(identity, stream, goal) {
      try {
        const record = {
          version: 1,
          user: identity.user,
          kind: identity.kind,
          goal,
          rows: stream.rows.map((item) => ({ ...item.data })),
          head: stream.head.map((item) => ({ ...item.data })),
          offset: stream.offset,
          exhausted: stream.exhausted,
        };
        await transaction("readwrite", (store) =>
          store.put(record, key(identity)),
        );
        return null;
      } catch {
        return new Error("缓存保存失败，本次使用内存数据");
      }
    },
  };
}
