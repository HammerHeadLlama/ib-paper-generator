// Past papers the student loaded once, kept in this browser (IndexedDB) so later visits need no folder.
// Keyed by subject and the file's SHA-256, so a rebuilt question bank still finds them. Nothing leaves the computer.
const DB = "ibgen-papers", STORE = "files";
let dbReady = null;
function db() {
  dbReady ??= new Promise((res, rej) => {
    if (typeof indexedDB === "undefined") return rej(new Error("This browser has no storage for papers"));
    const rq = indexedDB.open(DB, 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore(STORE);
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
  dbReady.catch(() => { dbReady = null; });
  return dbReady;
}
function run(mode, fn) {
  return db().then((d) => new Promise((res, rej) => {
    const tx = d.transaction(STORE, mode);
    const rq = fn(tx.objectStore(STORE));
    tx.oncomplete = () => res(rq && rq.result);
    tx.onerror = tx.onabort = () => rej(tx.error || (rq && rq.error) || new Error("Storage failed"));
  }));
}
const range = (subject) => IDBKeyRange.bound(subject + "/", subject + "/\uffff");
// SHA-256 hashes of this subject's saved papers.
export async function savedHashes(subject) {
  try { return (await run("readonly", (s) => s.getAllKeys(range(subject)))).map((k) => k.slice(subject.length + 1)); }
  catch { return []; }
}
export function savedPaper(subject, sha) { return run("readonly", (s) => s.get(subject + "/" + sha)); }
export function savePaper(subject, sha, blob) { return run("readwrite", (s) => s.put(blob, subject + "/" + sha)); }
export function forgetPapers(subject) { return run("readwrite", (s) => s.delete(range(subject))); }
// Bytes this site may still store, or null when the browser won't say.
export async function freeSpace() {
  try { const e = await navigator.storage.estimate(); return e.quota - e.usage; } catch { return null; }
}
export function askToKeep() { try { navigator.storage.persist && navigator.storage.persist().catch(() => {}); } catch { /* optional */ } }
