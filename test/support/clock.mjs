export function clock() {
  let now = 0,
    id = 0;
  const waiting = new Map();
  return {
    now: () => now,
    setTimeout: (fn, ms) => {
      waiting.set(++id, { fn, at: now + ms });
      return id;
    },
    clearTimeout: (key) => waiting.delete(key),
    advance(ms) {
      now += ms;
      for (const [key, task] of [...waiting]) {
        if (task.at <= now) {
          waiting.delete(key);
          task.fn();
        }
      }
    },
  };
}
