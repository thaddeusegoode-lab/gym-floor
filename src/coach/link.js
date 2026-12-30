// A client link is `/c/<token>/`. Nothing else turns coached mode on.

export function coachToken(pathname) {
  const m = /^\/c\/([A-Za-z0-9_-]{20,64})\//.exec(pathname);
  return m ? m[1] : null;
}

/** Same calls as localStorage, but each client link keeps its own data. */
export function linkStorage(storage, token) {
  const key = (k) => `${k}:${token.slice(0, 12)}`;
  return {
    getItem: (k) => storage.getItem(key(k)),
    setItem: (k, v) => storage.setItem(key(k), v),
    removeItem: (k) => storage.removeItem(key(k)),
  };
}
