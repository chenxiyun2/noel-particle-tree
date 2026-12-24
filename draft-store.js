window.noelDraftStore = (() => {
  const key = 'noel-editor-draft-v1';
  let connection;
  let queue = Promise.resolve();

  function database() {
    if (!connection) {
      connection = new Promise((resolve, reject) => {
        const request = indexedDB.open(key, 1);
        request.onupgradeneeded = () => request.result.createObjectStore('drafts');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error('Draft storage is blocked'));
      });
    }
    return connection;
  }

  async function transact(mode, action) {
    const db = await database();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('drafts', mode);
      const request = action(tx.objectStore('drafts'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = tx.onerror = () => reject(tx.error || new Error('Draft storage failed'));
    });
  }

  return {
    load: () => transact('readonly', store => store.get('current')),
    save(draft) {
      // Serialize writes so a slow photo write cannot overwrite a newer edit.
      queue = queue.catch(() => {}).then(() => transact('readwrite', store => store.put(draft, 'current')));
      return queue;
    }
  };
})();
