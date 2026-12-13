// One working draft and its history per browser origin. Keep the original draft
// key to restore code saved by earlier expert-mode versions.
let draftDatabasePromise;
let draftStoredRevision = null;
let draftStoredNames = new Map();

function draftContext(value) {
  const scope = typeof value?.scope === 'string' && value.scope.length <= 180 && /^(workspace|(?:file|example):.+)$/.test(value.scope)
    ? value.scope : 'workspace';
  const filename = typeof value?.filename === 'string' ? htmlFilename(value.filename) : 'game.html';
  return { scope, filename };
}

function draftVersions(entries) {
  if (!Array.isArray(entries)) return [];
  return entries.filter(entry => entry && typeof entry.code === 'string' && typeof entry.id === 'string');
}

function draftCheckpoints(history) {
  return draftVersions(history?.checkpoints).filter(entry => typeof entry.name === 'string' && entry.name.trim());
}

function rememberDraftNames(history) {
  draftStoredNames = new Map(draftCheckpoints(history).map(entry => [entry.id, entry.name]));
}

function draftDatabase() {
  if (!draftDatabasePromise) draftDatabasePromise = new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error('IndexedDB unavailable'));
    const request = indexedDB.open('onehtml-lab-draft', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => { database.close(); draftDatabasePromise = null; };
      resolve(database);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('IndexedDB blocked'));
  });
  return draftDatabasePromise;
}

async function readDraftSnapshot() {
  const database = await draftDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('drafts', 'readonly');
    const store = transaction.objectStore('drafts');
    const requests = ['expert', 'history', 'previous-paste', 'context', 'revision'].map(key => store.get(key));
    transaction.oncomplete = () => {
      draftStoredRevision = requests[4].result ?? null;
      rememberDraftNames(requests[1].result);
      resolve(requests.slice(0, 4).map(request => request.result ?? null));
    };
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
}

function mergeDraftHistory(code, context, history, savedCode, savedHistory, savedContext) {
  const entries = [...history.entries, ...draftVersions(savedHistory?.entries)];
  const previous = draftContext(savedContext);
  if (typeof savedCode === 'string' && savedCode && (savedCode !== code ||
      previous.scope !== context.scope || previous.filename !== context.filename)) entries.unshift({
    id: `other-tab-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    code: savedCode, context: previous, createdAt: Date.now(), verified: savedHistory?.verifiedCode === savedCode
  });
  // Keep changes made in either tab. An unchanged local copy must not undo
  // a rename or bring back a checkpoint deleted in the other tab.
  const saved = new Map(draftCheckpoints(savedHistory).map(entry => [entry.id, entry]));
  const checkpoints = [];
  for (const entry of history.checkpoints) {
    if (draftStoredNames.get(entry.id) !== entry.name) checkpoints.push(entry);
    else if (saved.has(entry.id)) checkpoints.push(saved.get(entry.id));
    saved.delete(entry.id);
  }
  for (const entry of saved.values()) if (!draftStoredNames.has(entry.id)) checkpoints.push(entry);
  const seen = new Set();
  return { entries: entries.filter(entry => {
    if (!entry || typeof entry.code !== 'string' || typeof entry.id !== 'string' || seen.has(entry.id)) return false;
    seen.add(entry.id); return true;
  }).slice(0, 20), checkpoints, verifiedCode: history.verifiedCode };
}

async function writeDraftSnapshot(code, context, history, continueHere = false, historyChanged = true) {
  const database = await draftDatabase();
  return new Promise((resolve, reject) => {
    // Code, context and history share one revision, including takeover.
    const transaction = database.transaction('drafts', 'readwrite');
    const store = transaction.objectStore('drafts');
    const revision = store.get('revision');
    const nextRevision = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let failure, nextHistory = history;
    function write() {
      try {
        store.put(code, 'expert');
        store.put(context, 'context');
        if (historyChanged || continueHere) store.put(nextHistory, 'history');
        store.put(nextRevision, 'revision');
        store.delete('previous-paste');
      } catch (error) { failure = error; transaction.abort(); }
    }
    revision.onsuccess = () => {
      if (!continueHere && (revision.result ?? null) !== draftStoredRevision) {
        failure = new Error('Draft changed in another tab');
        failure.name = 'DraftConflictError';
        transaction.abort();
        return;
      }
      if (!continueHere) { write(); return; }
      const savedCode = store.get('expert');
      const savedContext = store.get('context');
      const savedHistory = store.get('history');
      savedHistory.onsuccess = () => {
        nextHistory = mergeDraftHistory(code, context, history, savedCode.result, savedHistory.result, savedContext.result);
        write();
      };
    };
    transaction.oncomplete = () => {
      draftStoredRevision = nextRevision;
      rememberDraftNames(nextHistory);
      resolve(nextHistory);
    };
    transaction.onerror = transaction.onabort = () => reject(failure || transaction.error);
  });
}
