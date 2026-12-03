/* IndexedDB wrapper. Stores: projects, connections (photo metadata inside), blobs (compressed photos), kv. */
window.LOCALDB = window.DB = (() => {
  let db;
  const open = () => new Promise((res, rej) => {
    const r = indexedDB.open('i5-connection-signoff', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('projects', { keyPath: 'id' });
      d.createObjectStore('connections', { keyPath: 'id' }).createIndex('projectId', 'projectId');
      d.createObjectStore('blobs', { keyPath: 'id' });
      d.createObjectStore('kv');
    };
    r.onsuccess = () => { db = r.result; res(); };
    r.onerror = () => rej(r.error);
  });
  const run = (store, mode, fn) => new Promise((res, rej) => {
    const t = db.transaction(store, mode); let out;
    out = fn(t.objectStore(store));
    t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
    t.onerror = t.onabort = () => rej(t.error);
  });
  return {
    open,
    put: (s, v, k) => run(s, 'readwrite', o => o.put(v, k)),
    get: (s, k) => run(s, 'readonly', o => o.get(k)),
    all: s => run(s, 'readonly', o => o.getAll()),
    byProject: id => run('connections', 'readonly', o => o.index('projectId').getAll(id)),
    del: (s, k) => run(s, 'readwrite', o => o.delete(k)),
    clear: s => run(s, 'readwrite', o => o.clear())
  };
})();
