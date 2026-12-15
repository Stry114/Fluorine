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
      request.onerror = function () { reject(request.error || new Error('IndexedDB open failed')); };
      request.onblocked = function () { reject(new Error('IndexedDB blocked')); };
    });
    return dbPromise;
  }

  function idbGet() {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(STORE, 'readonly');
        const rq = tx.objectStore(STORE).get(KEY);
        rq.onsuccess = function () { resolve(rq.result || null); };
        rq.onerror = function () { reject(rq.error); };
      });
    });
  }

  function idbPut(value) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(value, KEY);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
        tx.onabort = function () { reject(tx.error); };
      });
    });
  }

  function round2(value) {
    return Math.round(value * 100) / 100;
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

  async function load() {
    try {
      const value = await idbGet();
      if (value) return expand(value);
    } catch (error) {
      // IndexedDB unavailable/blocked: fall back to legacy localStorage.
    }
    try {
      const raw = global.localStorage && global.localStorage.getItem(LEGACY_KEY);
      if (raw) return JSON.parse(raw);
    } catch (error) {
      // Corrupt legacy data: start fresh.
    }
    return null;
  }

  async function save(state) {
    const data = compact(state);
    try {
      await idbPut(data);
      try { global.localStorage.removeItem(LEGACY_KEY); } catch (error) { /* ignore */ }
      return { ok: true, backend: 'indexeddb' };
    } catch (error) {
      try {
        global.localStorage.setItem(LEGACY_KEY, JSON.stringify(data));
        return { ok: true, backend: 'localstorage' };
      } catch (quotaError) {
        return { ok: false, error: quotaError };
      }
    }
  }

  Fluorine.Store = {
    load: load,
    save: save,
    compact: compact,
    expand: expand,
  };
})(typeof window !== 'undefined' ? window : globalThis);