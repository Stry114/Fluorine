/* Fluorine Web — application controller. */
(function () {
  'use strict';

  const F = window.Fluorine;
  const DEFAULT_STROKE_WIDTH = 80;
  const DEFAULT_PREVIEW_FONT_SIZE = 60;
  const DEFAULT_SMOOTH_STRENGTH = 50;
  const DEFAULT_FONT_METADATA = Object.freeze({
    familyName: 'Fluorine Hand',
    cjkFamily: '氟手写',
    version: '1.000',
    designer: '',
    copyright: '',
  });
  const EXPORT_SAMPLE_EN = 'The quick brown fox jumps over the lazy dog.';
  const EXPORT_SAMPLE_ZH = '生活就像海洋，只有意志坚定的人才能到达彼岸。';
  const TRACKPAD_SIZE = { width: 1, height: 1 };
  const PREVIEW_SELECTION_DRAG_THRESHOLD = 12;

  function defaultFontMetadata() {
    return Object.assign({}, DEFAULT_FONT_METADATA);
  }

  function cleanFontMetadataText(value, maxLength) {
    return typeof value === 'string'
      ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength)
      : '';
  }

  function normalizeFontMetadata(value) {
    const source = value && typeof value === 'object' ? value : {};
    const familyName = cleanFontMetadataText(source.familyName, 64) || DEFAULT_FONT_METADATA.familyName;
    const cjkFamily = cleanFontMetadataText(source.cjkFamily, 64) || DEFAULT_FONT_METADATA.cjkFamily;
    let version = cleanFontMetadataText(source.version, 24) || DEFAULT_FONT_METADATA.version;
    if (!/^\d+(?:\.\d+){0,2}$/.test(version)) version = DEFAULT_FONT_METADATA.version;
    return {
      familyName: familyName,
      cjkFamily: cjkFamily,
      version: version,
      designer: cleanFontMetadataText(source.designer, 80),
      copyright: cleanFontMetadataText(source.copyright, 160),
    };
  }

  const els = {
    appShell: document.getElementById('appShell'),
    onboardCard: document.getElementById('onboardCard'),
    onboardLoading: document.getElementById('onboardLoading'),
    onboardLoadingMark: document.getElementById('onboardLoadingMark'),
    onboardLoadingTitle: document.getElementById('onboardLoadingTitle'),
    onboardLoadingHint: document.getElementById('onboardLoadingHint'),
    onboardRetry: document.getElementById('onboardRetry'),
    onboardStep2Title: document.getElementById('onboardStep2Title'),
    onboardStep2Desc: document.getElementById('onboardStep2Desc'),
    officebar: document.getElementById('officebar'),
    openTextButton: document.getElementById('openTextButton'),
    textFileInput: document.getElementById('textFileInput'),
    openFontButton: document.getElementById('openFontButton'),
    fontFileInput: document.getElementById('fontFileInput'),
    backupButton: document.getElementById('backupButton'),
    restoreButton: document.getElementById('restoreButton'),
    restoreInput: document.getElementById('restoreInput'),
    diagnosticsToggle: document.getElementById('diagnosticsToggle'),
    exportButton: document.getElementById('exportButton'),
    saveButtonTop: document.getElementById('saveButtonTop'),
    helpButtonTop: document.getElementById('helpButtonTop'),
    helpButtonFile: document.getElementById('helpButtonFile'),
    helpDialog: document.getElementById('helpDialog'),
    helpDialogCard: document.getElementById('helpDialogCard'),
    helpCloseButton: document.getElementById('helpCloseButton'),
    helpDoneButton: document.getElementById('helpDoneButton'),
    openMetadataButton: document.getElementById('openMetadataButton'),
    metadataDialog: document.getElementById('metadataDialog'),
    metadataDialogCard: document.getElementById('metadataDialogCard'),
    metadataCloseButton: document.getElementById('metadataCloseButton'),
    metadataCancelButton: document.getElementById('metadataCancelButton'),
    metadataSaveButton: document.getElementById('metadataSaveButton'),
    metadataFamilyInput: document.getElementById('metadataFamilyInput'),
    metadataCjkFamilyInput: document.getElementById('metadataCjkFamilyInput'),
    metadataVersionInput: document.getElementById('metadataVersionInput'),
    metadataDesignerInput: document.getElementById('metadataDesignerInput'),
    metadataCopyrightInput: document.getElementById('metadataCopyrightInput'),
    metadataCharacterCount: document.getElementById('metadataCharacterCount'),
    fontInfoFamily: document.getElementById('fontInfoFamily'),
    fontInfoCjkFamily: document.getElementById('fontInfoCjkFamily'),
    fontInfoVersion: document.getElementById('fontInfoVersion'),
    fontInfoDesigner: document.getElementById('fontInfoDesigner'),
    fontInfoCopyright: document.getElementById('fontInfoCopyright'),
    fontInfoCharacterCount: document.getElementById('fontInfoCharacterCount'),
    fontInfoOwnCount: document.getElementById('fontInfoOwnCount'),
    fontInfoBaseCount: document.getElementById('fontInfoBaseCount'),
    fontInfoMissingCount: document.getElementById('fontInfoMissingCount'),
    exportPage: document.getElementById('exportPage'),
    exportClose: document.getElementById('exportClose'),
    exportConfirmButton: document.getElementById('exportConfirmButton'),
    fillFontButton: document.getElementById('fillFontButton'),
    fillFontInput: document.getElementById('fillFontInput'),
    fillFontName: document.getElementById('fillFontName'),
    exportPreviewEn: document.getElementById('exportPreviewEn'),
    exportPreviewZh: document.getElementById('exportPreviewZh'),
    docDialog: document.getElementById('docDialog'),
    docDialogCard: document.getElementById('docDialogCard'),
    docCloseButton: document.getElementById('docCloseButton'),
    docDoneButton: document.getElementById('docDoneButton'),
    docChooseFileButton: document.getElementById('docChooseFileButton'),
    docPresetDefault: document.getElementById('docPresetDefault'),
    docPresetDrugs: document.getElementById('docPresetDrugs'),
    docTextInfo: document.getElementById('docTextInfo'),
    paragraphInput: document.getElementById('paragraphInput'),
    startNextButton: document.getElementById('startNextButton'),
    selectionHint: document.getElementById('selectionHint'),
    selectionCount: document.getElementById('selectionCount'),
    paragraphPreview: document.getElementById('paragraphPreview'),
    paragraphPreviewText: document.getElementById('paragraphPreviewText'),
    baselineRule: document.getElementById('baselineRule'),
    queueCount: document.getElementById('queueCount'),
    queueChips: document.getElementById('queueChips'),
    statusLine: document.getElementById('statusLine'),
    targetCharacter: document.getElementById('targetCharacter'),
    targetProgress: document.getElementById('targetProgress'),
    undoStrokeButton: document.getElementById('undoStrokeButton'),
    clearStrokesButton: document.getElementById('clearStrokesButton'),
    resetAllButton: document.getElementById('resetAllButton'),
    confirmButton: document.getElementById('confirmButton'),
    writingCanvas: document.getElementById('writingCanvas'),
    correctionCanvas: document.getElementById('correctionCanvas'),
    correctionStats: document.getElementById('correctionStats'),
    lastPointerBadge: document.getElementById('lastPointerBadge'),
    strokeWidthInput: document.getElementById('strokeWidthInput'),
    strokeWidthValue: document.getElementById('strokeWidthValue'),
    previewFontSizeInput: document.getElementById('previewFontSizeInput'),
    previewFontSizeValue: document.getElementById('previewFontSizeValue'),
    floatToolbar: document.getElementById('floatToolbar'),
    writingCoach: document.getElementById('writingCoach'),
    alignDraftButton: document.getElementById('alignDraftButton'),
    writingCoachText: document.getElementById('writingCoachText'),
    ftConfirm: document.getElementById('ftConfirm'),
    ftUndo: document.getElementById('ftUndo'),
    ftRewrite: document.getElementById('ftRewrite'),
    ftUp: document.getElementById('ftUp'),
    ftDown: document.getElementById('ftDown'),
    ftLeft: document.getElementById('ftLeft'),
    ftRight: document.getElementById('ftRight'),
    ftBigger: document.getElementById('ftBigger'),
    ftSmaller: document.getElementById('ftSmaller'),
    moveUpButton: document.getElementById('moveUpButton'),
    moveDownButton: document.getElementById('moveDownButton'),
    moveLeftButton: document.getElementById('moveLeftButton'),
    moveRightButton: document.getElementById('moveRightButton'),
    scaleDownButton: document.getElementById('scaleDownButton'),
    scaleUpButton: document.getElementById('scaleUpButton'),
    alignCurrentButton: document.getElementById('alignCurrentButton'),
    alignAllButton: document.getElementById('alignAllButton'),
    fontSizeSmallerButton: document.getElementById('fontSizeSmallerButton'),
    fontSizeBiggerButton: document.getElementById('fontSizeBiggerButton'),
    strokeThinnerButton: document.getElementById('strokeThinnerButton'),
    strokeThickerButton: document.getElementById('strokeThickerButton'),
    penOnlyInput: document.getElementById('penOnlyInput'),
    smoothInput: document.getElementById('smoothInput'),
    smoothStrengthInput: document.getElementById('smoothStrengthInput'),
    smoothStrengthValue: document.getElementById('smoothStrengthValue'),
    onboarding: document.getElementById('onboarding'),
    onboardWelcome: document.getElementById('onboardWelcome'),
    onboardWelcomeStart: document.getElementById('onboardWelcomeStart'),
    onboardDeviceNote: document.getElementById('onboardDeviceNote'),
    onboardStep1: document.getElementById('onboardStep1'),
    onboardStep2: document.getElementById('onboardStep2'),
    onboardContinue: document.getElementById('onboardContinue'),
    onboardFont: document.getElementById('onboardFont'),
    onboardFresh: document.getElementById('onboardFresh'),
    onboardOpenDoc: document.getElementById('onboardOpenDoc'),
    onboardDefault: document.getElementById('onboardDefault'),
    onboardDrugs: document.getElementById('onboardDrugs'),
    removeFontButton: document.getElementById('removeFontButton'),
    shareButton: document.getElementById('shareButton'),
    diagPanel: document.getElementById('diagPanel'),
    diagPointerType: document.getElementById('diagPointerType'),
    diagPressure: document.getElementById('diagPressure'),
    diagTilt: document.getElementById('diagTilt'),
    diagAngles: document.getElementById('diagAngles'),
    diagCoalesced: document.getElementById('diagCoalesced'),
    diagRate: document.getElementById('diagRate'),
    diagHover: document.getElementById('diagHover'),
    diagTouchType: document.getElementById('diagTouchType'),
    toast: document.getElementById('toast'),
  };

  const canvas = els.writingCanvas;
  const ctx = canvas.getContext('2d');
  const canvasMetrics = { width: 0, height: 0, dpr: 1 };
  const correctionCanvas = els.correctionCanvas;
  const correctionCtx = correctionCanvas.getContext('2d');
  const correctionMetrics = { width: 0, height: 0, dpr: 1 };
  // Notebook strip geometry in CSS pixels, recomputed on layout changes.
  let notebook = { width: 0, height: 0, cellSize: 0, cellLeft: 0, baselineY: 0, padTop: 0 };
  let previewFontFamily = '';
  let currentAdjust = F.NotebookMetrics.defaultAdjust();
  let lastAdjustTarget = null;

  function defaultState() {
    return {
      version: 3,
      paragraphText: '',
      paragraphName: '',
      glyphs: {},
      strokeWidth: DEFAULT_STROKE_WIDTH,
      penOnly: true,
      smoothStroke: true,
      smoothStrength: DEFAULT_SMOOTH_STRENGTH,
      canvasScale: 0.5,
      previewFontSize: DEFAULT_PREVIEW_FONT_SIZE,
      importedAdjust: {},
      removedBaseGlyphs: {},
      fontMetadata: defaultFontMetadata(),
    };
  }

  // Version 1 stored canvas coordinates top-down, which made glyphs appear
  // vertically flipped in the generated font. Version 2 stores font-space
  // coordinates (y up); old backups/stored state are flipped once on load.
  function flipStoredGlyphY(glyph) {
    const guide = F.WritingGuide.square(glyph.trackpadSize || TRACKPAD_SIZE);
    for (const stroke of glyph.strokes) {
      for (const point of stroke.points) {
        if (Number.isFinite(point.y)) {
          point.y = guide.y + (guide.height - (point.y - guide.y));
        }
      }
    }
  }

  function clampStrokeWidth(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return DEFAULT_STROKE_WIDTH;
    return Math.min(100, Math.max(20, number));
  }

  function clampCanvasScale(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 0.5;
    return Math.min(1, Math.max(0.2, number));
  }

  function clampPreviewFontSize(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return DEFAULT_PREVIEW_FONT_SIZE;
    return Math.min(96, Math.max(16, Math.round(number)));
  }

  function clampSmoothStrength(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return DEFAULT_SMOOTH_STRENGTH;
    return Math.min(90, Math.max(0, Math.round(number)));
  }

  // Shared by the slider and the ribbon's 细/粗 buttons.
  function updateStrokeWidth(value) {
    state.strokeWidth = clampStrokeWidth(value);
    if (draftStrokes.length) scheduleDraftCheck();
    els.strokeWidthInput.value = String(state.strokeWidth);
    els.strokeWidthValue.textContent = String(state.strokeWidth);
    scheduleRibbonOverflow();
    scheduleSave();
    redrawCanvas();
    if (normalizeTimer) clearTimeout(normalizeTimer);
    normalizeTimer = setTimeout(function () {
      normalizeTimer = null;
      refreshNormalized();
      if (previewTimer) clearTimeout(previewTimer);
      previewTimer = setTimeout(function () {
        previewTimer = null;
        rebuildPreviewFont();
      }, 120);
      renderTarget();
      renderQueue();
      renderStats();
    }, 80);
  }

  // Shared by the slider and the ribbon's 字号放大/缩小 buttons.
  function updatePreviewFontSize(value) {
    state.previewFontSize = clampPreviewFontSize(value);
    els.previewFontSizeInput.value = String(state.previewFontSize);
    els.previewFontSizeValue.textContent = state.previewFontSize + 'px';
    scheduleRibbonOverflow();
    scheduleSave();
    applyPreviewFontSize();
    updateCanvasSize();
  }

  function buildState(parsed) {
    try {
      if (!parsed || typeof parsed !== 'object') return defaultState();
      const sourceVersion = Number(parsed.version) || 1;
      const loaded = defaultState();
      if (typeof parsed.paragraphText === 'string') loaded.paragraphText = parsed.paragraphText;
      if (typeof parsed.paragraphName === 'string') loaded.paragraphName = parsed.paragraphName;
      loaded.fontMetadata = normalizeFontMetadata(parsed.fontMetadata);
      if (parsed.removedBaseGlyphs && typeof parsed.removedBaseGlyphs === 'object') {
        for (const key of Object.keys(parsed.removedBaseGlyphs)) {
          if (parsed.removedBaseGlyphs[key] && F.isSingleScalar(key)) loaded.removedBaseGlyphs[key] = true;
        }
      }
      if (parsed.glyphs && typeof parsed.glyphs === 'object') {
        for (const key of Object.keys(parsed.glyphs)) {
          const record = parsed.glyphs[key];
          if (!record || typeof record !== 'object') continue;
          if (!Array.isArray(record.strokes) || !record.strokes.length) continue;
          const validStrokes = record.strokes.filter(function (stroke) {
            return stroke && Array.isArray(stroke.points) && stroke.points.length > 0 &&
              stroke.points.every(function (point) {
                return point && Number.isFinite(point.x) && Number.isFinite(point.y);
              });
          });
          if (!validStrokes.length) continue;
          loaded.glyphs[key] = {
            character: key,
            strokes: validStrokes,
            trackpadSize: record.trackpadSize &&
              Number.isFinite(record.trackpadSize.width) &&
              Number.isFinite(record.trackpadSize.height)
              ? { width: record.trackpadSize.width, height: record.trackpadSize.height }
              : TRACKPAD_SIZE,
            adjust: F.NotebookMetrics.clampAdjust(record.adjust),
            compressed: record.compressed === true,
            updatedAt: typeof record.updatedAt === 'string'
              ? record.updatedAt
              : new Date().toISOString(),
          };
        }
      }
      loaded.strokeWidth = clampStrokeWidth(parsed.strokeWidth);
      loaded.penOnly = parsed.penOnly !== false;
      loaded.smoothStroke = parsed.smoothStroke !== false;
      loaded.smoothStrength = clampSmoothStrength(parsed.smoothStrength);
      loaded.canvasScale = clampCanvasScale(parsed.canvasScale);
      loaded.previewFontSize = clampPreviewFontSize(parsed.previewFontSize);
      if (parsed.importedAdjust && typeof parsed.importedAdjust === 'object') {
        for (const key of Object.keys(parsed.importedAdjust)) {
          loaded.importedAdjust[key] = F.NotebookMetrics.clampAdjust(parsed.importedAdjust[key]);
        }
      }
      if (sourceVersion < 3) {
        for (const key of Object.keys(loaded.glyphs)) {
          const glyph = loaded.glyphs[key];
          if (sourceVersion < 2) flipStoredGlyphY(glyph);
          glyph.strokes = F.NotebookMetrics.migrateGuideStrokes(glyph.strokes, glyph.trackpadSize);
          delete glyph.trackpadSize;
        }
        loaded.version = 3;
      }
      return loaded;
    } catch (error) {
      return defaultState();
    }
  }

  let state = defaultState();
  let normalizedGlyphs = {};
  let importedFont = null;
  let previewFace = null;
  let previewGeneration = 0;
  let previewFaceFamily = '';
  let basePreviewFace = null;
  let basePreviewFamily = '';
  let basePreviewGeneration = 0;
  let basePreviewSource = null;
  let basePreviewBuildingSource = null;
  let importedFontBuffer = null;

  // Position-faithful editing: editIndex is the exact occurrence being edited.
  let editIndex = -1;
  let sessionPositions = null;
  let sessionCursor = 0;
  let sessionIsRerecord = false;

  let draftCheckTimer = null;
  let draftDrift = '';
  let draftStrokes = [];
  let currentStroke = null;
  let smoothLast = null;
  let exportFillMode = 'blank';
  let exportFillFont = null;
  let exportFillFamily = '';
  let exportFillFace = null;
  let exportFillGeneration = 0;
  let activePointerId = null;
  let activePointerType = null;
  let lastExportFile = null;
  let lastPreviewSelection = '';
  let lastTextareaSelection = '';
  let previewSelectionStart = -1;
  let previewSelectionEnd = -1;
  let previewSelectionDrag = null;
  let suppressNextPreviewClick = false;
  let docDialogShowsDefault = false;
  let helpDialogReturnFocus = null;
  let metadataDialogReturnFocus = null;

  let normalizeTimer = null;
  let previewTimer = null;
  let saveTimer = null;
  let toastTimer = null;
  let correctionFrame = null;

  function toast(message, isError, durationMs = 2600) {
    els.toast.textContent = message;
    els.toast.classList.add('is-visible');
    els.toast.classList.toggle('is-error', Boolean(isError));
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      els.toast.classList.remove('is-visible');
    }, durationMs);
  }

  // Animate only meaningful changes, never the canvas that receives pen input.
  function revealChange(element) {
    if (!element.animate || !els.onboarding.hidden ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    element.animate([
      { opacity: 0.45, translate: '0 5px' },
      { opacity: 1, translate: '0 0' },
    ], { duration: 220, easing: 'cubic-bezier(.2,.8,.25,1)' });
  }

  function setStatus(message) {
    if (message && message !== els.statusLine.textContent) revealChange(els.statusLine);
    els.statusLine.textContent = message || '';
  }

  function isBaseGlyphRemoved(character) {
    return Boolean(state.removedBaseGlyphs && state.removedBaseGlyphs[character]);
  }

  function hasBaseGlyph(character) {
    return Boolean(importedFont && !isBaseGlyphRemoved(character) && importedFont.hasGlyph(character));
  }

  function hasGlyph(character) {
    const record = state.glyphs[character];
    if (record && record.strokes && record.strokes.length) return true;
    return hasBaseGlyph(character);
  }

  function hasAnyGlyph() {
    if (characterCount() > 0) return true;
    if (!importedFont) return false;
    return importedFont.supportedBMPCharacters().some(function (character) {
      return !isBaseGlyphRemoved(character);
    });
  }

  // Imported (base) glyph contours with the per-character fine-tuning applied,
  // so nudging an imported character works just like a recorded one.
  function adjustedImportedGlyph(character) {
    if (!importedFont) return null;
    const glyph = importedFont.glyph(character);
    if (!glyph) return null;
    return F.NotebookMetrics.adjustImportedGlyph(glyph, state.importedAdjust[character]);
  }

  // Alignment and export use the same bounded subset for very large fonts.
  function baseCharactersForFont() {
    if (!importedFont) return [];
    const supported = importedFont.supportedBMPCharacters();
    if (supported.length <= 6000) return supported;
    return new Set([' ', ...uniqueVisibleCharacters(sourceText()),
      ...Object.keys(state.importedAdjust), ...F.DefaultCharset.characters]);
  }

  function importedGlyphsForFont() {
    const result = {};
    for (const character of baseCharactersForFont()) {
      if (isBaseGlyphRemoved(character)) continue;
      const recorded = state.glyphs[character];
      if (recorded && recorded.strokes && recorded.strokes.length) continue;
      const glyph = adjustedImportedGlyph(character);
      if (glyph) result[character] = glyph;
    }
    return result;
  }

  // When no document is open, fall back to the built-in common-character list
  // (digits + letters + symbols + frequency-ordered hanzi) as the input sequence.
  function sourceText() {
    return state.paragraphText.trim() ? state.paragraphText : F.DefaultCharset.sequence;
  }

  function missingCharacters() {
    return F.ParagraphPlanner.missingCharacters(sourceText(), hasGlyph);
  }

  function uniqueVisibleCharacters(text) {
    return F.ParagraphPlanner.uniqueVisibleCharacters(text);
  }

  function sourceChars() {
    return Array.from(sourceText());
  }

  function targetCharacter() {
    const chars = sourceChars();
    if (editIndex >= 0 && editIndex < chars.length) return chars[editIndex];
    return null;
  }

  function isVisibleSingle(ch) {
    const cp = ch.codePointAt(0);
    return F.isSingleScalar(ch) && cp >= 0x20 && cp <= 0xffff && !F.isWhitespaceOrNewline(cp);
  }

  function nextUnrecordedFrom(start, wrap) {
    const chars = sourceChars();
    const n = chars.length;
    for (let i = Math.max(0, start); i < n; i += 1) {
      if (isVisibleSingle(chars[i]) && !hasGlyph(chars[i])) return i;
    }
    if (wrap) {
      for (let i = 0; i < Math.min(Math.max(0, start), n); i += 1) {
        if (isVisibleSingle(chars[i]) && !hasGlyph(chars[i])) return i;
      }
    }
    return -1;
  }

  function firstOccurrence(character, from) {
    const chars = sourceChars();
    const start = Math.max(0, from || 0);
    for (let i = start; i < chars.length; i += 1) if (chars[i] === character) return i;
    for (let i = 0; i < start; i += 1) if (chars[i] === character) return i;
    return -1;
  }

  function firstUnrecordedOccurrence(character) {
    const chars = sourceChars();
    for (let i = 0; i < chars.length; i += 1) {
      if (chars[i] === character && !hasGlyph(character)) return i;
    }
    return -1;
  }

  function resetSessionToFirstMissing() {
    clearPreviewSelection();
    sessionPositions = null;
    sessionCursor = 0;
    sessionIsRerecord = false;
    editIndex = nextUnrecordedFrom(0, false);
  }

  function characterCount() {
    return Object.keys(state.glyphs).length;
  }

  let lastSaveErrorAt = 0;

  async function saveStateNow() {
    const result = await F.Store.save(state);
    if (!result.ok) {
      const now = Date.now();
      if (now - lastSaveErrorAt > 15000) {
        lastSaveErrorAt = now;
        toast('本地保存失败（存储配额已满）：请先“备份 JSON”，或清理浏览器站点数据后重试。' +
          (result.error && result.error.message ? ' ' + result.error.message : ''), true);
      }
    }
    return result.ok;
  }

  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      saveTimer = null;
      saveStateNow();
    }, 250);
  }

  function buildMetricsFor(key) {
    const record = state.glyphs[key];
    if (!record || !record.strokes || !record.strokes.length) return null;
    try {
      // Notebook geometry preserves the written position/size; no auto-correction.
      return F.NotebookMetrics.buildGlyph(record.strokes, state.strokeWidth, record.adjust);
    } catch (error) {
      console.warn('notebook metrics failed for', key, error);
      return null;
    }
  }

  function refreshNormalized(onlyKey) {
    if (onlyKey) {
      const metrics = buildMetricsFor(onlyKey);
      if (metrics) normalizedGlyphs[onlyKey] = metrics;
      return;
    }
    const next = {};
    for (const key of Object.keys(state.glyphs)) {
      const metrics = buildMetricsFor(key);
      if (metrics) next[key] = metrics;
    }
    normalizedGlyphs = next;
  }

  const PREVIEW_FALLBACK_FONT = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

  // Font stack: dynamic recorded-glyph face, then the static base (imported)
  // face, then the system fallback.
  function updatePreviewFontStack() {
    const parts = [];
    if (previewFaceFamily) parts.push('"' + previewFaceFamily + '"');
    if (basePreviewFamily) parts.push('"' + basePreviewFamily + '"');
    parts.push(PREVIEW_FALLBACK_FONT);
    previewFontFamily = parts.join(', ');
    els.paragraphPreview.style.fontFamily = previewFontFamily;
    updateCanvasSize();
    renderExportPreviews();
  }

  function applyPreviewFontFamily(family) {
    previewFaceFamily = family || '';
    updatePreviewFontStack();
  }

  // Imported glyphs that carry a non-default nudge: kept in the small dynamic
  // preview face so adjusting them does not rebuild the large base face.
  function previewImportedOverrides() {
    const result = {};
    if (!importedFont) return result;
    if (state.importedAdjust) {
      for (const ch of Object.keys(state.importedAdjust)) {
        if (isBaseGlyphRemoved(ch)) continue;
        const record = state.glyphs[ch];
        if (record && record.strokes && record.strokes.length) continue;
        const adjust = F.NotebookMetrics.clampAdjust(state.importedAdjust[ch]);
        if (adjust.dx === 0 && adjust.dy === 0 && adjust.scale === 1 && !adjust.trailing) continue;
        const glyph = adjustedImportedGlyph(ch);
        if (glyph) result[ch] = glyph;
      }
    }
    return result;
  }

  // The base (底稿) preview face is created directly from the imported font
  // bytes, so it contains EVERY glyph of the base font. Earlier versions built
  // a subset from the current paragraph + a small ASCII list: characters that
  // were pasted into the text later, or base glyphs outside the paragraph,
  // stayed in the system fallback font until some action rebuilt the face, and
  // were dropped from exports. A raw FontFace also preserves the original
  // outlines instead of using the flattened copies.
  function baseImportedGlyphsForPreview() {
    const result = {};
    if (!importedFont) return result;
    for (const ch of importedFont.supportedBMPCharacters()) {
      const glyph = importedFont.glyph(ch);
      if (glyph) result[ch] = glyph;
    }
    return result;
  }

  function clearBasePreviewFont() {
    basePreviewSource = null;
    basePreviewBuildingSource = null;
    if (basePreviewFace) {
      try { document.fonts.delete(basePreviewFace); } catch (error) { /* ignore */ }
      basePreviewFace = null;
    }
    basePreviewFamily = '';
  }

  function ensureBasePreviewFont() {
    if (!importedFont) {
      clearBasePreviewFont();
      return;
    }
    const source = importedFont;
    if (basePreviewFamily && basePreviewSource === source) return;
    if (basePreviewBuildingSource === source) return;
    basePreviewBuildingSource = source;
    const family = 'Fluorine Base ' + (++basePreviewGeneration);
    const supportedCount = importedFont.supportedBMPCharacters().length;
    let buffer = null;
    if (supportedCount <= 6000) {
      // Typical base fonts are rebuilt from all outlines: the builder enforces
      // the 1/5-em minimum advance width, so tiny dots / punctuation stay
      // clickable in the preview. Every base glyph is included.
      const glyphs = baseImportedGlyphsForPreview();
      if (!Object.keys(glyphs).length) {
        basePreviewBuildingSource = null;
        return;
      }
      let built;
      try {
        built = F.TrueTypeFontBuilder.makeFontData({
          document: { version: 1, glyphs: {} },
          importedGlyphs: glyphs,
          familyName: family,
          now: new Date(),
        });
      } catch (error) {
        basePreviewBuildingSource = null;
        return;
      }
      buffer = built.data.buffer.slice(
        built.data.byteOffset,
        built.data.byteOffset + built.data.byteLength
      );
    } else {
      // Very large base fonts: use the original bytes (all glyphs, original
      // metrics) rather than rebuilding tens of thousands of outlines.
      buffer = importedFontBuffer;
      if (!buffer) {
        basePreviewBuildingSource = null;
        return;
      }
    }
    let face;
    try {
      face = new FontFace(family, buffer.slice(0));
    } catch (error) {
      basePreviewBuildingSource = null;
      return;
    }
    face.load().then(function (loaded) {
      if (basePreviewBuildingSource === source) basePreviewBuildingSource = null;
      if (importedFont !== source) return;
      if (basePreviewFace) {
        try { document.fonts.delete(basePreviewFace); } catch (error) { /* ignore */ }
      }
      try { document.fonts.add(loaded); } catch (error) { /* ignore */ }
      basePreviewFace = loaded;
      basePreviewFamily = family;
      basePreviewSource = source;
      updatePreviewFontStack();
      // If the dynamic preview face has not loaded yet, its own load will
      // call updatePreviewFontStack() with the current base family.
    }).catch(function () {
      if (basePreviewBuildingSource === source) basePreviewBuildingSource = null;
      // Retry once shortly in case the font engine was busy / temporarily
      // refused to load the face; otherwise the next action will retry.
      setTimeout(function () {
        if (importedFont === source && basePreviewSource !== source) ensureBasePreviewFont();
      }, 1200);
    });
  }

  function applyPreviewFontSize() {
    els.paragraphPreview.style.fontSize = state.previewFontSize + 'px';
  }

  function clearPreviewFace() {
    previewGeneration += 1;
    if (previewFace) {
      try {
        document.fonts.delete(previewFace);
      } catch (error) {
        // Ignore removal failures.
      }
      previewFace = null;
    }
    applyPreviewFontFamily(null);
  }

  function rebuildPreviewFont() {
    if (previewTimer) {
      clearTimeout(previewTimer);
      previewTimer = null;
    }
    const generation = ++previewGeneration;

    if (importedFont) ensureBasePreviewFont();
    const overrides = previewImportedOverrides();
    const recordedCount = Object.keys(state.glyphs).filter(function (key) {
      const record = state.glyphs[key];
      return record && record.strokes && record.strokes.length;
    }).length;
    if (!recordedCount && !Object.keys(overrides).length) {
      // Imported-only (or empty): the static base face (if any) handles it.
      clearPreviewFace();
      renderParagraphPreview();
      return;
    }

    let font;
    try {
      font = F.TrueTypeFontBuilder.makeFontData({
        document: { version: 1, glyphs: state.glyphs },
        importedGlyphs: overrides,
        normalizedGlyphs: normalizedGlyphs,
        familyName: 'Fluorine Preview ' + generation,
        now: new Date(),
      });
    } catch (error) {
      clearPreviewFace();
      setStatus('预览字体生成失败：' + (error && error.message ? error.message : error));
      renderParagraphPreview();
      return;
    }

    const family = font.familyName;
    let face;
    try {
      const buffer = font.data.buffer.slice(
        font.data.byteOffset,
        font.data.byteOffset + font.data.byteLength
      );
      face = new FontFace(family, buffer);
    } catch (error) {
      setStatus('浏览器不支持字体预览：' + (error && error.message ? error.message : error));
      return;
    }

    face.load().then(function (loadedFace) {
      if (generation !== previewGeneration) return;
      try {
        document.fonts.add(loadedFace);
      } catch (error) {
        // A face that fails to add cannot be used for preview.
      }
      if (previewFace) {
        try {
          document.fonts.delete(previewFace);
        } catch (error) {
          // Ignore.
        }
      }
      previewFace = loadedFace;
      applyPreviewFontFamily(family);
    }).catch(function (error) {
      if (generation !== previewGeneration) return;
      console.warn('preview font failed to load', error);
      setStatus('预览字体加载失败，段落仍显示系统回退字形。');
    });
  }

  function renderParagraphPreview() {
    const preview = els.paragraphPreviewText;
    preview.textContent = '';
    const text = sourceText();

    if (!text.trim()) {
      const placeholder = document.createElement('div');
      placeholder.className = 'preview-placeholder';
      placeholder.textContent = '打开或输入文段后，这里会用你写好的字形实时排版，并直接在方框内书写。';
      preview.appendChild(placeholder);
      return;
    }

    const fragment = document.createDocumentFragment();
    const chars = Array.from(text);
    for (let position = 0; position < chars.length; position += 1) {
      const character = chars[position];
      const codePoint = character.codePointAt(0);
      const isWhitespace = F.isWhitespaceOrNewline(codePoint);
      if (isWhitespace) {
        fragment.appendChild(document.createTextNode(character));
        continue;
      }
      if (codePoint > 0xffff) {
        // ParagraphPlanner ignores non-BMP characters; keep them as plain text.
        fragment.appendChild(document.createTextNode(character));
        continue;
      }
      const span = document.createElement('span');
      span.className = 'preview-char';
      const record = state.glyphs[character];
      const ownRecorded = Boolean(record && record.strokes && record.strokes.length);
      const recorded = ownRecorded || hasBaseGlyph(character);
      if (!recorded) {
        span.classList.add('missing');
        // A deleted base glyph must bypass both preview faces so the normal
        // missing-character fallback (system default glyph) is shown.
        if (isBaseGlyphRemoved(character)) span.style.fontFamily = PREVIEW_FALLBACK_FONT;
      } else if (!ownRecorded) span.classList.add('base-only');
      const isTarget = position === editIndex && codePoint <= 0xffff;
      if (isTarget) {
        span.classList.add('is-target');
      }
      span.dataset.character = character;
      span.dataset.index = String(position);
      // The target renders as a normal character (same style, natural advance);
      // the overlay box only marks its position.
      span.textContent = character;
      span.title = ownRecorded
        ? '重新录入：' + character
        : (recorded
          ? '底稿字形：' + character + '（可重新录入）'
          : '录入：' + character);
      fragment.appendChild(span);
      if (isTarget) {
        // Empty inline that measures the baseline without changing line breaks.
        const probe = document.createElement('i');
        probe.className = 'baseline-probe';
        probe.setAttribute('aria-hidden', 'true');
        span.appendChild(probe);
      }
    }
    preview.appendChild(fragment);
    markEditLine();
    if (previewSelectionStart >= 0) applyPreviewSelectionClasses();
  }

  // Gray out every character on the line that contains the editing target.
  function markEditLine() {
    const spans = Array.from(els.paragraphPreviewText.querySelectorAll('.preview-char'));
    for (const span of spans) span.classList.remove('edit-line');
    const target = spans.find(function (s) { return s.classList.contains('is-target'); });
    if (!target) return;
    const lineTop = target.offsetTop;
    for (const span of spans) {
      if (span.offsetTop === lineTop) span.classList.add('edit-line');
    }
  }

  function renderQueue() {
    const missing = missingCharacters();
    const displayed = missing;
    els.queueChips.textContent = '';
    els.queueCount.textContent = missing.length
      ? missing.length + ' 个待录入'
      : (sourceText().trim() ? '全部已录入' : '');

    if (!displayed.length) {
      const empty = document.createElement('span');
      empty.className = 'queue-empty';
      empty.textContent = sourceText().trim()
        ? '文段中的字符都已录入。可在段落预览中选中文字重新录入。'
        : '先输入或打开一个文段。';
      els.queueChips.appendChild(empty);
      return;
    }

    const current = targetCharacter();
    displayed.forEach(function (character, index) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'queue-chip';
      button.textContent = character;
      button.title = '选择字符：' + character;
      if (character === current) {
        button.classList.add('is-current');
      }
      if (hasGlyph(character)) button.classList.add('is-recorded');
      button.addEventListener('click', function () {
        selectCharacter(character);
      });
      els.queueChips.appendChild(button);
    });
  }

  // When the target character changes, adopt its saved fine-tuning (or reset).
  function adoptTargetAdjust() {
    const target = targetCharacter();
    if (target === lastAdjustTarget) return;
    lastAdjustTarget = target;
    const record = target ? state.glyphs[target] : null;
    if (record && record.adjust) {
      currentAdjust = F.NotebookMetrics.clampAdjust(record.adjust);
    } else if (target && state.importedAdjust && state.importedAdjust[target]) {
      currentAdjust = F.NotebookMetrics.clampAdjust(state.importedAdjust[target]);
    } else {
      currentAdjust = F.NotebookMetrics.defaultAdjust();
    }
  }

  function syncAdjustControls() {
    const disabled = !targetCharacter();
    for (const btn of [els.ftUp, els.ftDown, els.ftLeft, els.ftRight, els.ftBigger, els.ftSmaller,
      els.moveUpButton, els.moveDownButton, els.moveLeftButton, els.moveRightButton,
      els.scaleUpButton, els.scaleDownButton, els.alignCurrentButton]) {
      btn.disabled = disabled;
    }
  }

  // Six discrete nudges: up / down / left / right / enlarge / shrink.
  function nudgeAdjust(kind) {
    const step = 20;
    const scaleStep = 0.05;
    const next = {
      dx: currentAdjust.dx,
      dy: currentAdjust.dy,
      scale: currentAdjust.scale,
      trailing: currentAdjust.trailing,
    };
    if (kind === 'up') next.dy += step;
    else if (kind === 'down') next.dy -= step;
    else if (kind === 'left') next.dx -= step;
    else if (kind === 'right') next.dx += step;
    else if (kind === 'bigger') next.scale += scaleStep;
    else if (kind === 'smaller') next.scale -= scaleStep;
    currentAdjust = F.NotebookMetrics.clampAdjust(next);
    if (draftStrokes.length) scheduleDraftCheck();
    const target = targetCharacter();
    const record = target ? state.glyphs[target] : null;
    if (!draftStrokes.length) {
      if (record) {
        record.adjust = {
          dx: currentAdjust.dx,
          dy: currentAdjust.dy,
          scale: currentAdjust.scale,
          trailing: currentAdjust.trailing,
        };
        scheduleSave();
        refreshNormalized(target);
        schedulePreviewFontRebuild();
      } else if (target && hasBaseGlyph(target)) {
        // Imported (base-font) glyphs have no stroke record; keep their tweak
        // separately and apply it when building the preview/export font.
        state.importedAdjust[target] = {
          dx: currentAdjust.dx,
          dy: currentAdjust.dy,
          scale: currentAdjust.scale,
          trailing: currentAdjust.trailing,
        };
        scheduleSave();
        schedulePreviewFontRebuild();
      }
    }
    redrawCanvas();
    scheduleCorrectionPreview();
  }

  function schedulePreviewFontRebuild() {
    if (previewTimer) clearTimeout(previewTimer);
    previewTimer = setTimeout(function () {
      previewTimer = null;
      rebuildPreviewFont();
    }, 100);
  }

  // Auto-alignment reuses the rule from scripts/align-font.py: keep the
  // written scale, centre the ink horizontally in a cell of
  // ceil(width) + 2×40 units, move its vertical centre to the set median, and
  // leave non-hanzi glyphs alone.
  function* alignmentKeys() {
    for (const key of Object.keys(state.glyphs)) {
      if (F.GlyphAligner.isHanzi(key) && state.glyphs[key]?.strokes?.length) yield key;
    }
    for (const key of baseCharactersForFont()) {
      if (F.GlyphAligner.isHanzi(key) && !state.glyphs[key]?.strokes?.length && hasBaseGlyph(key)) yield key;
    }
  }

  function alignableGlyphEntries() {
    const entries = [];
    for (const key of alignmentKeys()) {
      const recorded = state.glyphs[key]?.strokes?.length;
      const metrics = recorded ? normalizedGlyphs[key] : adjustedImportedGlyph(key);
      if (!metrics) continue;
      entries.push({ key, character: key, adjust: metrics.adjust,
        bounds: metrics.bounds || contourBounds(metrics.contours) });
    }
    return entries;
  }

  function hasAlignableGlyph() {
    return Boolean(F.GlyphAligner && !alignmentKeys().next().done);
  }

  function applyAlignmentUpdates(updates) {
    if (!updates.length) return 0;
    const target = targetCharacter();
    let applied = 0;
    for (const update of updates) {
      const record = state.glyphs[update.key];
      const adjust = F.NotebookMetrics.clampAdjust(update.adjust);
      if (record?.strokes?.length) record.adjust = adjust;
      else if (hasBaseGlyph(update.key)) state.importedAdjust[update.key] = adjust;
      else continue;
      if (update.key === target) currentAdjust = adjust;
      applied += 1;
    }
    if (!applied) return 0;
    refreshNormalized();
    saveStateNow();
    renderAll();
    schedulePreviewFontRebuild();
    return applied;
  }

  function alignCurrentGlyph() {
    const target = targetCharacter();
    if (!target) {
      toast('请先选择一个要录入的字符。', true);
      return;
    }
    if (!F.GlyphAligner.isHanzi(target)) {
      toast('自动对齐只作用于汉字字形；当前字符“' + target + '”保持不变。');
      return;
    }
    if (!hasGlyph(target)) {
      toast('当前字还没有录入，先写好这个字再自动对齐。', true);
      return;
    }
    refreshNormalized();
    const updates = F.GlyphAligner.alignEntries(alignableGlyphEntries());
    const update = updates.find(function (item) { return item.key === target; });
    if (!update) {
      toast('当前字没有可用的字形轮廓。', true);
      return;
    }
    applyAlignmentUpdates([update]);
    setStatus('已自动对齐当前字“' + target + '”：字形居中、统一字距。');
    toast('已对齐当前字“' + target + '”');
  }

  function alignAllGlyphs() {
    refreshNormalized();
    const entries = alignableGlyphEntries();
    if (!entries.length) {
      toast('还没有可对齐的汉字。', true);
      return;
    }
    const updates = F.GlyphAligner.alignEntries(entries);
    const applied = applyAlignmentUpdates(updates);
    setStatus('已按墨迹居中、统一字距自动对齐全文 ' + applied + ' 个汉字。');
    toast('已自动对齐 ' + applied + ' 个汉字');
  }

  function renderTarget() {
    const target = targetCharacter();
    if (target && target !== els.targetCharacter.textContent) revealChange(els.targetCharacter);
    els.targetCharacter.textContent = target || '—';
    els.targetCharacter.classList.toggle('is-empty', !target);
    if (target) {
      const kind = sessionIsRerecord ? '重新录入' : '录入';
      els.targetProgress.textContent = kind + ' · 第 ' + (editIndex + 1) + ' 字 · 剩余 ' +
        missingCharacters().length;
    } else {
      els.targetProgress.textContent = sourceText().trim()
        ? '点击段落中的字重新录入'
        : '先输入或打开一个文段';
    }
    adoptTargetAdjust();
    syncAdjustControls();
    // Target switching should stay cheap: only move the target marker + probe,
    // the edit-line tint and the queue highlight (never rebuild the whole text).
    updateTargetMarks();
    updateQueueCurrent();
    updateCanvasSize();
    scheduleCorrectionPreview();
  }

  function updateTargetMarks() {
    const spans = Array.from(els.paragraphPreviewText.querySelectorAll('.preview-char'));
    for (const span of spans) span.classList.remove('is-target');
    const target = spans.find(function (span) {
      return Number(span.dataset.index) === editIndex;
    });
    let probe = els.paragraphPreviewText.querySelector('.baseline-probe');
    if (!target) {
      if (probe) probe.style.display = 'none';
    } else {
      target.classList.add('is-target');
      if (!probe) {
        probe = document.createElement('i');
        probe.className = 'baseline-probe';
        probe.setAttribute('aria-hidden', 'true');
      }
      probe.style.display = '';
      target.appendChild(probe);
    }
    markEditLine();
  }

  function updateQueueCurrent() {
    const current = targetCharacter();
    const buttons = els.queueChips.querySelectorAll('.queue-chip');
    for (const button of buttons) {
      button.classList.toggle('is-current', button.textContent === current);
    }
  }

  function renderStats() {
    els.removeFontButton.hidden = !importedFont;
    els.exportButton.disabled = !hasAnyGlyph();
    els.shareButton.hidden = !lastExportFile;
    renderFontInfo();
  }

  function updateButtons() {
    const target = targetCharacter();
    const hasStrokes = draftStrokes.length > 0;
    els.confirmButton.disabled = !target || !hasStrokes;
    els.undoStrokeButton.disabled = !hasStrokes;
    els.clearStrokesButton.disabled = !canRewriteCurrentOrSelection();
    els.ftConfirm.disabled = els.confirmButton.disabled;
    els.ftUndo.disabled = els.undoStrokeButton.disabled;
    els.ftRewrite.disabled = els.clearStrokesButton.disabled;
    for (const btn of [els.ftUp, els.ftDown, els.ftLeft, els.ftRight, els.ftBigger, els.ftSmaller,
      els.moveUpButton, els.moveDownButton, els.moveLeftButton, els.moveRightButton,
      els.scaleUpButton, els.scaleDownButton]) {
      btn.disabled = !target;
    }
    els.alignAllButton.disabled = !hasAlignableGlyph();
    els.startNextButton.disabled = missingCharacters().length === 0;
    els.exportButton.disabled = !hasAnyGlyph();
    els.resetAllButton.disabled = characterCount() === 0 && draftStrokes.length === 0;
    els.shareButton.hidden = !lastExportFile;
    updateWritingCoach();
  }

  function renderAll() {
    els.paragraphInput.value = state.paragraphText ||
      (docDialogShowsDefault && !els.docDialog.hidden ? sourceText() : '');
    if (els.docTextInfo) {
      els.docTextInfo.textContent = uniqueVisibleCharacters(sourceText()).length + ' 个不同字符';
    }
    if (els.docPresetDefault && els.docPresetDrugs) {
      els.docPresetDefault.classList.toggle('is-active', state.paragraphText.trim() === '');
      els.docPresetDrugs.classList.toggle('is-active',
        Boolean(F.Presets && state.paragraphText === F.Presets.drugs.text));
    }
    els.strokeWidthInput.value = String(state.strokeWidth);
    els.strokeWidthValue.textContent = String(state.strokeWidth);
    els.previewFontSizeInput.value = String(state.previewFontSize);
    els.previewFontSizeValue.textContent = state.previewFontSize + 'px';
    applyPreviewFontSize();
    els.penOnlyInput.checked = state.penOnly !== false;
    els.smoothInput.checked = state.smoothStroke !== false;
    els.smoothStrengthInput.value = String(state.smoothStrength);
    els.smoothStrengthValue.textContent = state.smoothStrength + '%';
    renderParagraphPreview();
    renderTarget();
    renderQueue();
    renderStats();
    updateButtons();
    redrawCanvas();
    renderExportPreviews();
  }

  function resetDraft() {
    cancelDraftCheck();
    draftStrokes = [];
    currentStroke = null;
    smoothLast = null;
    activePointerId = null;
    activePointerType = null;
  }

  function setEditPosition(index, options) {
    if (index < 0) return false;
    if (
      draftStrokes.length &&
      !(options && options.force) &&
      !window.confirm('切换字符会清空尚未确认的笔迹，继续吗？')
    ) {
      return false;
    }
    clearPreviewSelection();
    lastTextareaSelection = '';
    editIndex = index;
    sessionPositions = (options && options.positions) || null;
    sessionCursor = 0;
    sessionIsRerecord = Boolean(options && options.rerecord);
    resetDraft();
    renderTarget();
    updateButtons();
    redrawCanvas();
    if (!options?.fromPreview) scrollTargetIntoView();
    return true;
  }

  function scrollTargetIntoView() {
    const span = els.paragraphPreview.querySelector('.preview-char.is-target');
    if (!span) return;
    const container = els.paragraphPreview;
    const c = container.getBoundingClientRect();
    const s = span.getBoundingClientRect();
    const margin = 12;
    if (s.top < c.top + margin || s.bottom > c.bottom - margin) {
      const targetTop = container.scrollTop + (s.top - c.top) - (c.height - s.height) / 2;
      container.scrollTop = Math.max(0, targetTop);
    }
  }

  function selectPosition(index) {
    const chars = sourceChars();
    if (index < 0 || index >= chars.length) return;
    setEditPosition(index, { rerecord: hasGlyph(chars[index]), fromPreview: true });
  }

  // Sliding across the paragraph preview picks a contiguous text range. This
  // is deliberately separate from the browser's text selection: the preview
  // is a handwriting surface, so the range is tracked by character index.
  function clearPreviewSelection() {
    previewSelectionStart = -1;
    previewSelectionEnd = -1;
    lastPreviewSelection = '';
    for (const span of els.paragraphPreviewText.querySelectorAll('.preview-char.is-selected')) {
      span.classList.remove('is-selected');
    }
    if (els.selectionHint) {
      els.selectionHint.hidden = true;
      els.selectionHint.textContent = '';
    }
    if (els.selectionCount) {
      els.selectionCount.hidden = true;
      els.selectionCount.textContent = '';
    }
    if (els.clearStrokesButton) els.clearStrokesButton.classList.remove('has-selection');
    updateButtons();
  }

  function applyPreviewSelectionClasses() {
    if (previewSelectionStart < 0 || previewSelectionEnd < 0) return 0;
    const start = Math.min(previewSelectionStart, previewSelectionEnd);
    const end = Math.max(previewSelectionStart, previewSelectionEnd);
    let count = 0;
    for (const span of els.paragraphPreviewText.querySelectorAll('.preview-char')) {
      const index = Number(span.dataset.index);
      const selected = index >= start && index <= end;
      span.classList.toggle('is-selected', selected);
      if (selected) count += 1;
    }
    return count;
  }

  function setPreviewSelection(anchor, focus) {
    if (anchor < 0 || focus < 0) return;
    previewSelectionStart = Math.min(anchor, focus);
    previewSelectionEnd = Math.max(anchor, focus);
    const count = applyPreviewSelectionClasses();
    if (!count) {
      clearPreviewSelection();
      return;
    }
    lastPreviewSelection = sourceChars().slice(previewSelectionStart, previewSelectionEnd + 1).join('');
    lastTextareaSelection = '';
    if (els.selectionHint) {
      els.selectionHint.hidden = false;
      els.selectionHint.textContent = '已选 ' + count + ' 字';
    }
    if (els.selectionCount) {
      els.selectionCount.hidden = false;
      els.selectionCount.textContent = String(count);
    }
    els.clearStrokesButton.classList.add('has-selection');
    updateButtons();
  }

  function previewIndexAtPoint(clientX, clientY) {
    const containerRect = els.paragraphPreview.getBoundingClientRect();
    if (clientX < containerRect.left - 16 || clientX > containerRect.right + 16 ||
        clientY < containerRect.top - 16 || clientY > containerRect.bottom + 16) {
      return -1;
    }
    let best = -1;
    let bestDistance = Infinity;
    for (const span of els.paragraphPreviewText.querySelectorAll('.preview-char')) {
      const rect = span.getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right &&
          clientY >= rect.top && clientY <= rect.bottom) {
        return Number(span.dataset.index);
      }
      const dx = clientX < rect.left ? rect.left - clientX : (clientX > rect.right ? clientX - rect.right : 0);
      const dy = clientY < rect.top ? rect.top - clientY : (clientY > rect.bottom ? clientY - rect.bottom : 0);
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = Number(span.dataset.index);
      }
    }
    return best;
  }

  function selectCharacter(character) {
    const chars = sourceChars();
    let index = -1;
    for (let i = Math.max(0, editIndex); i < chars.length; i += 1) {
      if (chars[i] === character && !hasGlyph(character)) { index = i; break; }
    }
    if (index < 0) index = firstUnrecordedOccurrence(character);
    if (index < 0) index = firstOccurrence(character, 0);
    if (index < 0) return;
    setEditPosition(index, { rerecord: hasGlyph(character) });
  }

  // Advance forward in reading order (never jump back to a first occurrence).
  function advanceAfterConfirm() {
    if (sessionPositions && sessionCursor < sessionPositions.length - 1) {
      sessionCursor += 1;
      editIndex = sessionPositions[sessionCursor];
      return true;
    }
    sessionPositions = null;
    sessionIsRerecord = false;
    const next = nextUnrecordedFrom(editIndex + 1, true);
    if (next >= 0) {
      editIndex = next;
      return true;
    }
    editIndex = -1;
    return false;
  }

  function strokeToStored(rawStroke) {
    return {
      points: rawStroke.points.map(function (point) {
        return {
          // Points are already captured in font space (cell left = 0, baseline = 0).
          x: point.x,
          y: point.y,
          time: point.time,
          pressure: point.pressure,
        };
      }),
    };
  }

  function confirmCurrentGlyph() {
    const target = targetCharacter();
    if (!target) {
      toast('请先选择要录入的字符。', true);
      return;
    }
    if (!draftStrokes.length) {
      toast('还没有笔迹。请先用 Apple Pencil 写一个字符。', true);
      return;
    }

    const record = {
      character: target,
      strokes: draftStrokes.map(strokeToStored).map(function (stroke) {
        return F.NotebookMetrics.compressStroke(stroke);
      }),
      compressed: true,
      adjust: F.NotebookMetrics.clampAdjust(currentAdjust),
      updatedAt: new Date().toISOString(),
    };
    const isFirstGlyph = characterCount() === 0;
    state.glyphs[target] = record;
    const wasRerecord = sessionIsRerecord;
    resetDraft();
    if (state.importedAdjust && state.importedAdjust[target]) delete state.importedAdjust[target];
    refreshNormalized(target);

    const hasNext = advanceAfterConfirm();
    const next = targetCharacter();
    saveStateNow();
    renderAll();
    rebuildPreviewFont();
    if (hasNext) scrollTargetIntoView();

    if (isFirstGlyph) {
      toast('首字已录入！用顶部「字号」缩放预览，用「粗细」调整笔画。点「全文对齐」可自动对齐手写和底稿中的汉字。', false, 9000);
    }

    if (hasNext) {
      setStatus('“' + target + '”已按书写原样保存。继续录入“' + next + '”（' +
        '第 ' + (editIndex + 1) + ' 字）。');
    } else if (wasRerecord) {
      setStatus('所选文字已重新录入并按书写原样保存。');
    } else {
      const remaining = missingCharacters().length;
      setStatus(remaining
        ? '“' + target + '”已按书写原样保存。还有 ' + remaining + ' 个未录入字符。'
        : '队列已完成，所有字形均已按书写原样保存。');
    }
  }

  function undoStroke() {
    if (!draftStrokes.length) return;
    draftStrokes.pop();
    scheduleDraftCheck();
    redrawCanvas();
    updateButtons();
  }

  function clearStrokes() {
    if (!draftStrokes.length) return;
    resetDraft();
    redrawCanvas();
    updateButtons();
  }

  function previewSelectionRange() {
    if (previewSelectionStart < 0 || previewSelectionEnd < 0) return null;
    const start = Math.min(previewSelectionStart, previewSelectionEnd);
    const end = Math.max(previewSelectionStart, previewSelectionEnd);
    return end >= start ? { start: start, end: end } : null;
  }

  function canRewriteCurrentOrSelection() {
    if (draftStrokes.length || currentStroke) return true;
    if (previewSelectionRange()) return true;
    const target = targetCharacter();
    if (target && hasGlyph(target)) return true;
    if (lastPreviewSelection || lastTextareaSelection) return true;
    if (els.paragraphInput && els.paragraphInput.selectionEnd > els.paragraphInput.selectionStart) return true;
    return Boolean(window.getSelection && window.getSelection().toString().trim());
  }

  function removeStoredGlyphRecords(characters) {
    let changed = false;
    let cleared = 0;
    for (const ch of characters) {
      const hadOwn = Boolean(state.glyphs[ch]);
      const hadBase = Boolean(importedFont && importedFont.hasGlyph(ch) && !isBaseGlyphRemoved(ch));
      if (hadOwn) {
        delete state.glyphs[ch];
        changed = true;
      }
      // An imported base glyph has no stroke record, so mask it in the working
      // font. This makes the character missing again and removes it from export.
      if (hadBase) {
        state.removedBaseGlyphs[ch] = true;
        changed = true;
      }
      if (hadOwn || hadBase) cleared += 1;
      if (state.importedAdjust && state.importedAdjust[ch]) {
        delete state.importedAdjust[ch];
        changed = true;
      }
    }
    if (changed) {
      lastAdjustTarget = null;
      lastExportFile = null;
      refreshNormalized();
      schedulePreviewFontRebuild();
      saveStateNow();
    }
    return cleared;
  }

  function rewriteSelectionCharacters(queue) {
    if (!queue.length) return false;
    const positions = queue
      .map(function (ch) { return firstOccurrence(ch, 0); })
      .filter(function (i) { return i >= 0; });
    if (!positions.length) return false;
    const cleared = removeStoredGlyphRecords(queue);
    if (!setEditPosition(positions[0], { positions: positions, rerecord: true })) return true;
    if (cleared) {
      renderAll();
      scrollTargetIntoView();
    }
    setStatus((cleared
      ? '已清除选区中 ' + cleared + ' 个已录字形，'
      : '') + '将重写选中的 ' + queue.length + ' 个字符。');
    return true;
  }

  function rewriteCurrentOrSelection() {
    // A preview text selection is always the primary target. Selection is not
    // allowed while a draft exists, so do not fall back to it during editing.
    if (!draftStrokes.length) {
      const range = previewSelectionRange();
      let selection = '';
      if (range) {
        selection = sourceChars().slice(range.start, range.end + 1).join('');
      } else {
        const input = els.paragraphInput;
        const textareaSelection = input && input.selectionEnd > input.selectionStart
          ? input.value.slice(input.selectionStart, input.selectionEnd)
          : '';
        if (document.activeElement === input && textareaSelection) selection = textareaSelection;
        if (!selection && window.getSelection) selection = window.getSelection().toString();
        if (!selection) selection = textareaSelection;
        if (!selection) selection = lastTextareaSelection || lastPreviewSelection;
      }
      lastTextareaSelection = '';
      lastPreviewSelection = '';
      if (rewriteSelectionCharacters(uniqueVisibleCharacters(selection))) return;
    }

    // No range: the character currently being edited can have its saved record
    // removed in place. Keep its edit index so the next stroke rewrites it.
    const target = targetCharacter();
    if (target && hasGlyph(target)) {
      removeStoredGlyphRecords([target]);
      resetDraft();
      sessionIsRerecord = true;
      renderAll();
      rebuildPreviewFont();
      setStatus('已删除“' + target + '”的字形记录，可重新书写。');
      return;
    }

    // Keep the old 重写 behavior for an unconfirmed draft on a missing glyph.
    if (draftStrokes.length) {
      clearStrokes();
      return;
    }
    toast('请先选择要重写的字形，或先写一个字符。', true);
  }

  function resetAllProgress() {
    if (!characterCount() && !draftStrokes.length) {
      toast('当前没有可放弃的草稿。');
      return;
    }
    const queueChars = uniqueVisibleCharacters(sourceText());
    const message = '将放弃全部草稿：清除 ' + characterCount() +
      ' 个已录入的手写字符和当前未确认笔迹' +
      (queueChars.length ? '，并从文段开头重新录入 ' + queueChars.length + ' 个字符' : '') +
      '。\n导入的底稿字体不会被删除。\n\n建议先点“备份 JSON”保存当前进度。继续吗？';
    if (!window.confirm(message)) return;

    state.glyphs = {};
    resetDraft();
    resetSessionToFirstMissing();
    lastExportFile = null;
    refreshNormalized();
    saveStateNow();
    renderAll();
    rebuildPreviewFont();
    if (queueChars.length) {
      setStatus('已放弃草稿，从头开始重录文段中的 ' + queueChars.length + ' 个字符。');
      toast('已放弃草稿，开始全部重录');
    } else {
      setStatus('已放弃草稿：全部手写字符已清除。');
      toast('已放弃草稿');
    }
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 30000);
  }

  function buildExportImportedGlyphs() {
    const glyphs = importedGlyphsForFont();
    if (exportFillMode !== 'handwrite' || !exportFillFont) return glyphs;
    const needed = uniqueVisibleCharacters(sourceText())
      .concat(F.DefaultCharset.characters)
      .concat(uniqueVisibleCharacters(EXPORT_SAMPLE_EN))
      .concat(uniqueVisibleCharacters(EXPORT_SAMPLE_ZH));
    const seen = new Set();
    for (const ch of needed) {
      if (seen.has(ch)) continue;
      seen.add(ch);
      if (hasGlyph(ch) || glyphs[ch]) continue;
      const glyph = exportFillFont.glyph(ch);
      if (glyph) glyphs[ch] = glyph;
    }
    return glyphs;
  }

  function renderExportPreview(container, text) {
    container.textContent = '';
    const recordedFont = previewFontFamily || PREVIEW_FALLBACK_FONT;
    const fillStack = exportFillFamily
      ? '"' + exportFillFamily + '", ' + PREVIEW_FALLBACK_FONT
      : PREVIEW_FALLBACK_FONT;
    for (const character of Array.from(text)) {
      if (F.isWhitespaceOrNewline(character.codePointAt(0))) {
        container.appendChild(document.createTextNode(character));
        continue;
      }
      const span = document.createElement('span');
      span.textContent = character;
      if (hasGlyph(character)) {
        span.style.fontFamily = recordedFont;
      } else if (exportFillMode === 'default') {
        span.style.fontFamily = PREVIEW_FALLBACK_FONT;
      } else if (exportFillMode === 'handwrite') {
        span.style.fontFamily = fillStack;
      } else {
        span.style.color = 'transparent';
      }
      container.appendChild(span);
    }
  }

  function renderExportPreviews() {
    if (!els.exportPage || els.exportPage.hidden) return;
    renderExportPreview(els.exportPreviewEn, EXPORT_SAMPLE_EN);
    renderExportPreview(els.exportPreviewZh, EXPORT_SAMPLE_ZH);
    els.fillFontName.textContent = exportFillFont
      ? exportFillFont.familyName + '（' + exportFillFont.supportedBMPCharacters().length + ' 字）'
      : '未选择';
  }

  function openExportPage() {
    els.exportPage.hidden = false;
    renderExportPreviews();
  }

  function closeExportPage() {
    els.exportPage.hidden = true;
  }

  function handleFillFontFile(file) {
    if (!file) return;
    file.arrayBuffer().then(function (buffer) {
      const font = F.ImportedFont.parse(buffer, file.name);
      exportFillFont = font;
      const generation = ++exportFillGeneration;
      const family = 'Fluorine Fill ' + generation;
      try {
        const face = new FontFace(family, buffer.slice(0));
        return face.load().then(function (loaded) {
          if (generation !== exportFillGeneration) return;
          if (exportFillFace) {
            try { document.fonts.delete(exportFillFace); } catch (error) { /* ignore */ }
          }
          document.fonts.add(loaded);
          exportFillFace = loaded;
          exportFillFamily = family;
          renderExportPreviews();
        }).catch(function () {
          exportFillFamily = '';
          renderExportPreviews();
        });
      } catch (error) {
        exportFillFamily = '';
        renderExportPreviews();
        return undefined;
      }
    }).catch(function (error) {
      toast('读取补全字体失败：' + (error && error.message ? error.message : error), true);
    });
  }

  function exportFont() {
    if (!hasAnyGlyph() && !(exportFillMode === 'handwrite' && exportFillFont)) {
      toast('还没有可导出的字形。先录入几个字符。', true);
      return;
    }
    refreshNormalized();
    const metadata = normalizeFontMetadata(state.fontMetadata);
    let font;
    try {
      font = F.TrueTypeFontBuilder.makeFontData({
        document: { version: 1, glyphs: state.glyphs },
        importedGlyphs: buildExportImportedGlyphs(),
        normalizedGlyphs: normalizedGlyphs,
        familyName: metadata.familyName,
        // CJK naming: zh-CN (2052) name records so Word lists the font under
        // 中文 (简体) and applies it to Chinese text.
        cjkFamily: metadata.cjkFamily,
        version: metadata.version,
        designer: metadata.designer,
        copyright: metadata.copyright,
        now: new Date(),
      });
    } catch (error) {
      toast('导出失败：' + (error && error.message ? error.message : error), true);
      return;
    }
    const blob = new Blob([font.data], { type: 'font/ttf' });
    const filename = 'Fluorine-Hand.ttf';
    downloadBlob(blob, filename);
    try {
      lastExportFile = new File([blob], filename, { type: 'font/ttf' });
    } catch (error) {
      lastExportFile = null;
    }
    renderStats();
    updateButtons();
    const coveredCharacters = new Set(font.characters || []);
    const missingCharacters = uniqueVisibleCharacters(sourceText()).filter(function (ch) {
      return !coveredCharacters.has(ch);
    });
    if (missingCharacters.length) {
      const sample = missingCharacters.slice(0, 24).join('');
      setStatus('已导出 ' + filename + '（' + font.glyphCount + ' 个字形，' +
        (font.data.length / 1024).toFixed(1) + ' KB），但有 ' + missingCharacters.length +
        ' 个字符没有字形，会按缺字留空：' + sample +
        (missingCharacters.length > 24 ? '…' : '') +
        '。请加载底稿字体或选择补全后再导出。');
      toast('导出的字体缺少 ' + missingCharacters.length + ' 个字符：' + sample +
        (missingCharacters.length > 24 ? '…' : ''), true);
    } else {
      setStatus('已导出 ' + filename + '（' + font.glyphCount + ' 个字形，' +
        (font.data.length / 1024).toFixed(1) + ' KB）。可在“文件”App 的下载目录中找到并安装。');
      toast('已导出 ' + filename);
    }
  }

  async function shareFont() {
    if (!lastExportFile) return;
    if (navigator.canShare && !navigator.canShare({ files: [lastExportFile] })) {
      toast('此浏览器不支持分享文件。', true);
      return;
    }
    try {
      await navigator.share({
        files: [lastExportFile],
        title: 'Fluorine Hand',
        text: '用 Fluorine Web 生成的手写字体',
      });
    } catch (error) {
      if (error && error.name === 'AbortError') return;
      toast('分享失败：' + (error && error.message ? error.message : error), true);
    }
  }

  function backupJSON() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const now = new Date();
    const pad = function (value) { return String(value).padStart(2, '0'); };
    const stamp = now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) +
      '-' + pad(now.getHours()) + pad(now.getMinutes());
    downloadBlob(blob, 'fluorine-backup-' + stamp + '.json');
    toast('已导出笔迹备份 JSON');
  }

  async function restoreJSON(file) {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object') throw new Error('文件格式不正确');
      if (typeof parsed.paragraphText !== 'string' || !parsed.glyphs || typeof parsed.glyphs !== 'object') {
        throw new Error('不是 Fluorine Web 备份文件');
      }
      const previous = state;
      state = defaultState();
      const sourceVersion = Number(parsed.version) || 1;
      state.paragraphText = parsed.paragraphText;
      state.paragraphName = typeof parsed.paragraphName === 'string' ? parsed.paragraphName : '';
      state.strokeWidth = clampStrokeWidth(parsed.strokeWidth);
      state.penOnly = parsed.penOnly !== false;
      state.smoothStroke = parsed.smoothStroke !== false;
      state.smoothStrength = clampSmoothStrength(parsed.smoothStrength);
      state.canvasScale = clampCanvasScale(parsed.canvasScale);
      state.previewFontSize = clampPreviewFontSize(parsed.previewFontSize);
      if (parsed.importedAdjust && typeof parsed.importedAdjust === 'object') {
        for (const key of Object.keys(parsed.importedAdjust)) {
          state.importedAdjust[key] = F.NotebookMetrics.clampAdjust(parsed.importedAdjust[key]);
        }
      }
      state.glyphs = {};
      for (const key of Object.keys(parsed.glyphs)) {
        const record = parsed.glyphs[key];
        if (!record || !Array.isArray(record.strokes) || !record.strokes.length) continue;
        state.glyphs[key] = {
          character: key,
          strokes: record.strokes,
          trackpadSize: record.trackpadSize &&
            Number.isFinite(record.trackpadSize.width) &&
            Number.isFinite(record.trackpadSize.height)
            ? { width: record.trackpadSize.width, height: record.trackpadSize.height }
            : TRACKPAD_SIZE,
          adjust: F.NotebookMetrics.clampAdjust(record.adjust),
          compressed: record.compressed === true,
          updatedAt: typeof record.updatedAt === 'string'
            ? record.updatedAt
            : new Date(0).toISOString(),
        };
      }
      if (sourceVersion < 3) {
        for (const key of Object.keys(state.glyphs)) {
          const glyph = state.glyphs[key];
          if (sourceVersion < 2) flipStoredGlyphY(glyph);
          glyph.strokes = F.NotebookMetrics.migrateGuideStrokes(glyph.strokes, glyph.trackpadSize);
          delete glyph.trackpadSize;
        }
      }
      resetDraft();
      resetSessionToFirstMissing();
      lastExportFile = null;
      refreshNormalized();
      saveStateNow();
      renderAll();
      rebuildPreviewFont();
      toast('已恢复备份：' + characterCount() + ' 个字符');
    } catch (error) {
      toast('恢复失败：' + (error && error.message ? error.message : error), true);
    }
  }

  function handleOpenFile(file) {
    if (!file) return;
    F.DocumentTextExtractor.extractTextFromFile(file).then(function (text) {
      state.paragraphText = text;
      state.paragraphName = file.name;
      resetDraft();
      resetSessionToFirstMissing();
      saveStateNow();
      renderAll();
      const missing = missingCharacters();
      if (missing.length) {
        setStatus('已打开“' + file.name + '”，待录入 ' + missing.length + ' 个字符。');
      } else {
        setStatus('已打开“' + file.name + '”。文段中的字符都已录入。');
      }
      rebuildPreviewFont();
      if (!els.docDialog.hidden) closeDocDialog();
    }).catch(function (error) {
      toast('打开失败：' + (error && error.message ? error.message : error), true);
    });
  }

  function handleFontFile(file) {
    if (!file) return;
    setStatus('正在读取底稿字体…');
    file.arrayBuffer().then(function (buffer) {
      const font = F.ImportedFont.parse(buffer, file.name);
      importedFont = font;
      importedFontBuffer = buffer;
      state.removedBaseGlyphs = {};
      state.importedAdjust = {};
      lastAdjustTarget = null;
      saveStateNow();
      clearBasePreviewFont();
      clearQueueIfNeeded();
      renderAll();
      rebuildPreviewFont();
      const supported = font.supportedBMPCharacters().length;
      setStatus('已打开底稿字体“' + font.familyName + '”（' + supported +
        ' 个可见 BMP 字符）。新写字形会覆盖同名旧字形，其余旧字形随导出合并。');
      toast('已打开底稿字体：' + font.familyName);
      if (F.Store && typeof F.Store.saveImportedFont === 'function') {
        if (buffer.byteLength <= 12 * 1024 * 1024) {
          F.Store.saveImportedFont({ name: file.name, buffer: buffer }).then(function (ok) {
            if (!ok) toast('底稿字体未能保存到本地，刷新后需重新打开。', true);
          });
        } else {
          toast('底稿字体超过 12MB，本次会话可用，但不会持久化。');
        }
      }
    }).catch(function (error) {
      setStatus('打开底稿字体失败。');
      toast('打开底稿失败：' + (error && error.message ? error.message : error), true);
    });
  }

  function removeImportedFont() {
    if (!importedFont) return;
    importedFont = null;
    importedFontBuffer = null;
    state.removedBaseGlyphs = {};
    state.importedAdjust = {};
    lastAdjustTarget = null;
    saveStateNow();
    if (F.Store && typeof F.Store.clearImportedFont === 'function') {
      F.Store.clearImportedFont();
    }
    clearBasePreviewFont();
    clearQueueIfNeeded();
    renderAll();
    rebuildPreviewFont();
    setStatus('已移除底稿字体。');
    toast('已移除底稿字体');
  }

  /* ---------------- Writable preview overlay and input ---------------- */

  function cancelDraftCheck() {
    clearTimeout(draftCheckTimer);
    draftCheckTimer = null;
    if (draftDrift) {
      draftDrift = '';
      updateWritingCoach();
    }
  }

  function scheduleDraftCheck() {
    cancelDraftCheck();
    const target = targetCharacter();
    if (!draftStrokes.length || currentStroke || !F.GlyphAligner.isHanzi(target)) return;
    draftCheckTimer = setTimeout(function () {
      draftCheckTimer = null;
      if (currentStroke || targetCharacter() !== target) return;
      const info = currentCorrectionGlyph();
      if (info.source !== 'draft') return;
      draftDrift = F.GlyphAligner.horizontalDrift(info.glyph);
      updateWritingCoach();
    }, 900);
  }

  function alignDraft() {
    const info = currentCorrectionGlyph();
    if (currentStroke || info.source !== 'draft' || !draftDrift) return;
    // A single entry retains its own vertical centre. Do not touch the saved glyph.
    const [update] = F.GlyphAligner.alignEntries([{
      key: info.target, character: info.target, bounds: info.glyph.bounds, adjust: currentAdjust,
    }]);
    if (!update) return;
    currentAdjust = F.NotebookMetrics.clampAdjust(update.adjust);
    cancelDraftCheck();
    redrawCanvas();
    setStatus('已水平对齐“' + info.target + '”，可继续书写或点 ✓ 确认。');
  }

  function updateWritingCoach() {
    if (!els.writingCoach) return;
    let mode = draftDrift ? 'align' : '';
    els.alignDraftButton.hidden = !draftDrift;
    if (!mode && targetCharacter() && characterCount() === 0) {
      mode = draftStrokes.length ? 'submit' : 'write';
    }
    if (!mode) {
      els.writingCoach.hidden = true;
      els.writingCoach.removeAttribute('data-mode');
      return;
    }
    const hint = draftDrift ? '字迹偏' + draftDrift
      : mode === 'submit' ? '写完点 ✓ 确认，或按 Enter' : '在框内写「' + targetCharacter() + '」';
    if (els.writingCoachText.textContent !== hint) els.writingCoachText.textContent = hint;
    if (els.writingCoach.dataset.mode !== mode) revealChange(els.writingCoach);
    els.writingCoach.dataset.mode = mode;
    els.writingCoach.hidden = false;
    positionWritingCoach();
  }

  function positionWritingCoach() {
    const coach = els.writingCoach;
    if (!coach || coach.hidden) return;
    const panel = els.paragraphPreview.parentElement;
    const panelRect = panel.getBoundingClientRect();
    const previewRect = els.paragraphPreview.getBoundingClientRect();
    const mode = coach.dataset.mode;
    let anchor;
    if (mode === 'submit') {
      if (!els.floatToolbar.offsetWidth || els.floatToolbar.style.display === 'none') {
        coach.style.visibility = 'hidden';
        return;
      }
      anchor = els.ftConfirm.getBoundingClientRect();
    } else {
      if (els.writingCanvas.style.display === 'none') {
        coach.style.visibility = 'hidden';
        return;
      }
      anchor = els.writingCanvas.getBoundingClientRect();
    }
    const canvas = els.writingCanvas.getBoundingClientRect();
    if (canvas.bottom <= previewRect.top || canvas.top >= previewRect.bottom) {
      coach.style.visibility = 'hidden';
      return;
    }
    coach.style.visibility = 'visible';
    const width = coach.offsetWidth;
    const height = coach.offsetHeight;
    let left;
    let top;
    // Keep the toolbar and writing area clear, even on the first line.
    if (mode === 'submit' && anchor.top - height - 10 >= panelRect.top + 6) {
      left = anchor.left + anchor.width / 2 - width / 2;
      top = anchor.top - height - 10;
      coach.dataset.side = 'above';
    } else {
      top = canvas.top + (canvas.height - height) / 2;
      if (canvas.right + width + 24 <= panelRect.right) {
        left = canvas.right + 14;
        coach.dataset.side = 'right';
      } else if (canvas.left - width - 24 >= panelRect.left) {
        left = canvas.left - width - 14;
        coach.dataset.side = 'left';
      } else {
        left = canvas.left + (canvas.width - width) / 2;
        top = canvas.bottom + 10;
        coach.dataset.side = 'below';
      }
    }
    const minLeft = panelRect.left + 10;
    const maxLeft = panelRect.right - width - 10;
    if (maxLeft >= minLeft) left = Math.max(minLeft, Math.min(left, maxLeft));
    if (mode === 'align' && coach.dataset.side === 'below' && top + height > panelRect.bottom) {
      top = els.floatToolbar.getBoundingClientRect().top - height - 8;
      coach.dataset.side = 'above';
    }
    top = Math.max(panelRect.top + 6, Math.min(top, panelRect.bottom - height - 6));
    coach.style.left = (left - panelRect.left) + 'px';
    coach.style.top = (top - panelRect.top) + 'px';
  }

  // Capture scale stays at the live preview text size (1 em = 1000 units) so ink
  // and template render at text scale. Only the visual hint box and the capture
  // margin are enlarged, signalling that writing may spill slightly outside.
  function computeNotebookLayout() {
    const fontSize = parseFloat(window.getComputedStyle(els.paragraphPreview).fontSize) || 26;
    const cellSize = Math.max(12, Math.round(fontSize));
    const overflow = Math.round(cellSize * 0.6);
    notebook = {
      width: cellSize + overflow * 2,
      height: cellSize + overflow * 2,
      cellSize: cellSize,
      cellLeft: overflow,
      baselineY: overflow + cellSize,
      padTop: overflow,
    };
    // Keep enough room above the first line for the floating quick toolbar at
    // every preview font size (it is positioned above the target cell).
    els.paragraphPreview.style.setProperty('--editor-top-pad',
      Math.round(cellSize * 0.55 + 49) + 'px');
  }

  // Place the overlay canvas over the target cell and draw the notebook baseline
  // rule across the preview at that line's baseline.
  function positionWritingCanvas() {
    const span = els.paragraphPreview.querySelector('.preview-char.is-target');
    const probe = els.paragraphPreview.querySelector('.baseline-probe');
    if (!span || !probe) {
      canvas.style.display = 'none';
      els.baselineRule.style.display = 'none';
      els.floatToolbar.style.display = 'none';
      positionWritingCoach();
      return;
    }
    canvas.style.display = 'block';
    const containerRect = els.paragraphPreview.getBoundingClientRect();
    const spanRect = span.getBoundingClientRect();
    const probeRect = probe.getBoundingClientRect();
    const left = spanRect.left - containerRect.left + els.paragraphPreview.scrollLeft - notebook.padTop;
    const top = probeRect.bottom - containerRect.top + els.paragraphPreview.scrollTop
      - notebook.padTop - notebook.cellSize;
    canvas.style.left = left + 'px';
    canvas.style.top = top + 'px';
    canvas.style.width = notebook.width + 'px';
    canvas.style.height = notebook.height + 'px';
    // The zero-size probe's bottom edge sits on the text baseline.
    els.baselineRule.style.display = 'block';
    els.baselineRule.style.top =
      (probeRect.bottom - containerRect.top + els.paragraphPreview.scrollTop) + 'px';
    // Float the icon toolbar immediately above the marker box, following it.
    const panel = els.floatToolbar.parentElement;
    const panelRect = panel.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    const toolbar = els.floatToolbar;
    // Hide the toolbar when the marker scrolls out of the visible preview.
    const markerVisible = canvasRect.bottom > containerRect.top && canvasRect.top < containerRect.bottom;
    if (!markerVisible) {
      toolbar.style.display = 'none';
      positionWritingCoach();
      return;
    }
    toolbar.style.display = 'inline-flex';
    const tbWidth = toolbar.offsetWidth;
    const tbHeight = toolbar.offsetHeight;
    // Put the confirm button (first icon) directly above the marker centre.
    const confirmCentre = els.ftConfirm.offsetLeft + els.ftConfirm.offsetWidth / 2;
    const markerCentre = canvasRect.left + canvasRect.width / 2;
    // The toolbar may overflow the input/panel (it is floating); only clamp to
    // the viewport so it never covers the writing marker or goes off-screen.
    let leftViewport = markerCentre - confirmCentre;
    leftViewport = Math.max(4, Math.min(leftViewport, window.innerWidth - tbWidth - 4));
    let topViewport = canvasRect.top - tbHeight - 6;
    topViewport = Math.max(4, Math.min(topViewport, window.innerHeight - tbHeight - 4));
    toolbar.style.left = (leftViewport - panelRect.left) + 'px';
    toolbar.style.top = (topViewport - panelRect.top) + 'px';
    positionWritingCoach();
  }

  function updateCanvasSize() {
    computeNotebookLayout();
    markEditLine();
    positionWritingCanvas();
    setupCanvas();
    setupCorrectionCanvas();
  }

  function fontToCanvasX(x) {
    return notebook.cellLeft + (x / 1000) * notebook.cellSize;
  }

  function fontToCanvasY(y) {
    return notebook.baselineY - (y / 1000) * notebook.cellSize;
  }

  function setupCanvas() {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvasMetrics.width = width;
    canvasMetrics.height = height;
    canvasMetrics.dpr = dpr;
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    redrawCanvas();
  }

  // Draw one font-space stroke with pressure-modulated width so the Pencil's
  // pressure is visible in the live preview.
  function drawStrokeOnCanvas(stroke, lineWidth, centerX, adjust) {
    if (!stroke || !stroke.points.length) return;
    const points = stroke.points.map(function (point) {
      const t = F.NotebookMetrics.transformPoint(point, centerX, adjust);
      return {
        x: fontToCanvasX(t.x),
        y: fontToCanvasY(t.y),
        w: lineWidth * F.NotebookMetrics.pressureFactor(point.pressure),
      };
    });
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#17151f';
    ctx.fillStyle = '#17151f';

    if (points.length === 1) {
      ctx.beginPath();
      ctx.arc(points[0].x, points[0].y, Math.max(1, points[0].w * 0.55), 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    // Per-segment width (round caps blend the joints) reveals pressure taper.
    for (let index = 1; index < points.length; index += 1) {
      const a = points[index - 1];
      const b = points[index];
      ctx.lineWidth = Math.max(0.8, (a.w + b.w) / 2);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }

  function redrawCanvas() {
    const width = canvasMetrics.width;
    const height = canvasMetrics.height;
    const dpr = canvasMetrics.dpr;
    if (!width || !height || !notebook.cellSize) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const cell = notebook.cellSize;
    const cellLeft = notebook.cellLeft;
    const baselineY = notebook.baselineY;
    const target = targetCharacter();

    if (target) {
      ctx.save();
      // Position marker only: the standard-font glyph bounding box of the target
      // expanded by one ring, centred on the character. No layout is reserved and
      // neither ink nor the (in-text) character scales with it.
      ctx.font = cell + 'px "PingFang SC", "Hiragino Sans GB", "Songti SC", Georgia, serif';
      const m = ctx.measureText(target);
      const ring = Math.round(cell * 0.35);
      const inkL = cellLeft - (m.actualBoundingBoxLeft || 0);
      const inkR = cellLeft + (m.actualBoundingBoxRight || cell);
      const inkT = baselineY - (m.actualBoundingBoxAscent || cell * 0.8);
      const inkB = baselineY + (m.actualBoundingBoxDescent || 0);
      const boxW = inkR - inkL + ring * 2;
      const boxH = inkB - inkT + ring * 2;
      // Unfilled rounded solid outline (no fill, no dash).
      const radius = Math.max(4, Math.round(cell * 0.18));
      ctx.strokeStyle = 'rgba(91, 91, 214, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(inkL - ring + 0.5, inkT - ring + 0.5, boxW - 1, boxH - 1, radius);
      } else {
        ctx.rect(inkL - ring + 0.5, inkT - ring + 0.5, boxW - 1, boxH - 1);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Ink: draft strokes (plus the in-progress stroke) with the live adjust.
    const rawStrokes = draftStrokes.slice();
    if (currentStroke && currentStroke.points.length) rawStrokes.push(currentStroke);
    let centerX = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    for (const stroke of rawStrokes) {
      for (const point of stroke.points) {
        minX = Math.min(minX, point.x);
        maxX = Math.max(maxX, point.x);
      }
    }
    if (Number.isFinite(minX)) centerX = (minX + maxX) / 2;
    const lineWidth = Math.max(1.2, (state.strokeWidth / 1000) * cell);
    for (const stroke of rawStrokes) {
      drawStrokeOnCanvas(stroke, lineWidth, centerX, currentAdjust);
    }
    scheduleCorrectionPreview();
  }

  function contourBounds(contours) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const contour of contours || []) {
      for (const point of contour) {
        if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
        minX = Math.min(minX, point.x);
        maxX = Math.max(maxX, point.x);
        minY = Math.min(minY, point.y);
        maxY = Math.max(maxY, point.y);
      }
    }
    if (!Number.isFinite(minX)) {
      return { x: 0, y: 0, width: 0, height: 0 };
    }
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  }

  function currentCorrectionGlyph() {
    const target = targetCharacter();
    if (!target) return { target: null, glyph: null, source: 'none' };
    const rawStrokes = draftStrokes.slice();
    if (currentStroke && currentStroke.points.length) rawStrokes.push(currentStroke);
    if (rawStrokes.length) {
      try {
        const stored = rawStrokes.map(strokeToStored);
        const glyph = F.NotebookMetrics.buildGlyph(stored, state.strokeWidth, currentAdjust);
        if (glyph) return { target: target, glyph: glyph, source: 'draft' };
      } catch (error) {
        // Keep falling back to an existing glyph while a stroke is malformed.
      }
    }
    if (normalizedGlyphs[target]) {
      return { target: target, glyph: normalizedGlyphs[target], source: 'recorded' };
    }
    if (hasBaseGlyph(target)) {
      const imported = adjustedImportedGlyph(target);
      if (imported) {
        return {
          target: target,
          glyph: {
            contours: imported.contours,
            advanceWidth: imported.advanceWidth,
            bounds: contourBounds(imported.contours),
            centroid: null,
            adjust: imported.adjust || currentAdjust,
          },
          source: 'imported',
        };
      }
    }
    return { target: target, glyph: null, source: 'none' };
  }

  function drawCorrectionCanvas(info) {
    if (!correctionMetrics.width || !correctionMetrics.height) return;
    const width = correctionMetrics.width;
    const height = correctionMetrics.height;
    const dpr = correctionMetrics.dpr;
    const c = correctionCtx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, width, height);
    c.fillStyle = '#eef1f5';
    c.fillRect(0, 0, width, height);

    if (!info.glyph) return;

    const glyph = info.glyph;
    const bounds = glyph.bounds || contourBounds(glyph.contours);
    const advance = Math.max(0, glyph.advanceWidth || 0);
    let worldMinX = Math.min(-24, bounds.x - 24);
    let worldMaxX = Math.max(advance, bounds.x + bounds.width) + 24;
    if (worldMaxX - worldMinX < 480) {
      const center = (worldMinX + worldMaxX) / 2;
      worldMinX = center - 240;
      worldMaxX = center + 240;
    }
    const worldMinY = Math.min(-170, bounds.y - 24);
    const worldMaxY = Math.max(920, bounds.y + bounds.height + 24);
    const worldWidth = worldMaxX - worldMinX;
    const worldHeight = worldMaxY - worldMinY;
    const padding = 8;
    const scale = Math.min(
      (width - padding * 2) / worldWidth,
      (height - padding * 2) / worldHeight
    );
    const contentWidth = worldWidth * scale;
    const contentHeight = worldHeight * scale;
    const originX = (width - contentWidth) / 2;
    const originY = (height - contentHeight) / 2;
    const mapX = function (x) { return originX + (x - worldMinX) * scale; };
    const mapY = function (y) { return originY + (worldMaxY - y) * scale; };

    c.save();
    // Notebook baseline is y = 0; also draw a horizontal center guide.
    c.strokeStyle = 'rgba(23, 21, 31, 0.14)';
    c.lineWidth = 1;
    c.setLineDash([2, 3]);
    c.beginPath();
    c.moveTo(mapX(0), mapY(0));
    c.lineTo(mapX(advance), mapY(0));
    c.stroke();
    c.beginPath();
    c.moveTo(mapX(advance / 2), mapY(-150));
    c.lineTo(mapX(advance / 2), mapY(900));
    c.stroke();
    c.setLineDash([]);

    // Collision / advance box.
    const advLeft = mapX(0);
    const advTop = mapY(900);
    const advWidth = mapX(advance) - advLeft;
    const advHeight = mapY(-150) - advTop;
    c.fillStyle = 'rgba(180, 106, 42, 0.08)';
    c.fillRect(advLeft, advTop, advWidth, advHeight);

    // Ink bounding box.
    const inkLeft = mapX(bounds.x);
    const inkTop = mapY(bounds.y + bounds.height);
    const inkWidth = mapX(bounds.x + bounds.width) - inkLeft;
    const inkHeight = mapY(bounds.y) - inkTop;
    c.fillStyle = 'rgba(91, 91, 214, 0.08)';
    c.fillRect(inkLeft, inkTop, inkWidth, inkHeight);

    // Corrected contours.
    c.fillStyle = '#17151f';
    c.beginPath();
    for (const contour of glyph.contours) {
      if (!contour.length) continue;
      c.moveTo(mapX(contour[0].x), mapY(contour[0].y));
      for (let index = 1; index < contour.length; index += 1) {
        c.lineTo(mapX(contour[index].x), mapY(contour[index].y));
      }
      c.closePath();
    }
    c.fill('nonzero');

    c.setLineDash([4, 3]);
    c.strokeStyle = '#b46a2a';
    c.lineWidth = 1.25;
    c.strokeRect(advLeft, advTop, advWidth, advHeight);
    c.setLineDash([3, 3]);
    c.strokeStyle = '#5b5bd6';
    c.lineWidth = 1.25;
    c.strokeRect(inkLeft, inkTop, inkWidth, inkHeight);
    c.setLineDash([]);

    if (glyph.centroid) {
      c.beginPath();
      c.arc(mapX(glyph.centroid.x), mapY(glyph.centroid.y), 2.5, 0, Math.PI * 2);
      c.fillStyle = '#fff';
      c.fill();
      c.strokeStyle = '#5b5bd6';
      c.lineWidth = 1.25;
      c.stroke();
    }
    c.restore();
  }

  function renderCorrectionStats(info) {
    const format = function (value) {
      return Number.isFinite(value) ? Math.round(value).toString() : '—';
    };
    if (!info.glyph) {
      els.correctionStats.innerHTML = '';
      return;
    }
    const glyph = info.glyph;
    const bounds = glyph.bounds || contourBounds(glyph.contours);
    const advance = Math.max(0, glyph.advanceWidth || 0);
    const left = bounds.x;
    const right = advance - (bounds.x + bounds.width);
    const adjust = glyph.adjust || currentAdjust;
    const source = info.source === 'draft'
      ? '实时笔迹'
      : info.source === 'imported'
        ? '底稿字形'
        : '已保存字形';
    els.correctionStats.innerHTML =
      '<div><span>外框位置</span><strong>(' + format(bounds.x) + ', ' + format(bounds.y) + ')</strong></div>' +
      '<div><span>外框尺寸</span><strong>' + format(bounds.width) + ' × ' + format(bounds.height) + '</strong></div>' +
      '<div><span>Advance（碰撞框宽）</span><strong>' + format(advance) + '</strong></div>' +
      '<div><span>左右留白</span><strong>' + format(left) + ' / ' + format(right) + '</strong></div>' +
      '<div><span>微调 dx / dy / 大小</span><strong>' +
        Math.round(adjust.dx) + ' / ' + Math.round(adjust.dy) + ' / ' +
        Math.round(adjust.scale * 100) + '%</strong></div>' +
      '<div><span>状态</span><strong>' + source + '</strong></div>';
  }

  function updateCorrectionPreview() {
    if (!correctionMetrics.width || !correctionMetrics.height) return;
    const info = currentCorrectionGlyph();
    drawCorrectionCanvas(info);
    renderCorrectionStats(info);
  }

  function scheduleCorrectionPreview() {
    if (correctionFrame !== null) return;
    correctionFrame = window.requestAnimationFrame(function () {
      correctionFrame = null;
      updateCorrectionPreview();
    });
  }

  function setupCorrectionCanvas() {
    const rect = correctionCanvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    correctionMetrics.width = rect.width;
    correctionMetrics.height = rect.height;
    correctionMetrics.dpr = dpr;
    const pixelWidth = Math.round(rect.width * dpr);
    const pixelHeight = Math.round(rect.height * dpr);
    if (correctionCanvas.width !== pixelWidth || correctionCanvas.height !== pixelHeight) {
      correctionCanvas.width = pixelWidth;
      correctionCanvas.height = pixelHeight;
    }
    updateCorrectionPreview();
  }

  function eventPoint(event) {
    const rect = canvas.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    const cellSize = Math.max(1, notebook.cellSize);
    return {
      // Direct font-space capture: cell left edge = x0, baseline = y0, y up.
      // The canvas reapplies the draft translation when drawing the next stroke.
      x: ((px - notebook.cellLeft) / cellSize) * 1000 - currentAdjust.dx,
      y: ((notebook.baselineY - py) / cellSize) * 1000,
      time: event.timeStamp / 1000,
      pressure: Number.isFinite(event.pressure) ? event.pressure : 0,
    };
  }

  function coalescedSamples(event) {
    let events = null;
    try {
      if (typeof event.getCoalescedEvents === 'function') {
        events = event.getCoalescedEvents();
      }
    } catch (error) {
      events = null;
    }
    if (!events || !events.length) return [event];
    const samples = [];
    for (const sample of events) {
      if (Number.isFinite(sample.clientX) && Number.isFinite(sample.clientY)) {
        samples.push(sample);
      }
    }
    return samples.length ? samples : [event];
  }

  function appendPointFromEvent(event) {
    if (!currentStroke) return;
    const point = eventPoint(event);
    // Anti-jitter: low-pass the incoming sample toward the previous smoothed one.
    if (state.smoothStroke !== false) {
      const alpha = Math.max(0.05, 1 - clampSmoothStrength(state.smoothStrength) / 100);
      if (smoothLast) {
        point.x = smoothLast.x + (point.x - smoothLast.x) * alpha;
        point.y = smoothLast.y + (point.y - smoothLast.y) * alpha;
      }
      smoothLast = { x: point.x, y: point.y };
    } else {
      smoothLast = null;
    }
    const last = currentStroke.points[currentStroke.points.length - 1];
    if (last) {
      const dx = point.x - last.x;
      const dy = point.y - last.y;
      if (dx * dx + dy * dy < 4) return;
    }
    currentStroke.points.push(point);
  }

  function updateBadge(pointerType, pressure) {
    const label = pointerType || 'unknown';
    els.lastPointerBadge.textContent =
      (label === 'pen' ? 'Apple Pencil' : label === 'touch' ? '手指' : '鼠标') +
      (Number.isFinite(pressure) && pressure > 0 ? ' · ' + pressure.toFixed(2) : '');
    els.lastPointerBadge.classList.toggle('is-pen', label === 'pen');
  }

  function updateDiagnostics(event, coalescedCount, rate) {
    if (!event) return;
    const pressure = Number.isFinite(event.pressure) ? event.pressure : 0;
    els.diagPointerType.textContent = event.pointerType || '—';
    els.diagPressure.textContent = pressure.toFixed(3);
    els.diagTilt.textContent =
      (Number.isFinite(event.tiltX) ? event.tiltX : 0) + ' / ' +
      (Number.isFinite(event.tiltY) ? event.tiltY : 0);
    els.diagAngles.textContent =
      Number.isFinite(event.altitudeAngle) && Number.isFinite(event.azimuthAngle)
        ? event.altitudeAngle.toFixed(2) + ' / ' + event.azimuthAngle.toFixed(2)
        : '—';
    els.diagCoalesced.textContent = coalescedCount === undefined ? '—' : String(coalescedCount);
    els.diagRate.textContent = Number.isFinite(rate) ? rate.toFixed(0) + ' Hz' : '—';
    els.diagHover.textContent =
      (event.pointerType || '—') + (event.buttons === 0 ? ' · hover' : ' · down');
    updateBadge(event.pointerType, pressure);
  }

  function shouldAcceptPointerType(pointerType) {
    if (pointerType === 'pen') return true;
    if (pointerType === 'mouse') return true;
    if (pointerType === 'touch') return state.penOnly === false;
    return false;
  }

  function onPointerDown(event) {
    updateDiagnostics(event, 0);
    if (event.button !== 0) return;

    if (!shouldAcceptPointerType(event.pointerType)) {
      return;
    }

    if (activePointerId !== null) {
      // A second finger cancels an in-progress finger stroke; pen strokes are
      // never interrupted by a palm or another finger.
      if (event.pointerType === 'touch' && activePointerType === 'touch') {
        currentStroke = null;
        activePointerId = null;
        activePointerType = null;
        redrawCanvas();
        updateButtons();
      }
      return;
    }

    if (!targetCharacter()) {
      const missing = missingCharacters();
      if (missing.length) {
        const started = setEditPosition(nextUnrecordedFrom(0, false), {});
        if (!started) return;
      } else {
        toast(sourceText().trim()
          ? '文段中的字符都已录入。请点击段落预览中的文字重新录入。'
          : '请先输入或打开一个文段。', true);
        return;
      }
    }

    // Writing takes over from any pending text selection.
    if (previewSelectionStart >= 0 || previewSelectionEnd >= 0) clearPreviewSelection();
    lastTextareaSelection = '';
    lastPreviewSelection = '';

    // Starting a new draft (first stroke): write at the natural position, not
    // offset by any adjust adopted from the previously saved glyph. The old
    // saved glyph stays as-is until this rewrite is confirmed.
    if (!draftStrokes.length) {
      currentAdjust = F.NotebookMetrics.defaultAdjust();
    }
    cancelDraftCheck();
    activePointerId = event.pointerId;
    activePointerType = event.pointerType;
    currentStroke = { points: [] };
    smoothLast = null;
    appendPointFromEvent(event);
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch (error) {
      // Pointer capture is optional; drawing still works inside the canvas.
    }
    if (event.pointerType === 'pen' || event.pointerType === 'mouse') {
      event.preventDefault();
    }
    redrawCanvas();
  }

  function onPointerMove(event) {
    if (typeof event.getCoalescedEvents === 'function' && event.pointerId !== activePointerId) {
      updateDiagnostics(event, 0);
    }
    if (event.pointerId !== activePointerId || !currentStroke) {
      return;
    }
    if (event.pointerType === 'pen' && event.buttons === 0) return;

    const samples = coalescedSamples(event);
    for (const sample of samples) {
      appendPointFromEvent(sample);
    }
    const startedAt = currentStroke.points.length ? currentStroke.points[0].time : event.timeStamp / 1000;
    const elapsed = Math.max(0.001, event.timeStamp / 1000 - startedAt);
    updateDiagnostics(event, samples.length, currentStroke.points.length / elapsed);
    redrawCanvas();
    if (event.pointerType === 'pen' || event.pointerType === 'mouse') {
      event.preventDefault();
    }
  }

  function finishPointer(event, cancelled) {
    if (event.pointerId !== activePointerId || !currentStroke) return;
    if (!cancelled) {
      appendPointFromEvent(event);
      if (currentStroke.points.length) {
        draftStrokes.push(currentStroke);
      }
    }
    currentStroke = null;
    smoothLast = null;
    activePointerId = null;
    activePointerType = null;
    try {
      canvas.releasePointerCapture(event.pointerId);
    } catch (error) {
      // Ignore.
    }
    redrawCanvas();
    updateButtons();
    scheduleDraftCheck();
  }

  function onPointerUp(event) {
    updateDiagnostics(event, 0);
    finishPointer(event, false);
  }

  function onPointerCancel(event) {
    updateDiagnostics(event, 0);
    finishPointer(event, true);
  }

  function bindCanvas() {
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('lostpointercapture', function (event) {
      if (event.pointerId === activePointerId) finishPointer(event, true);
    });
    canvas.addEventListener('pointerenter', function (event) {
      updateDiagnostics(event, 0);
    });
    canvas.addEventListener('contextmenu', function (event) {
      event.preventDefault();
    });
    canvas.addEventListener('gesturestart', function (event) {
      event.preventDefault();
    });
    canvas.addEventListener('touchstart', function (event) {
      for (const touch of event.changedTouches) {
        if (touch.touchType) {
          els.diagTouchType.textContent = touch.touchType;
        }
        if (touch.touchType === 'stylus') {
          event.preventDefault();
        }
      }
    }, { passive: false });
    canvas.addEventListener('touchend', function (event) {
      for (const touch of event.changedTouches) {
        if (touch.touchType === 'stylus') {
          event.preventDefault();
        }
      }
    }, { passive: false });
  }

  /* ---------------- Ribbon / document dialog ---------------- */

  function focusableIn(container) {
    return Array.from(container.querySelectorAll(
      'button:not([disabled]):not([hidden]), textarea:not([disabled]), input:not([type="hidden"]):not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
    )).filter(function (element) {
      return !element.closest('[hidden]') && element.getClientRects().length > 0;
    });
  }

  function trapFocusIn(container, event) {
    const elements = focusableIn(container);
    if (!elements.length) {
      event.preventDefault();
      return;
    }
    const first = elements[0];
    const last = elements[elements.length - 1];
    const active = document.activeElement;
    const inside = elements.indexOf(active) !== -1;
    if (event.shiftKey) {
      if (!inside || active === first) {
        last.focus();
        event.preventDefault();
      }
    } else if (!inside || active === last) {
      first.focus();
      event.preventDefault();
    }
  }

  /* ---------------- Responsive ribbon overflow ---------------- */

  let ribbonGroupEls = [];
  let ribbonDividerEls = [];
  let ribbonCollapsedIndexes = new Set();
  let ribbonActiveIndex = 0;
  let ribbonLayoutFrame = 0;
  let ribbonLastWidth = -1;

  function applyRibbonVisibility() {
    if (!ribbonGroupEls.length) return;
    const hasOverflow = ribbonCollapsedIndexes.size > 0;
    if (!hasOverflow) ribbonActiveIndex = 0;
    const editorView = ribbonActiveIndex === 0;
    let previousVisible = false;
    for (let i = 0; i < ribbonGroupEls.length; i += 1) {
      const visible = !hasOverflow
        || (editorView ? !ribbonCollapsedIndexes.has(i) : ribbonActiveIndex === i);
      ribbonGroupEls[i].classList.toggle('is-ribbon-hidden', !visible);
      if (i > 0 && ribbonDividerEls[i - 1]) {
        ribbonDividerEls[i - 1].classList.toggle('is-ribbon-hidden', !(visible && previousVisible));
      }
      previousVisible = visible;
    }
    const nav = document.getElementById('ribbonOverflowTabs');
    if (!nav) return;
    nav.hidden = !hasOverflow;
    for (const tab of nav.querySelectorAll('[data-ribbon-index]')) {
      const index = Number(tab.getAttribute('data-ribbon-index'));
      const visibleTab = hasOverflow && (index === 0 || ribbonCollapsedIndexes.has(index));
      const active = visibleTab && index === ribbonActiveIndex;
      tab.hidden = !visibleTab;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-pressed', active ? 'true' : 'false');
      tab.title = active ? '当前标签页：' + tab.textContent : '切换至' + tab.textContent + '标签页';
    }
  }

  function updateRibbonOverflow() {
    const strip = document.querySelector('.ribbon-strip');
    if (!strip || !ribbonGroupEls.length) return;
    ribbonLastWidth = strip.clientWidth;
    strip.style.minHeight = '';
    strip.classList.add('is-measuring');
    for (const group of ribbonGroupEls) group.classList.remove('is-ribbon-hidden');
    for (const divider of ribbonDividerEls) divider.classList.remove('is-ribbon-hidden');
    const fullStripHeight = strip.getBoundingClientRect().height;
    const stripStyle = getComputedStyle(strip);
    const available = strip.clientWidth
      - (parseFloat(stripStyle.paddingLeft) || 0)
      - (parseFloat(stripStyle.paddingRight) || 0);
    function measure(el) {
      const style = getComputedStyle(el);
      return el.getBoundingClientRect().width
        + (parseFloat(style.marginLeft) || 0)
        + (parseFloat(style.marginRight) || 0);
    }
    const groupWidths = ribbonGroupEls.map(measure);
    const dividerWidths = ribbonDividerEls.map(measure);
    let total = groupWidths.reduce(function (sum, width) { return sum + width; }, 0)
      + dividerWidths.reduce(function (sum, width) { return sum + width; }, 0);
    const collapsed = new Set();
    // Only the right-hand groups become tabs. The 编辑 view (index 0) stays
    // as the default page and always contains any groups that still fit.
    for (let i = ribbonGroupEls.length - 1; i >= 1 && total > available + 0.5; i -= 1) {
      collapsed.add(i);
      total -= groupWidths[i];
      if (i > 0) total -= dividerWidths[i - 1] || 0;
    }
    strip.style.minHeight = Math.ceil(fullStripHeight) + 'px';
    strip.classList.remove('is-measuring');
    ribbonCollapsedIndexes = collapsed;
    if (!collapsed.size) ribbonActiveIndex = 0;
    else if (ribbonActiveIndex !== 0 && !collapsed.has(ribbonActiveIndex)) ribbonActiveIndex = 0;
    applyRibbonVisibility();
  }

  function scheduleRibbonOverflow() {
    if (ribbonLayoutFrame) return;
    ribbonLayoutFrame = requestAnimationFrame(function () {
      ribbonLayoutFrame = 0;
      updateRibbonOverflow();
    });
  }

  function setupRibbonOverflow() {
    const strip = document.querySelector('.ribbon-strip');
    const nav = document.getElementById('ribbonOverflowTabs');
    if (!strip || !nav) return;
    ribbonGroupEls = Array.from(strip.children).filter(function (el) {
      return el.classList.contains('ribbon-group');
    });
    ribbonDividerEls = Array.from(strip.children).filter(function (el) {
      return el.classList.contains('ribbon-divider');
    });
    if (!ribbonGroupEls.length) return;
    const labels = ['编辑', '移动', '工具', '文件'];
    ribbonGroupEls.forEach(function (group, index) {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'ribbon-overflow-tab';
      tab.textContent = labels[index] || group.getAttribute('aria-label') || '';
      tab.setAttribute('data-ribbon-index', String(index));
      tab.setAttribute('aria-pressed', 'false');
      tab.addEventListener('click', function () {
        if (ribbonActiveIndex === index) return;
        ribbonActiveIndex = index;
        applyRibbonVisibility();
        for (const item of ribbonGroupEls) {
          if (!item.classList.contains('is-ribbon-hidden')) revealChange(item);
        }
      });
      nav.appendChild(tab);
    });
    if (window.ResizeObserver) {
      const observer = new ResizeObserver(function () {
        if (strip.clientWidth === ribbonLastWidth) return;
        scheduleRibbonOverflow();
      });
      observer.observe(strip);
    }
    window.addEventListener('resize', scheduleRibbonOverflow);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(scheduleRibbonOverflow);
    }
    updateRibbonOverflow();
  }

  function openDocDialog() {
    if (!els.docDialog.hidden) return;
    docDialogShowsDefault = !state.paragraphText;
    els.paragraphInput.value = state.paragraphText || sourceText();
    els.docDialog.hidden = false;
    setAppLocked(true);
    els.docDialog.scrollTop = 0;
    try {
      els.docDialogCard.focus({ preventScroll: true });
    } catch (error) {
      els.docDialogCard.focus();
    }
  }

  function closeDocDialog() {
    if (els.docDialog.hidden) return;
    docDialogShowsDefault = false;
    els.docDialog.hidden = true;
    if (els.onboarding.hidden) setAppLocked(false);
    const active = document.activeElement;
    if (active && els.docDialog.contains(active) && els.openTextButton.getClientRects().length > 0) {
      try {
        els.openTextButton.focus({ preventScroll: true });
      } catch (error) {
        // Focus is a nicety, not a prerequisite for closing the dialog.
      }
    }
  }

  function openHelpDialog(returnFocus) {
    if (!els.helpDialog.hidden) return;
    helpDialogReturnFocus = returnFocus || null;
    els.helpDialog.hidden = false;
    setAppLocked(true);
    els.helpDialog.scrollTop = 0;
    try {
      els.helpDialogCard.focus({ preventScroll: true });
    } catch (error) {
      els.helpDialogCard.focus();
    }
  }

  function closeHelpDialog() {
    if (els.helpDialog.hidden) return;
    els.helpDialog.hidden = true;
    if (els.onboarding.hidden) setAppLocked(false);
    const target = helpDialogReturnFocus;
    helpDialogReturnFocus = null;
    if (target && target.getClientRects().length > 0) {
      try {
        target.focus({ preventScroll: true });
      } catch (error) {
        // Focus restoration is optional.
      }
    }
  }

  function fontCharacterStats() {
    const ownSet = new Set(Object.keys(state.glyphs));
    const baseChars = importedFont
      ? importedFont.supportedBMPCharacters().filter(function (character) { return !isBaseGlyphRemoved(character); })
      : [];
    let baseOnly = 0;
    const all = new Set(ownSet);
    for (const character of baseChars) {
      all.add(character);
      if (!ownSet.has(character)) baseOnly += 1;
    }
    return {
      own: ownSet.size,
      baseOnly: baseOnly,
      total: all.size,
      missing: missingCharacters().length,
    };
  }

  function renderFontInfo() {
    const metadata = normalizeFontMetadata(state.fontMetadata);
    if (els.fontInfoFamily) els.fontInfoFamily.textContent = metadata.familyName;
    if (els.fontInfoCjkFamily) els.fontInfoCjkFamily.textContent = metadata.cjkFamily;
    if (els.fontInfoVersion) els.fontInfoVersion.textContent = metadata.version;
    if (els.fontInfoDesigner) els.fontInfoDesigner.textContent = metadata.designer || '—';
    if (els.fontInfoCopyright) els.fontInfoCopyright.textContent = metadata.copyright || '—';
    const stats = fontCharacterStats();
    if (els.fontInfoCharacterCount) els.fontInfoCharacterCount.textContent = String(stats.total);
    if (els.fontInfoOwnCount) els.fontInfoOwnCount.textContent = String(stats.own);
    if (els.fontInfoBaseCount) els.fontInfoBaseCount.textContent = String(stats.baseOnly);
    if (els.fontInfoMissingCount) els.fontInfoMissingCount.textContent = String(stats.missing);
    if (els.metadataCharacterCount) els.metadataCharacterCount.textContent = String(stats.total);
  }

  function fillMetadataDialog() {
    const metadata = normalizeFontMetadata(state.fontMetadata);
    els.metadataFamilyInput.value = metadata.familyName;
    els.metadataCjkFamilyInput.value = metadata.cjkFamily;
    els.metadataVersionInput.value = metadata.version;
    els.metadataDesignerInput.value = metadata.designer;
    els.metadataCopyrightInput.value = metadata.copyright;
    const stats = fontCharacterStats();
    els.metadataCharacterCount.textContent = String(stats.total);
  }

  function openMetadataDialog(returnFocus) {
    if (!els.metadataDialog.hidden) return;
    metadataDialogReturnFocus = returnFocus || null;
    fillMetadataDialog();
    els.metadataDialog.hidden = false;
    setAppLocked(true);
    els.metadataDialog.scrollTop = 0;
    try {
      els.metadataFamilyInput.focus({ preventScroll: true });
      els.metadataFamilyInput.select();
    } catch (error) {
      els.metadataFamilyInput.focus();
    }
  }

  function closeMetadataDialog() {
    if (els.metadataDialog.hidden) return;
    els.metadataDialog.hidden = true;
    if (els.onboarding.hidden) setAppLocked(false);
    const target = metadataDialogReturnFocus;
    metadataDialogReturnFocus = null;
    if (target && target.getClientRects().length > 0) {
      try {
        target.focus({ preventScroll: true });
      } catch (error) {
        // Focus restoration is optional.
      }
    }
  }

  function saveMetadataDialog() {
    const familyName = cleanFontMetadataText(els.metadataFamilyInput.value, 64);
    const cjkFamily = cleanFontMetadataText(els.metadataCjkFamilyInput.value, 64);
    const version = cleanFontMetadataText(els.metadataVersionInput.value, 24);
    if (!familyName) {
      toast('字体名称不能为空。', true);
      els.metadataFamilyInput.focus();
      return;
    }
    if (!cjkFamily) {
      toast('中文名称不能为空。', true);
      els.metadataCjkFamilyInput.focus();
      return;
    }
    if (!/^\d+(?:\.\d+){0,2}$/.test(version)) {
      toast('版本格式无效，应为 1.000。', true);
      els.metadataVersionInput.focus();
      return;
    }
    state.fontMetadata = normalizeFontMetadata({
      familyName: familyName,
      cjkFamily: cjkFamily,
      version: version,
      designer: els.metadataDesignerInput.value,
      copyright: els.metadataCopyrightInput.value,
    });
    lastExportFile = null;
    scheduleSave();
    renderStats();
    closeMetadataDialog();
    toast('元数据已保存。');
  }

  /* ---------------- UI events ---------------- */

  function clearQueueIfNeeded() {
    resetSessionToFirstMissing();
    resetDraft();
  }

  function bindEvents() {
    bindCanvas();

    // Apple Pencil Scribble: iPadOS may turn Pencil taps / handwriting into
    // system text input when the paragraph textarea still has focus, which
    // steals taps meant for the floating toolbar or canvas. Blur the textarea
    // whenever the user touches anything else with the Pencil (or a finger).
    document.addEventListener('pointerdown', function (event) {
      const active = document.activeElement;
      if (active !== els.paragraphInput) return;
      if (event.target === active || (active && active.contains && active.contains(event.target))) return;
      active.blur();
    }, true);

    els.openTextButton.addEventListener('click', function () {
      openDocDialog();
    });
    els.docCloseButton.addEventListener('click', closeDocDialog);
    els.docDoneButton.addEventListener('click', closeDocDialog);
    els.docChooseFileButton.addEventListener('click', function () {
      els.textFileInput.click();
    });
    els.docPresetDefault.addEventListener('click', function () {
      applyPreset('default');
    });
    els.docPresetDrugs.addEventListener('click', function () {
      applyPreset('drugs');
    });
    els.docDialog.addEventListener('click', function (event) {
      if (event.target === els.docDialog) closeDocDialog();
    });
    els.docDialog.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeDocDialog();
        return;
      }
      if (event.key === 'Tab') trapFocusIn(els.docDialogCard, event);
    });
    els.helpButtonTop.addEventListener('click', function () {
      openHelpDialog(els.helpButtonTop);
    });
    els.helpButtonFile.addEventListener('click', function () {
      openHelpDialog(els.helpButtonFile);
    });
    els.helpCloseButton.addEventListener('click', closeHelpDialog);
    els.helpDoneButton.addEventListener('click', closeHelpDialog);
    els.helpDialog.addEventListener('click', function (event) {
      if (event.target === els.helpDialog) closeHelpDialog();
    });
    els.helpDialog.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeHelpDialog();
        return;
      }
      if (event.key === 'Tab') trapFocusIn(els.helpDialogCard, event);
    });
    els.saveButtonTop.addEventListener('click', openExportPage);
    els.openMetadataButton.addEventListener('click', function () {
      openMetadataDialog(els.openMetadataButton);
    });
    els.metadataCloseButton.addEventListener('click', closeMetadataDialog);
    els.metadataCancelButton.addEventListener('click', closeMetadataDialog);
    els.metadataSaveButton.addEventListener('click', saveMetadataDialog);
    els.metadataDialog.addEventListener('click', function (event) {
      if (event.target === els.metadataDialog) closeMetadataDialog();
    });
    els.metadataDialog.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMetadataDialog();
        return;
      }
      if (event.key === 'Tab') {
        trapFocusIn(els.metadataDialogCard, event);
        return;
      }
      if (event.key === 'Enter' && event.target && event.target.classList &&
        event.target.classList.contains('metadata-input')) {
        event.preventDefault();
        saveMetadataDialog();
      }
    });
    for (const item of document.querySelectorAll('.more-panel .menu-item')) {
      item.addEventListener('click', function () {
        const details = item.closest('details');
        if (details) details.open = false;
      });
    }
    // Close a slider popover when clicking anywhere else (or pressing Esc).
    document.addEventListener('pointerdown', function (event) {
      for (const dropdown of document.querySelectorAll('.rb-dropdown[open]')) {
        if (!dropdown.contains(event.target)) dropdown.open = false;
      }
    }, true);
    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      const open = document.querySelector('.rb-dropdown[open]');
      if (open) {
        open.open = false;
        const summary = open.querySelector('summary');
        if (summary) summary.focus();
      }
    }, true);
    els.textFileInput.addEventListener('change', function () {
      const file = els.textFileInput.files && els.textFileInput.files[0];
      els.textFileInput.value = '';
      handleOpenFile(file);
    });
    els.onboardWelcomeStart.addEventListener('click', function () {
      showOnboardStep(1);
    });
    els.onboardContinue.addEventListener('click', function () {
      if (!onboardingHasCache()) return;
      // Resume immediately: either the saved paragraph already identifies the
      // order, or an empty paragraph means the default 医学常用字表 is in use.
      closeOnboarding();
    });
    els.onboardFont.addEventListener('click', function () {
      els.fontFileInput.click();
      showOnboardStep(2);
    });
    els.onboardFresh.addEventListener('click', startFreshWorkspace);
    els.onboardOpenDoc.addEventListener('click', function () {
      closeOnboarding();
      els.textFileInput.click();
    });
    els.onboardDefault.addEventListener('click', onboardChooseDefault);
    els.onboardDrugs.addEventListener('click', function () {
      applyPreset('drugs');
    });
    // The onboarding is the only modal without a close button: keep keyboard
    // focus inside the visible step (older browsers may not support `inert`)
    // and never let Escape dismiss the gate.
    els.onboarding.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        return;
      }
      if (event.key !== 'Tab') return;
      const buttons = visibleOnboardButtons();
      if (!buttons.length) {
        event.preventDefault();
        return;
      }
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      const active = document.activeElement;
      const inside = buttons.indexOf(active) !== -1;
      if (event.shiftKey) {
        if (!inside || active === first) {
          last.focus();
          event.preventDefault();
        }
      } else if (!inside || active === last) {
        first.focus();
        event.preventDefault();
      }
    });
    document.addEventListener('focusin', function (event) {
      if (els.onboarding.hidden) return;
      if (els.onboarding.contains(event.target)) return;
      focusOnboard();
    });
    // Clicking the dimmed backdrop is a no-op: it must not dismiss the gate
    // or leave keyboard focus on the locked page behind it.
    els.onboarding.addEventListener('click', function (event) {
      if (event.target !== els.onboarding) return;
      focusOnboard();
    });
    els.openFontButton.addEventListener('click', function () {
      els.fontFileInput.click();
    });
    els.fontFileInput.addEventListener('change', function () {
      const file = els.fontFileInput.files && els.fontFileInput.files[0];
      els.fontFileInput.value = '';
      handleFontFile(file);
    });

    els.paragraphInput.addEventListener('input', function () {
      docDialogShowsDefault = false;
      state.paragraphText = els.paragraphInput.value;
      clearPreviewSelection();
      lastPreviewSelection = '';
      lastTextareaSelection = '';
      clearQueueIfNeeded();
      saveStateNow();
      renderAll();
    });

    els.startNextButton.addEventListener('click', function () {
      const missing = missingCharacters();
      if (!missing.length) {
        toast('文段中的字符都已录入。可在段落预览中选中文字重新录入。');
        return;
      }
      const start = editIndex >= 0 ? editIndex + 1 : 0;
      if (setEditPosition(nextUnrecordedFrom(start, true), {})) {
        setStatus('按文段顺序录入未录入字符：共 ' + missing.length + ' 个。');
      }
    });

    // Remember the last text selection made inside the paragraph textarea as a
    // fallback for 重写; tapping the button blurs the textarea and clears the DOM
    // selection, hence these snapshots.
    function captureTextareaSelection() {
      const input = els.paragraphInput;
      if (!input || input.selectionStart == null) return;
      if (input.selectionEnd > input.selectionStart) {
        const text = input.value.slice(input.selectionStart, input.selectionEnd);
        if (text) {
          lastTextareaSelection = text;
          lastPreviewSelection = '';
        }
      }
      updateButtons();
    }
    ['select', 'keyup', 'pointerup', 'touchend', 'click', 'blur'].forEach(function (name) {
      els.paragraphInput.addEventListener(name, captureTextareaSelection);
    });

    // Drag across the preview to select a contiguous character range. A tap
    // (no movement) keeps the old behaviour: select that character for
    // recording / re-recording.
    let previewDrag = null;
    els.paragraphPreview.addEventListener('pointerdown', function (event) {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (event.button !== undefined && event.button !== 0) return;
      // Never start a selection inside the highlighted writing box, or while
      // the current character has an unconfirmed draft (at least one stroke).
      if (draftStrokes.length || currentStroke) return;
      if (event.target.closest && event.target.closest('#writingCanvas')) return;
      const charSpan = event.target.closest ? event.target.closest('.preview-char') : null;
      if (!charSpan || !els.paragraphPreviewText.contains(charSpan)) return;
      const index = Number(charSpan.dataset.index);
      if (!Number.isFinite(index) || index < 0) return;
      clearPreviewSelection();
      previewDrag = {
        pointerId: event.pointerId,
        anchorIndex: index,
        focusIndex: index,
        startX: event.clientX,
        startY: event.clientY,
        moved: false,
      };
      try {
        els.paragraphPreview.setPointerCapture(event.pointerId);
      } catch (error) {
        // Pointer capture is optional; the drag still works inside the preview.
      }
      if (event.pointerType !== 'touch') event.preventDefault();
    });
    els.paragraphPreview.addEventListener('pointermove', function (event) {
      if (!previewDrag || event.pointerId !== previewDrag.pointerId) return;
      if (!previewDrag.moved) {
        const dx = event.clientX - previewDrag.startX;
        const dy = event.clientY - previewDrag.startY;
        if (Math.hypot(dx, dy) < PREVIEW_SELECTION_DRAG_THRESHOLD) return;
        previewDrag.moved = true;
      }
      const index = previewIndexAtPoint(event.clientX, event.clientY);
      if (index < 0) return;
      previewDrag.focusIndex = index;
      // A drag is only a range selection once it reaches another character.
      // This keeps a slightly wobbly tap from becoming a one-character range.
      if (index === previewDrag.anchorIndex &&
          previewSelectionStart < 0 && previewSelectionEnd < 0) return;
      setPreviewSelection(previewDrag.anchorIndex, index);
      if (event.pointerType !== 'touch') event.preventDefault();
    });
    function finishPreviewDrag(event, cancelled) {
      if (!previewDrag || event.pointerId !== previewDrag.pointerId) return;
      const drag = previewDrag;
      previewDrag = null;
      try {
        els.paragraphPreview.releasePointerCapture(event.pointerId);
      } catch (error) {
        // Ignore a missing capture.
      }
      suppressNextPreviewClick = true;
      setTimeout(function () { suppressNextPreviewClick = false; }, 0);
      if (cancelled) {
        // A cancelled pointer usually means the browser took over for a
        // scroll; do not leave an accidental partial selection behind.
        clearPreviewSelection();
        return;
      }
      if (drag.moved) {
        if (previewSelectionStart >= 0 && previewSelectionEnd >= previewSelectionStart) {
          const count = els.paragraphPreviewText.querySelectorAll('.preview-char.is-selected').length;
          setStatus('已选择 ' + count + ' 个字符，可点「重写」清除所选字形记录。');
        }
      } else {
        selectPosition(drag.anchorIndex);
      }
    }
    els.paragraphPreview.addEventListener('pointerup', function (event) {
      finishPreviewDrag(event, false);
    });
    els.paragraphPreview.addEventListener('pointercancel', function (event) {
      finishPreviewDrag(event, true);
    });

    els.paragraphPreview.addEventListener('click', function (event) {
      if (suppressNextPreviewClick) return;
      const target = event.target.closest ? event.target.closest('.preview-char') : null;
      if (!target || !target.dataset.character) return;
      if (window.getSelection && window.getSelection().toString().length > 0) return;
      selectPosition(Number(target.dataset.index));
    });
    // Keep the floating toolbar glued above the marker while the preview scrolls.
    els.paragraphPreview.addEventListener('scroll', function () {
      positionWritingCanvas();
    });

    els.queueChips.addEventListener('click', function (event) {
      const button = event.target.closest ? event.target.closest('.queue-chip') : null;
      if (!button) return;
      selectCharacter(button.textContent);
    });

    els.confirmButton.addEventListener('click', confirmCurrentGlyph);
    els.undoStrokeButton.addEventListener('click', undoStroke);
    els.clearStrokesButton.addEventListener('click', rewriteCurrentOrSelection);
    els.ftConfirm.addEventListener('click', confirmCurrentGlyph);
    els.ftUndo.addEventListener('click', undoStroke);
    els.ftRewrite.addEventListener('click', rewriteCurrentOrSelection);
    els.ftUp.addEventListener('click', function () { nudgeAdjust('up'); });
    els.ftDown.addEventListener('click', function () { nudgeAdjust('down'); });
    els.ftLeft.addEventListener('click', function () { nudgeAdjust('left'); });
    els.ftRight.addEventListener('click', function () { nudgeAdjust('right'); });
    els.ftBigger.addEventListener('click', function () { nudgeAdjust('bigger'); });
    els.ftSmaller.addEventListener('click', function () { nudgeAdjust('smaller'); });
    els.moveUpButton.addEventListener('click', function () { nudgeAdjust('up'); });
    els.moveDownButton.addEventListener('click', function () { nudgeAdjust('down'); });
    els.moveLeftButton.addEventListener('click', function () { nudgeAdjust('left'); });
    els.moveRightButton.addEventListener('click', function () { nudgeAdjust('right'); });
    els.scaleUpButton.addEventListener('click', function () { nudgeAdjust('bigger'); });
    els.scaleDownButton.addEventListener('click', function () { nudgeAdjust('smaller'); });
    els.alignDraftButton.addEventListener('click', alignDraft);
    els.alignCurrentButton.addEventListener('click', alignCurrentGlyph);
    els.alignAllButton.addEventListener('click', alignAllGlyphs);
    els.resetAllButton.addEventListener('click', resetAllProgress);

    els.strokeWidthInput.addEventListener('input', function () {
      updateStrokeWidth(els.strokeWidthInput.value);
    });
    els.strokeThinnerButton.addEventListener('click', function () {
      updateStrokeWidth(state.strokeWidth - 4);
    });
    els.strokeThickerButton.addEventListener('click', function () {
      updateStrokeWidth(state.strokeWidth + 4);
    });

    els.previewFontSizeInput.addEventListener('input', function () {
      updatePreviewFontSize(els.previewFontSizeInput.value);
    });
    els.fontSizeSmallerButton.addEventListener('click', function () {
      updatePreviewFontSize(state.previewFontSize - 2);
    });
    els.fontSizeBiggerButton.addEventListener('click', function () {
      updatePreviewFontSize(state.previewFontSize + 2);
    });

    els.smoothInput.addEventListener('change', function () {
      state.smoothStroke = els.smoothInput.checked;
      scheduleSave();
    });
    els.smoothStrengthInput.addEventListener('input', function () {
      state.smoothStrength = clampSmoothStrength(els.smoothStrengthInput.value);
      els.smoothStrengthValue.textContent = state.smoothStrength + '%';
      scheduleRibbonOverflow();
      scheduleSave();
    });
    // Disable Safari double-tap zoom and pinch gestures.
    document.addEventListener('dblclick', function (event) {
      event.preventDefault();
    }, { passive: false });
    document.addEventListener('gesturestart', function (event) {
      event.preventDefault();
    }, { passive: false });

    els.penOnlyInput.addEventListener('change', function () {
      state.penOnly = els.penOnlyInput.checked;
      scheduleSave();
    });

    els.exportButton.addEventListener('click', openExportPage);
    els.exportClose.addEventListener('click', closeExportPage);
    els.exportConfirmButton.addEventListener('click', function () {
      exportFont();
      closeExportPage();
    });
    els.fillFontButton.addEventListener('click', function () {
      els.fillFontInput.click();
    });
    els.fillFontInput.addEventListener('change', function () {
      const file = els.fillFontInput.files && els.fillFontInput.files[0];
      els.fillFontInput.value = '';
      handleFillFontFile(file);
    });
    for (const input of document.querySelectorAll('input[name="fillMode"]')) {
      input.addEventListener('change', function () {
        if (!input.checked) return;
        exportFillMode = input.value;
        renderExportPreviews();
      });
    }
    els.shareButton.addEventListener('click', shareFont);
    els.removeFontButton.addEventListener('click', removeImportedFont);

    els.backupButton.addEventListener('click', backupJSON);
    els.restoreButton.addEventListener('click', function () {
      els.restoreInput.click();
    });
    els.restoreInput.addEventListener('change', function () {
      const file = els.restoreInput.files && els.restoreInput.files[0];
      els.restoreInput.value = '';
      if (file) restoreJSON(file);
    });

    els.diagnosticsToggle.addEventListener('click', function () {
      const willShow = els.diagPanel.hidden;
      els.diagPanel.hidden = !willShow;
      els.diagnosticsToggle.setAttribute('aria-expanded', String(willShow));
    });

    document.addEventListener('selectionchange', function () {
      if (!window.getSelection) return;
      const selection = window.getSelection();
      const selectedText = selection ? selection.toString() : '';
      if (!selectedText) return;
      const anchor = selection.anchorNode;
      if (anchor && (anchor === els.paragraphPreview || els.paragraphPreview.contains(anchor))) {
        lastPreviewSelection = selectedText;
        lastTextareaSelection = '';
        updateButtons();
      }
    });

    window.addEventListener('keydown', function (event) {
      // The onboarding gate owns the screen until the user picks a way to
      // start: typing shortcuts must not edit or clear background strokes.
      if (!els.onboarding.hidden || !els.docDialog.hidden || !els.exportPage.hidden ||
        !els.helpDialog.hidden || !els.metadataDialog.hidden) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT') return;
      if (event.key === 'Enter' && document.activeElement === els.alignDraftButton) return;
      if (event.key === 'Escape' && draftDrift) {
        cancelDraftCheck();
        event.preventDefault();
        return;
      }
      if (event.key === 'z' || event.key === 'Z') {
        undoStroke();
        event.preventDefault();
      } else if (event.key === 'Escape') {
        clearStrokes();
        event.preventDefault();
      } else if (event.key === 'Backspace' || event.key === 'Delete') {
        undoStroke();
        event.preventDefault();
      } else if (event.key === 'Enter') {
        if (targetCharacter() && draftStrokes.length) {
          confirmCurrentGlyph();
          event.preventDefault();
        }
      }
    });

    window.addEventListener('resize', function () {
      updateCanvasSize();
    });

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(function () {
        setupCanvas();
      });
      observer.observe(canvas);
      const correctionObserver = new ResizeObserver(function () {
        setupCorrectionCanvas();
      });
      correctionObserver.observe(correctionCanvas);
      const previewObserver = new ResizeObserver(function () {
        updateCanvasSize();
      });
      previewObserver.observe(els.paragraphPreview);
    }
  }

  /* ---------------- Onboarding ---------------- */

  let onboardLoadTimer = 0;

  function onboardingHasCache() {
    return Boolean(importedFont) || characterCount() > 0 || state.paragraphText.trim().length > 0;
  }

  async function startFreshWorkspace() {
    if (els.onboardStep1.inert) return;
    if (onboardingHasCache() && !window.confirm(
      '从头开始会清除本机保存的字形、文稿和底稿缓存，并恢复默认设置。原始字体文件不会被删除。确定继续吗？'
    )) return;

    const fresh = defaultState();
    clearTimeout(saveTimer);
    els.onboardStep1.inert = true;
    try {
      // Queue behind any startup save. Keep the existing session intact on failure.
      const result = await F.Store.save(fresh, { clearBase: true });
      if (!result.ok) throw result.error;
    } catch (error) {
      window.alert('无法重置本地进度。请检查浏览器存储权限和可用空间后重试。');
      return;
    } finally {
      els.onboardStep1.inert = false;
    }

    state = fresh;
    importedFont = null;
    importedFontBuffer = null;
    clearBasePreviewFont();
    clearPreviewFace();
    lastAdjustTarget = null;
    currentAdjust = F.NotebookMetrics.defaultAdjust();
    lastExportFile = null;
    resetDraft();
    resetSessionToFirstMissing();
    refreshNormalized();
    setStatus('');
    renderAll();
    showOnboardStep(2);
  }

  // Until the user confirms how to start, the whole background is inert (no
  // pointer, focus, screen-reader or keyboard access) and the page behind the
  // gate cannot scroll. This also runs before the first paint via the HTML:
  // the overlay is visible from the initial markup, not added after init.
  function setAppLocked(locked) {
    if (els.appShell) {
      if (locked) {
        els.appShell.setAttribute('inert', '');
        els.appShell.setAttribute('aria-hidden', 'true');
      } else {
        els.appShell.removeAttribute('inert');
        els.appShell.removeAttribute('aria-hidden');
      }
    }
    document.body.classList.toggle('onboarding-open', locked);
  }

  function updateWelcomeDevice() {
    const ua = navigator.userAgent || '';
    const platform = navigator.platform || '';
    const touchPoints = Number(navigator.maxTouchPoints) || 0;
    const isIPad = /iPad/i.test(ua) || (platform === 'MacIntel' && touchPoints > 1);
    els.onboardDeviceNote.hidden = isIPad;
  }

  function visibleOnboardButtons() {
    const step = [els.onboardWelcome, els.onboardStep1, els.onboardStep2].find(function (section) {
      return section && !section.hidden;
    }) || els.onboardStep1;
    return Array.from(step.querySelectorAll('button')).filter(function (button) {
      return !button.hidden && !button.disabled && button.getClientRects().length > 0;
    });
  }

  function focusOnboard() {
    if (els.onboarding.hidden) return;
    const target = visibleOnboardButtons()[0] || els.onboardCard;
    if (!target) return;
    try {
      target.focus({ preventScroll: true });
    } catch (error) {
      target.focus();
    }
  }

  // Shown from the very first HTML paint while persisted state is still being
  // read. A slow IndexedDB / tablet never exposes an operable background.
  function showOnboardingLoading() {
    if (els.onboarding.hidden) return;
    els.onboardLoading.hidden = false;
    els.onboardLoading.classList.remove('is-error');
    els.onboardWelcome.hidden = true;
    els.onboardStep1.hidden = true;
    els.onboardStep2.hidden = true;
    els.onboardRetry.hidden = true;
    els.onboardLoadingTitle.textContent = '正在载入工作区…';
    els.onboardLoadingHint.textContent = '正在读取本地保存的进度。';
    if (onboardLoadTimer) clearTimeout(onboardLoadTimer);
    onboardLoadTimer = setTimeout(function () {
      onboardLoadTimer = 0;
      els.onboardLoadingHint.textContent = '正在读取本地保存的进度，首次载入可能较慢。';
    }, 2500);
  }

  function showOnboardingLoadError() {
    if (onboardLoadTimer) {
      clearTimeout(onboardLoadTimer);
      onboardLoadTimer = 0;
    }
    els.onboarding.hidden = false;
    setAppLocked(true);
    els.onboardWelcome.hidden = true;
    els.onboardStep1.hidden = true;
    els.onboardStep2.hidden = true;
    els.onboardLoading.hidden = false;
    els.onboardLoading.classList.add('is-error');
    els.onboardLoadingTitle.textContent = '载入失败';
    els.onboardLoadingHint.textContent = '本地进度仍保存在浏览器中。请重新载入。';
    els.onboardRetry.hidden = false;
    try {
      els.onboardRetry.focus({ preventScroll: true });
    } catch (error) {
      els.onboardRetry.focus();
    }
  }

  function showOnboardStep(step) {
    if (onboardLoadTimer) {
      clearTimeout(onboardLoadTimer);
      onboardLoadTimer = 0;
    }
    const isWelcome = step === 0;
    const isStep2 = step === 2;
    const hasCache = onboardingHasCache();
    els.onboarding.hidden = false;
    setAppLocked(true);
    els.onboardLoading.hidden = true;
    els.onboardLoading.classList.remove('is-error');
    els.onboardWelcome.hidden = !isWelcome;
    els.onboardStep1.hidden = isWelcome || isStep2;
    els.onboardStep2.hidden = !isStep2;
    if (isWelcome) updateWelcomeDevice();
    // No saved work, no “继续上次录入” option at all (not a greyed-out button).
    els.onboardContinue.hidden = !hasCache;
    els.onboardContinue.disabled = !hasCache;
    els.onboardCard.setAttribute('aria-labelledby',
      isWelcome ? 'onboardWelcomeTitle' : (isStep2 ? 'onboardStep2Title' : 'onboardTitle'));
    els.onboardCard.setAttribute('aria-describedby',
      isWelcome ? 'onboardWelcomeDesc' : (isStep2 ? 'onboardStep2Desc' : 'onboardDesc'));
    els.onboardCard.removeAttribute('aria-label');
    els.onboarding.scrollTop = 0;
    window.requestAnimationFrame(focusOnboard);
  }

  function closeOnboarding() {
    els.onboarding.hidden = true;
    setAppLocked(false);
  }

  function applyPreset(value) {
    if (value === 'drugs') {
      state.paragraphText = F.Presets.drugs.text;
      state.paragraphName = F.Presets.drugs.name;
    } else if (value === 'default') {
      state.paragraphText = '';
      state.paragraphName = '';
    } else {
      return;
    }
    resetDraft();
    resetSessionToFirstMissing();
    saveStateNow();
    renderAll();
    rebuildPreviewFont();
    closeOnboarding();
    if (!els.docDialog.hidden) closeDocDialog();
  }

  function onboardChooseDefault() {
    applyPreset('default');
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'https:' &&
        location.hostname !== 'localhost' &&
        location.hostname !== '127.0.0.1') {
      return;
    }
    const start = function () {
      const hadController = Boolean(navigator.serviceWorker.controller);
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        // A new service worker took over from an older one: reload once so the
        // page uses the new asset version instead of the stale cached shell.
        if (!hadController || window.__fluorineSwReloading) return;
        window.__fluorineSwReloading = true;
        window.location.reload();
      });
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (registration) {
        registration.update().catch(function () {});
        // Long-lived tablet tabs (iPad Safari keeps pages open for days) would
        // otherwise never look for a newer deployment. Check periodically and
        // whenever the page returns to the foreground.
        const checkForUpdate = function () {
          registration.update().catch(function () {});
        };
        document.addEventListener('visibilitychange', function () {
          if (document.visibilityState === 'visible') checkForUpdate();
        });
        setInterval(checkForUpdate, 5 * 60 * 1000);
      }).catch(function (error) {
        console.warn('Service worker registration failed', error);
      });
    };
    // init() awaits IndexedDB, so with deferred scripts it can finish after
    // the window load event has already fired. Register immediately in that
    // case instead of waiting for an event that will never come again.
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start);
  }

  // One-time compaction of old (uncompressed) stored strokes to shrink storage.
  function compressUncompressedGlyphs() {
    let changed = false;
    for (const key of Object.keys(state.glyphs)) {
      const glyph = state.glyphs[key];
      if (!glyph || glyph.compressed) continue;
      glyph.strokes = (glyph.strokes || []).map(function (stroke) {
        return F.NotebookMetrics.compressStroke(stroke);
      });
      glyph.compressed = true;
      changed = true;
    }
    return changed;
  }

  async function init() {
    state = buildState(await F.Store.load());
    compressUncompressedGlyphs();
    let restoredBase = false;
    if (F.Store && typeof F.Store.loadImportedFont === 'function') {
      try {
        const storedBase = await F.Store.loadImportedFont();
        if (storedBase && storedBase.buffer) {
          importedFontBuffer = storedBase.buffer;
          importedFont = F.ImportedFont.parse(storedBase.buffer, storedBase.name || '底稿字体.ttf');
          restoredBase = true;
        }
      } catch (error) {
        importedFont = null;
      }
    }
    els.paragraphInput.value = state.paragraphText;
    els.strokeWidthInput.value = String(state.strokeWidth);
    els.strokeWidthValue.textContent = String(state.strokeWidth);
    els.penOnlyInput.checked = state.penOnly !== false;
    els.smoothInput.checked = state.smoothStroke !== false;
    els.smoothStrengthInput.value = String(state.smoothStrength);
    els.smoothStrengthValue.textContent = state.smoothStrength + '%';
    bindEvents();
    setupRibbonOverflow();
    refreshNormalized();
    updateCanvasSize();

    resetSessionToFirstMissing();
    renderAll();
    if (hasAnyGlyph()) rebuildPreviewFont();

    setStatus(restoredBase ? '底稿字体已恢复。' : '');

    showOnboardStep(0);
    saveStateNow();
    registerServiceWorker();
  }

  function boot() {
    // The overlay is already on screen from the initial HTML; this only
    // refreshes the loading copy and starts the "still loading" hint timer
    // while IndexedDB / the saved base font are being read.
    showOnboardingLoading();
    init().catch(function (error) {
      console.error('Fluorine failed to initialize', error);
      showOnboardingLoadError();
    });
  }

  els.onboardRetry.addEventListener('click', function () {
    window.location.reload();
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
