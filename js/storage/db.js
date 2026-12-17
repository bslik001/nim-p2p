/**
 * IndexedDB nimdb v1 (archi §14.2). API Promise minimaliste, sans bibliothèque.
 * Magasins: games, scoreHistory, directory, tournaments.
 */
export var DB_NAME = 'nimdb';
export var DB_VERSION = 1;
export var STORES = ['games', 'scoreHistory', 'directory', 'tournaments'];

var INDEXES = {
  games: { date: 'date', opponent: 'opponent', result: 'result' },
  scoreHistory: { t: 't', gameId: 'gameId' },
  directory: { score: 'score', lastSeen: 'lastSeen' },
  tournaments: { date: 'date' }
};

/** Clé primaire de chaque magasin (archi §14.2). */
var KEY_PATHS = {
  games: 'gameId',
  scoreHistory: 'id',
  directory: 'peerId',
  tournaments: 'tournamentId'
};

export function openDB() {
  return new Promise(function (resolve, reject) {
    if (typeof indexedDB === 'undefined' || !indexedDB) {
      reject(new Error('IndexedDB indisponible'));
      return;
    }
    var req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = function () {
      var db = req.result;
      for (var i = 0; i < STORES.length; i++) {
        var name = STORES[i];
        var store = db.objectStoreNames.contains(name)
          ? req.transaction.objectStore(name)
          : db.createObjectStore(name, {
              keyPath: KEY_PATHS[name],
              autoIncrement: name === 'scoreHistory'
            });
        var idx = INDEXES[name];
        for (var key in idx) {
          if (Object.prototype.hasOwnProperty.call(idx, key) && !store.indexNames.contains(key)) {
            store.createIndex(key, idx[key]);
          }
        }
      }
    };
    req.onsuccess = function () { resolve(req.result); };
    req.onerror = function () { reject(req.error); };
  });
}

function run(storeName, mode, fn) {
  return openDB().then(function (db) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(storeName, mode);
      var store = tx.objectStore(storeName);
      var req = fn(store);
      var result = null;
      if (req) {
        req.onsuccess = function () { result = req.result; };
      }
      tx.oncomplete = function () { db.close(); resolve(result); };
      tx.onerror = function () { db.close(); reject(tx.error); };
      tx.onabort = function () { db.close(); reject(tx.error); };
    });
  });
}

export function put(storeName, value) {
  return run(storeName, 'readwrite', function (store) { return store.put(value); });
}

export function add(storeName, value) {
  return run(storeName, 'readwrite', function (store) { return store.add(value); });
}

export function get(storeName, key) {
  return run(storeName, 'readonly', function (store) { return store.get(key); });
}

export function getAll(storeName) {
  return run(storeName, 'readonly', function (store) { return store.getAll(); });
}

export function getByIndex(storeName, indexName, key) {
  return run(storeName, 'readonly', function (store) {
    return store.index(indexName).getAll(key);
  });
}

export function count(storeName) {
  return run(storeName, 'readonly', function (store) { return store.count(); });
}

export function del(storeName, key) {
  return run(storeName, 'readwrite', function (store) { return store.delete(key); });
}

export function clear(storeName) {
  return run(storeName, 'readwrite', function (store) { return store.clear(); });
}
