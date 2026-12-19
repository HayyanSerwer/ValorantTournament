export function shortCache(read, ttl, now = Date.now) {
  let value;
  let expiresAt = 0;
  let pending;

  return async function cachedRead() {
    if (now() < expiresAt) return value;
    pending ??= Promise.resolve()
      .then(read)
      .then((next) => {
        value = next;
        expiresAt = now() + ttl;
        return next;
      })
      .finally(() => {
        pending = undefined;
      });
    return pending;
  };
}
