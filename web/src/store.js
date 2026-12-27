/*
 * Persistent storage for Fluorine Web.
 *
 * Primary backend: IndexedDB (large quota) so hundreds/thousands of recorded
 * glyphs do not hit the ~5MB localStorage quota ("the quota has been exceeded").
 * Points are stored compactly as [x, y, pressure] integer/2dp arrays (no `time`),
 * which shrinks the payload by an order of magnitude versus verbose objects.
 * Legacy localStorage data is read once and migrated; the legacy key is removed
 * after a successful IndexedDB write to free the old quota.
 * Falls back to localStorage (compact) when IndexedDB is unavailable.
 */
(function (global) {
  'use strict';

  const Fluorine = global.Fluorine || (global.Fluorine = {});
  const DB_NAME = 'fluorine-web-store';
  const STORE = 'kv';
  const KEY = 'state';
  const LEGACY_KEY = 'fluorine.web.v1';
  const IMPORTED_FONT_KEY = 'importedFont';

  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!global.indexedDB) {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const request = global.indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = function () {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () {
        dbPromise = null;
        reject(request.error || new Error('IndexedDB open failed'));
      };
      request.onblocked = function () {
        dbPromise = null;
        reject(new Error('IndexedDB blocked'));
      };
    });
    return dbPromise;
  }

  function idbGet(key) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(STORE, 'readonly');
        const rq = tx.objectStore(STORE).get(key || KEY);
        rq.onsuccess = function () { resolve(rq.result || null); };
        rq.onerror = function () { reject(rq.error); };
      });
    });
  }

  function idbPut(value, key, clearBase) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(STORE, 'readwrite');
        const store = tx.objectStore(STORE);
        store.put(value, key || KEY);
        // A fresh workspace and removal of its old base must commit together.
        if (clearBase) store.delete(IMPORTED_FONT_KEY);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
        tx.onabort = function () { reject(tx.error); };
      });
    });
  }

  function idbDelete(key) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).delete(key);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
        tx.onabort = function () { reject(tx.error); };
      });
    });
  }

  function round2(value) {
    return Math.round(value * 100) / 100;
  }

  /* ---- Gzip wrapper: keep large states far below storage limits ---- */
  function supportsCompression() {
    return typeof global.CompressionStream === 'function' &&
      typeof global.DecompressionStream === 'function' &&
      typeof global.Blob === 'function' &&
      typeof global.Response === 'function';
  }

  function bytesToBase64(bytes) {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return global.btoa(binary);
  }

  function base64ToBytes(text) {
    const binary = global.atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  async function encode(data) {
    const json = JSON.stringify(data);
    if (supportsCompression()) {
      try {
        const stream = new global.Blob([json]).stream()
          .pipeThrough(new global.CompressionStream('gzip'));
        const buffer = await new global.Response(stream).arrayBuffer();
        return { encoding: 'gzip', payload: bytesToBase64(new Uint8Array(buffer)) };
      } catch (error) {
        // Fall through to plain JSON.
      }
    }
    return { encoding: 'json', payload: json };
  }

  async function decode(value) {
    if (value && typeof value === 'object' && typeof value.encoding === 'string' &&
        typeof value.payload === 'string') {
      if (value.encoding === 'gzip') {
        if (!supportsCompression()) throw new Error('gzip storage unsupported');
        const bytes = base64ToBytes(value.payload);
        const stream = new global.Blob([bytes]).stream()
          .pipeThrough(new global.DecompressionStream('gzip'));
        const text = await new global.Response(stream).text();
        return JSON.parse(text);
      }
      if (value.encoding === 'json') return JSON.parse(value.payload);
    }
    return value;
  }

  // Compact wire format (version 4): points as [x, y, pressure] arrays.
  function compact(state) {
    const glyphs = {};
    for (const key of Object.keys(state.glyphs || {})) {
      const glyph = state.glyphs[key];
      glyphs[key] = {
        character: glyph.character,
        adjust: glyph.adjust,
        updatedAt: glyph.updatedAt,
        compressed: glyph.compressed === true,
        strokes: (glyph.strokes || []).map(function (stroke) {
          return {
            points: stroke.points.map(function (point) {
              return [
                Math.round(point.x),
                Math.round(point.y),
                Number.isFinite(point.pressure) ? round2(point.pressure) : null,
              ];
            }),
          };
        }),
      };
    }
    return {
      version: 4,
      paragraphText: state.paragraphText,
      paragraphName: state.paragraphName,
      strokeWidth: state.strokeWidth,
      penOnly: state.penOnly,
      smoothStroke: state.smoothStroke,
      canvasScale: state.canvasScale,
      previewFontSize: state.previewFontSize,
      importedAdjust: state.importedAdjust || {},
      removedBaseGlyphs: state.removedBaseGlyphs || {},
      fontMetadata: state.fontMetadata || {},
      glyphs: glyphs,
    };
  }

  // Expand back to the in-memory object form (version 3 shape) the app expects.
  function expand(obj) {
    if (!obj || typeof obj !== 'object') return null;
    if (Number(obj.version) >= 4 && obj.glyphs) {
      const glyphs = {};
      for (const key of Object.keys(obj.glyphs)) {
        const glyph = obj.glyphs[key];
        glyphs[key] = {
          character: glyph.character,
          adjust: glyph.adjust,
          updatedAt: glyph.updatedAt,
          compressed: glyph.compressed === true,
          strokes: (glyph.strokes || []).map(function (stroke) {
            return {
              points: (stroke.points || []).map(function (a) {
                return { x: a[0], y: a[1], pressure: a[2] == null ? undefined : a[2] };
              }),
            };
          }),
        };
      }
      return Object.assign({}, obj, { version: 3, glyphs: glyphs });
    }
    return obj;
  }

  // Base (底稿) font persistence: keep the imported TTF/OTF bytes so glyphs that
  // only exist in the base font survive a page reload / export after reopening.
  async function loadImportedFont() {
    try {
      const value = await idbGet(IMPORTED_FONT_KEY);
      if (value && value.buffer && typeof value.name === 'string') return value;
    } catch (error) {
      // IndexedDB unavailable: base font stays session-only.
    }
    return null;
  }

  async function saveImportedFont(entry) {
    try {
      await idbPut(entry, IMPORTED_FONT_KEY);
      return true;
    } catch (error) {
      return false;
    }
  }

  async function clearImportedFont() {
    try {
      await idbDelete(IMPORTED_FONT_KEY);
    } catch (error) {
      // ignore
    }
  }

  async function load() {
    try {
      const value = await idbGet();
      if (value) {
        const decoded = await decode(value);
        if (decoded) return expand(decoded);
      }
    } catch (error) {
      // IndexedDB unavailable/blocked: fall back to legacy localStorage.
    }
    try {
      const raw = global.localStorage && global.localStorage.getItem(LEGACY_KEY);
      if (raw) {
        const decoded = await decode(JSON.parse(raw));
        if (decoded) return expand(decoded);
      }
    } catch (error) {
      // Corrupt legacy data: start fresh.
    }
    return null;
  }

  // Saves are serialized: gzip is asynchronous, and without ordering an older
  // snapshot could finish after a newer one and overwrite it. That made glyphs
  // recorded just before a reload disappear from storage ("some characters
  // missing after reopening"). The compact snapshot is taken synchronously at
  // call time; writes then run strictly in call order so the newest state wins.
  let saveChain = Promise.resolve();
  let saveSequence = 0;
  let lastWrittenSequence = 0;

  function save(state, { clearBase = false } = {}) {
    const data = compact(state);
    const sequence = ++saveSequence;
    const run = saveChain.then(async function () {
      if (sequence < lastWrittenSequence) {
        return { ok: true, skipped: true };
      }
      const wrapped = await encode(data);
      if (sequence < lastWrittenSequence) {
        return { ok: true, skipped: true };
      }
      try {
        await idbPut(wrapped, KEY, clearBase);
        lastWrittenSequence = sequence;
        try { global.localStorage.removeItem(LEGACY_KEY); } catch (error) { /* ignore */ }
        return { ok: true, backend: 'indexeddb' };
      } catch (error) {
        // A fallback snapshot cannot supersede an existing IndexedDB workspace.
        if (clearBase && await openDB().catch(() => null)) return { ok: false, error };
        try {
          global.localStorage.setItem(LEGACY_KEY, JSON.stringify(wrapped));
          lastWrittenSequence = sequence;
          return { ok: true, backend: 'localstorage' };
        } catch (quotaError) {
          return { ok: false, error: quotaError };
        }
      }
    });
    saveChain = run.catch(function () { return null; });
    return run;
  }

  Fluorine.Store = {
    load: load,
    save: save,
    compact: compact,
    expand: expand,
    loadImportedFont: loadImportedFont,
    saveImportedFont: saveImportedFont,
    clearImportedFont: clearImportedFont,
  };
})(typeof window !== 'undefined' ? window : globalThis);
