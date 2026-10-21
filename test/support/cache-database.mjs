// Raw database access is fixture setup only: it permits corrupted records and
// transaction faults at the browser storage boundary, without mocking the feed.
export async function databaseRecords(indexedDB, records) {
  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open("bangumi-user-topics", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("streams");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = database.transaction(
        "streams",
        records ? "readwrite" : "readonly",
      );
      const store = tx.objectStore("streams");
      if (records) {
        for (const [key, value] of records) {
          let record;
          try {
            record = JSON.parse(value);
          } catch {
            record = value;
          }
          store.put(record, key);
        }
      }
      const keys = store.getAllKeys();
      const values = store.getAll();
      tx.oncomplete = () =>
        resolve(
          keys.result.map((key, i) => [key, JSON.stringify(values.result[i])]),
        );
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    database.close();
  }
}

export function interceptTransactions(indexedDB, intercept) {
  const open = indexedDB.open.bind(indexedDB);
  indexedDB.open = (...args) => {
    const request = open(...args);
    request.addEventListener("success", () => {
      const database = request.result;
      const transaction = database.transaction.bind(database);
      database.transaction = (...params) => {
        const tx = transaction(...params);
        intercept(tx, params[1]);
        return tx;
      };
    });
    return request;
  };
}

export function holdTransactions(indexedDB, mode) {
  let held = true;
  interceptTransactions(indexedDB, (tx, currentMode) => {
    if (currentMode !== mode || !held) return;
    const store = tx.objectStore("streams");
    const keepAlive = () => {
      const request = store.get("test:keep-alive");
      request.addEventListener("success", () => {
        if (held) keepAlive();
      });
    };
    keepAlive();
  });
  return () => {
    held = false;
  };
}

export function delayOpen(indexedDB) {
  const open = indexedDB.open.bind(indexedDB);
  let held = true;
  const callbacks = [];
  indexedDB.open = (...args) => {
    const request = open(...args);
    Object.defineProperty(request, "onsuccess", {
      set(callback) {
        request.addEventListener("success", (event) => {
          const deliver = () => callback.call(request, event);
          if (held) callbacks.push(deliver);
          else deliver();
        });
      },
    });
    return request;
  };
  return () => {
    held = false;
    for (const callback of callbacks.splice(0)) callback();
  };
}

export function abortWrites(window) {
  interceptTransactions(window.indexedDB, (tx, mode) => {
    if (mode === "readwrite") queueMicrotask(() => tx.abort());
  });
}
