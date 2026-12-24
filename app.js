// -----------------------------------------------------------------------------
// 1. CARTESIAN 7x7 GRID MAPS (NON-OVERLAPPING OUTER-RING NUMBERS)
// -----------------------------------------------------------------------------
const tsaheyluGrid = {
  a: [0, -1],  b: [0, -2],  c: [0, -3],
  d: [1, -2],  e: [1, -1],  f: [2, -2],  g: [2, -1],
  h: [1, 0],   i: [2, 0],
  j: [2, 1],   k: [1, 1],   l: [2, 2],   m: [1, 2],
  n: [0, 1],   o: [0, 2],   p: [0, 3],
  q: [-1, 2],  r: [-1, 1],  s: [-2, 2],  t: [-2, 1],
  u: [-1, 0],  v: [-2, 0],
  w: [-2, -1], x: [-1, -1], y: [-2, -2], z: [-1, -2]
};

const numberGrid = {
  '0': [1, -3],  '1': [2, -3],  '2': [3, 0],
  '3': [2, 3],   '4': [1, 3],   '5': [-1, 3],
  '6': [-2, 3],  '7': [-3, 0],  '8': [-2, -3],
  '9': [-1, -3]
};

const combinedGrid = { ...tsaheyluGrid, ...numberGrid };
const reverseLetters = buildReverseMap(tsaheyluGrid);
const reverseNumbers = buildReverseMap(numberGrid);
const reverseCombined = buildReverseMap(combinedGrid);

function buildReverseMap(map) {
  const rev = {};
  for (const [ch, vec] of Object.entries(map)) {
    rev[`${vec[0]},${vec[1]}`] = ch;
  }
  return rev;
}

const BASE_GRID_STEP = 5.5;
const BASE_WORD_BOX_W = 46;
const BASE_ROW_BOX_H = 48;
const MIN_SIZE_PT = 8;
const MAX_SIZE_PT = 72;
const DEFAULT_SIZE_PT = 18;
const BASE_REF_PT = 14; // 14pt == 1.0x base glyph scale
const STORAGE_KEY = 'tsaheylu_journal_entries';

const el = {
  tabs: document.querySelectorAll('.tab-btn'),
  panels: {
    studio: document.getElementById('tab-studio'),
    decoder: document.getElementById('tab-decoder'),
    reference: document.getElementById('tab-reference')
  },
  entryTitle: document.getElementById('entryTitle'),
  savedDropdown: document.getElementById('savedEntriesDropdown'),
  rawInput: document.getElementById('rawInput'),
  wordCount: document.getElementById('wordCount'),
  coordDisplay: document.getElementById('coordDisplay'),
  sizeInput: document.getElementById('sizeInput'),
  btnSizeDec: document.getElementById('btnSizeDec'),
  btnSizeInc: document.getElementById('btnSizeInc'),
  btnTrace: document.getElementById('btnTrace'),
  btnShareSignal: document.getElementById('btnShareSignal'),
  btnExportGif: document.getElementById('btnExportGif'),
  glyphInspector: document.getElementById('glyphInspector'),
  showGuidesToggle: document.getElementById('showGuidesToggle'),
  showLabelsToggle: document.getElementById('showLabelsToggle'),
  canvasBox: document.getElementById('canvasBox'),
  canvas: document.getElementById('cipherCanvas'),
  decodeInput: document.getElementById('decodeInput'),
  decodeOutput: document.getElementById('decodeOutput'),
  refModeSelect: document.getElementById('refModeSelect'),
  refReadout: document.getElementById('refReadout'),
  refGridSvg: document.getElementById('refGridSvg'),
  importJsonInput: document.getElementById('importJsonInput'),
  btnRestoreJson: document.getElementById('btnRestoreJson'),
  toast: document.getElementById('toast')
};

const ctx = el.canvas.getContext('2d');
let toastTimer = null;
let lastLayout = null;
let hoveredIndex = -1;
let traceRafId = null;
let isTracing = false;

function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2200);
}

// -----------------------------------------------------------------------------
// 2. TOKEN PARSER & COORDINATE OUTPUT
// -----------------------------------------------------------------------------
function parseTokens(rawText) {
  const rawParts = rawText
    .toLowerCase()
    .split(/[\s—–/\\-]+/)
    .filter(Boolean);

  const tokens = [];
  for (const part of rawParts) {
    const word = part.replace(/[^a-z0-9]/g, '');
    if (!word) continue;

    const isNumeric = /^\d+$/.test(word);
    const sequence = [];
    for (const ch of word) {
      if (combinedGrid[ch] !== undefined) {
        sequence.push({ char: ch, vec: combinedGrid[ch] });
      }
    }
    if (sequence.length > 0) {
      tokens.push({ word, isNumeric, sequence });
    }
  }
  return tokens;
}

function encodeTextToCoordinates(rawText) {
  return rawText.replace(/[a-zA-Z0-9]+/g, word => {
    let out = '';
    for (const ch of word.toLowerCase()) {
      const vec = combinedGrid[ch];
      if (vec !== undefined) {
        out += `(${vec[0]},${vec[1]})`;
      }
    }
    return out || word;
  });
}

function renderCoordinates(tokens, rawText) {
  if (tokens.length === 0) {
    el.coordDisplay.textContent = '// No content typed yet.';
    return;
  }

  el.coordDisplay.textContent = encodeTextToCoordinates(rawText);
}

// -----------------------------------------------------------------------------
// 3. CANVAS RENDERER
// -----------------------------------------------------------------------------
function getCurrentSizePt() {
  const raw = parseInt(el.sizeInput.value, 10);
  if (Number.isNaN(raw)) return DEFAULT_SIZE_PT;
  return Math.min(MAX_SIZE_PT, Math.max(MIN_SIZE_PT, raw));
}

function setSizePt(nextVal) {
  const clamped = Math.min(MAX_SIZE_PT, Math.max(MIN_SIZE_PT, Math.round(nextVal)));
  el.sizeInput.value = String(clamped);
  el.btnSizeDec.disabled = clamped <= MIN_SIZE_PT;
  el.btnSizeInc.disabled = clamped >= MAX_SIZE_PT;
  stopTrace(false);
  drawCipher();
}

function getLayoutMetrics(tokens) {
  const sizePt = getCurrentSizePt();
  const scale = sizePt / BASE_REF_PT;
  const gridStep = BASE_GRID_STEP * scale;
  const baseWordBoxW = BASE_WORD_BOX_W * scale;
  const showLabels = el.showLabelsToggle.checked;
  const labelFontSize = Math.max(10, Math.min(13, Math.round(sizePt * 0.65)));
  const labelBandH = showLabels ? labelFontSize + 10 : 0;
  const glyphBoxH = BASE_ROW_BOX_H * scale;
  const rowBoxH = glyphBoxH + labelBandH;
  const wordGap = Math.max(6, Math.round(6 * Math.min(scale, 1.5)));

  const boxRect = el.canvasBox.getBoundingClientRect();
  const availableWidth = Math.max(boxRect.width - 32, 260);
  const padX = Math.max(20, Math.round(20 * Math.min(scale, 1.5)));
  const padY = Math.max(18, Math.round(18 * Math.min(scale, 1.5)));
  const innerMaxW = Math.max(availableWidth - padX * 2, baseWordBoxW);

  // Measure the widest label so all columns align vertically without overlap
  ctx.font = `${labelFontSize}px monospace`;
  const maxLabelW = showLabels
    ? tokens.reduce((max, tok) => Math.max(max, Math.ceil(ctx.measureText(tok.word).width) + 12), 0)
    : 0;
  const colW = Math.min(innerMaxW, Math.max(baseWordBoxW, maxLabelW));

  const cols = Math.max(1, Math.floor((innerMaxW + wordGap) / (colW + wordGap)));
  const actualCols = Math.min(Math.max(tokens.length, 1), cols);
  const totalRows = Math.ceil(Math.max(tokens.length, 1) / cols);

  const gridUsedW = actualCols * colW + (actualCols - 1) * wordGap;
  const cssWidth = Math.min(availableWidth, Math.max(gridUsedW + padX * 2, Math.min(availableWidth, 280)));
  const cssHeight = totalRows * rowBoxH + padY * 2;
  const gridOffsetX = (cssWidth - gridUsedW) / 2;

  const placements = tokens.map((tok, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cellX = gridOffsetX + col * (colW + wordGap);
    const cellY = padY + row * rowBoxH;
    const cx = cellX + colW / 2;
    const cy = cellY + glyphBoxH / 2;
    const labelY = cellY + glyphBoxH + labelFontSize + 2;
    return { tok, cx, cy, labelY, cellX, cellY, cellW: colW, cellH: rowBoxH };
  });

  return {
    sizePt,
    scale,
    gridStep,
    labelFontSize,
    padX,
    padY,
    cssWidth,
    cssHeight,
    showLabels,
    placements
  };
}

function getThemeColors() {
  const cs = getComputedStyle(document.documentElement);
  return {
    cCanvasBg: cs.getPropertyValue('--canvas-bg').trim() || '#0a0c0f',
    cScript: cs.getPropertyValue('--ink-script').trim() || '#38bdf8',
    cLabel: cs.getPropertyValue('--text-secondary').trim() || '#a1a9b8',
    cMuted: cs.getPropertyValue('--text-muted').trim() || '#70798a',
    cTip: cs.getPropertyValue('--text').trim() || '#e8ecf2',
    cGuide: cs.getPropertyValue('--guide-dot').trim() || 'rgba(232,236,242,0.18)'
  };
}

function renderCipherToContext(targetCtx, tokens, m, options = {}) {
  const {
    showGuides = false,
    traceProgress = null,
    activeHoverIndex = -1,
    activeIsTracing = false,
    fillBg = false,
    colors = getThemeColors()
  } = options;

  const { cCanvasBg, cScript, cLabel, cMuted, cTip, cGuide } = colors;

  if (fillBg) {
    targetCtx.fillStyle = cCanvasBg;
    targetCtx.fillRect(0, 0, m.cssWidth, m.cssHeight);
  } else {
    targetCtx.clearRect(0, 0, m.cssWidth, m.cssHeight);
  }

  if (tokens.length === 0) {
    targetCtx.fillStyle = cMuted;
    targetCtx.font = '13px sans-serif';
    targetCtx.textAlign = 'center';
    targetCtx.fillText('Type text above to draw Tsaheylu script', m.cssWidth / 2, m.cssHeight / 2);
    return;
  }

  m.placements.forEach(({ tok, cx: curX, cy: curY, labelY, cellX, cellY, cellW, cellH }, idx) => {
    const isHovered = idx === activeHoverIndex && !activeIsTracing;
    const progress = Array.isArray(traceProgress) ? traceProgress[idx] : null;

    if (isHovered) {
      drawRoundedCellHighlight(targetCtx, cellX, cellY, cellW, cellH, 6);
      targetCtx.fillStyle = 'rgba(56, 189, 248, 0.05)';
      targetCtx.fill();
      targetCtx.strokeStyle = 'rgba(124, 203, 244, 0.35)';
      targetCtx.lineWidth = 1;
      targetCtx.stroke();
    }

    if (showGuides || isHovered) {
      drawMatrixGuides(targetCtx, curX, curY, m.gridStep, cGuide);
    }

    if (progress === null || progress > 0) {
      // Center anchor dot
      targetCtx.beginPath();
      targetCtx.arc(curX, curY, Math.max(1.8, 2.1 * Math.min(m.scale, 2)), 0, Math.PI * 2);
      if (tok.isNumeric) {
        targetCtx.fillStyle = cCanvasBg;
        targetCtx.fill();
        targetCtx.strokeStyle = cScript;
        targetCtx.lineWidth = Math.max(1.1, 1.3 * Math.min(m.scale, 1.8));
        targetCtx.stroke();
      } else {
        targetCtx.fillStyle = cScript;
        targetCtx.fill();
      }

      // Glyph path (linear)
      if (tok.sequence.length > 0) {
        const strokeW = Math.max(1.15, 1.35 * Math.min(m.scale, 1.8)) + (isHovered ? 0.4 : 0);
        const loopR = Math.max(2.1, 2.6 * Math.min(m.scale, 1.8));
        targetCtx.strokeStyle = cScript;
        targetCtx.lineWidth = strokeW;
        targetCtx.lineCap = 'round';
        targetCtx.lineJoin = 'miter';

        let prevChar = '';
        let prevX = curX;
        let prevY = curY;
        let tip = null;

        targetCtx.beginPath();
        targetCtx.moveTo(curX, curY);

        for (let i = 0; i < tok.sequence.length; i++) {
          if (progress !== null && i >= progress) break;

          const { char, vec } = tok.sequence[i];
          const targetX = curX + vec[0] * m.gridStep;
          const targetY = curY + vec[1] * m.gridStep;
          const segFrac = progress === null ? 1 : Math.min(1, progress - i);

          if (char === prevChar) {
            targetCtx.stroke();
            targetCtx.beginPath();
            targetCtx.arc(targetX, targetY, loopR, 0, Math.PI * 2 * segFrac);
            targetCtx.stroke();
            targetCtx.beginPath();
            targetCtx.moveTo(targetX, targetY);
            if (segFrac < 1) {
              const angle = Math.PI * 2 * segFrac;
              tip = {
                x: targetX + Math.cos(angle) * loopR,
                y: targetY + Math.sin(angle) * loopR
              };
            }
          } else {
            const px = prevX + (targetX - prevX) * segFrac;
            const py = prevY + (targetY - prevY) * segFrac;
            targetCtx.lineTo(px, py);
            if (segFrac < 1) {
              tip = { x: px, y: py };
            }
          }

          prevX = targetX;
          prevY = targetY;
          prevChar = char;
        }
        targetCtx.stroke();

        if (tip) {
          targetCtx.beginPath();
          targetCtx.arc(tip.x, tip.y, Math.max(1.8, 2.2 * Math.min(m.scale, 1.6)), 0, Math.PI * 2);
          targetCtx.fillStyle = cTip;
          targetCtx.fill();
        }
      }
    }

    if (m.showLabels) {
      targetCtx.fillStyle = cLabel;
      targetCtx.font = `${m.labelFontSize}px monospace`;
      targetCtx.textAlign = 'center';
      targetCtx.fillText(tok.word, curX, labelY);
    }
  });
}

function drawRoundedCellHighlight(targetCtx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  targetCtx.beginPath();
  targetCtx.moveTo(x + radius, y);
  targetCtx.lineTo(x + w - radius, y);
  targetCtx.arcTo(x + w, y, x + w, y + radius, radius);
  targetCtx.lineTo(x + w, y + h - radius);
  targetCtx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  targetCtx.lineTo(x + radius, y + h);
  targetCtx.arcTo(x, y + h, x, y + h - radius, radius);
  targetCtx.lineTo(x, y + radius);
  targetCtx.arcTo(x, y, x + radius, y, radius);
  targetCtx.closePath();
}

function drawCipher(traceProgress = null) {
  const tokens = parseTokens(el.rawInput.value);
  const showGuides = el.showGuidesToggle.checked;
  const m = getLayoutMetrics(tokens);
  lastLayout = m;

  if (hoveredIndex >= m.placements.length) {
    hoveredIndex = -1;
  }

  const dpr = window.devicePixelRatio || 1;
  el.canvas.width = Math.floor(m.cssWidth * dpr);
  el.canvas.height = Math.floor(m.cssHeight * dpr);
  el.canvas.style.width = `${m.cssWidth}px`;
  el.canvas.style.height = `${m.cssHeight}px`;

  ctx.resetTransform();
  ctx.scale(dpr, dpr);

  renderCipherToContext(ctx, tokens, m, {
    showGuides,
    traceProgress,
    activeHoverIndex: hoveredIndex,
    activeIsTracing: isTracing,
    fillBg: false
  });
}

function updateGlyphInspector() {
  if (hoveredIndex < 0 || !lastLayout || !lastLayout.placements[hoveredIndex]) {
    el.glyphInspector.textContent = 'Hover a glyph to inspect its (x, y) vector path';
    return;
  }

  const { tok } = lastLayout.placements[hoveredIndex];
  el.glyphInspector.textContent = '';

  const wordSpan = document.createElement('span');
  wordSpan.className = 'inspector-word';
  wordSpan.textContent = tok.word;
  el.glyphInspector.appendChild(wordSpan);

  if (tok.isNumeric) {
    const tagSpan = document.createElement('span');
    tagSpan.className = 'inspector-tag';
    tagSpan.textContent = '[num]';
    el.glyphInspector.appendChild(tagSpan);
  }

  const pathSpan = document.createElement('span');
  pathSpan.className = 'inspector-path';
  let prevChar = '';
  const steps = ['(0,0)'];
  for (const { char, vec } of tok.sequence) {
    const coord = `(${vec[0]},${vec[1]})`;
    steps.push(char === prevChar ? `${coord}↺` : coord);
    prevChar = char;
  }
  pathSpan.textContent = steps.join(' → ');
  el.glyphInspector.appendChild(pathSpan);
}

function stopTrace(redraw = true) {
  if (traceRafId !== null) {
    cancelAnimationFrame(traceRafId);
    traceRafId = null;
  }
  isTracing = false;
  if (el.btnTrace) {
    el.btnTrace.setAttribute('aria-pressed', 'false');
  }
  if (redraw) {
    drawCipher();
  }
}

function buildTraceTimeline(tokens) {
  const segDur = 0.36;
  const wordGap = 0.28;
  const schedules = [];
  let cursor = 0;

  for (let i = 0; i < tokens.length; i++) {
    const duration = Math.max(0.45, tokens[i].sequence.length * segDur);
    schedules.push({ start: cursor, duration });
    cursor += duration + (i < tokens.length - 1 ? wordGap : 0);
  }

  const rawTotal = Math.max(0.6, cursor);
  const maxTotal = 12;
  const totalSec = rawTotal > maxTotal ? maxTotal : rawTotal;
  const timeScale = rawTotal / totalSec;

  return { schedules, totalSec, timeScale };
}

function getTraceProgressAt(timeline, tokens, elapsedSec) {
  const scaled = elapsedSec * timeline.timeScale;
  return tokens.map((tok, idx) => {
    const { start, duration } = timeline.schedules[idx];
    const localT = scaled - start;
    if (localT <= 0) return 0;
    const frac = Math.min(1, localT / duration);
    return Math.max(0.01, frac * tok.sequence.length);
  });
}

function startTrace() {
  if (isTracing) {
    stopTrace(true);
    return;
  }

  const tokens = parseTokens(el.rawInput.value);
  if (tokens.length === 0) {
    showToast('Type some text first to trace');
    return;
  }

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    drawCipher();
    showToast('Reduced motion enabled — showing complete script');
    return;
  }

  isTracing = true;
  el.btnTrace.setAttribute('aria-pressed', 'true');

  const timeline = buildTraceTimeline(tokens);
  const startTime = performance.now();

  const step = now => {
    if (!isTracing) return;
    const elapsedSec = (now - startTime) / 1000;
    const progress = getTraceProgressAt(timeline, tokens, elapsedSec);

    drawCipher(progress);

    if (elapsedSec < timeline.totalSec) {
      traceRafId = requestAnimationFrame(step);
    } else {
      stopTrace(true);
    }
  };

  traceRafId = requestAnimationFrame(step);
}

function isValidGridPoint(gx, gy) {
  if (Math.abs(gx) <= 2 && Math.abs(gy) <= 2) return true;
  if (gy === -3 || gy === 3) return Math.abs(gx) <= 2;
  if (gx === -3 || gx === 3) return gy === 0;
  return false;
}

function drawMatrixGuides(targetCtx, cx, cy, gridStep, cGuide) {
  const guideColor = cGuide || getThemeColors().cGuide;
  targetCtx.fillStyle = guideColor;
  for (let gx = -3; gx <= 3; gx++) {
    for (let gy = -3; gy <= 3; gy++) {
      if (!isValidGridPoint(gx, gy)) continue;
      targetCtx.beginPath();
      targetCtx.arc(cx + gx * gridStep, cy + gy * gridStep, 0.9, 0, Math.PI * 2);
      targetCtx.fill();
    }
  }
}

// -----------------------------------------------------------------------------
// 4. EXPORTS (PNG & SVG)
// -----------------------------------------------------------------------------
function getSafeFileTitle() {
  const raw = el.entryTitle.value.trim() || 'tsaheylu_cipher';
  return raw.replace(/[<>:"/\\|?*\x00-\x1f]+/g, '').replace(/[. ]+$/, '').trim() || 'tsaheylu_cipher';
}

function exportCanvasImage() {
  const cs = getComputedStyle(document.documentElement);
  const cCanvasBg = cs.getPropertyValue('--canvas-bg').trim() || '#0a0c0f';
  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = el.canvas.width;
  exportCanvas.height = el.canvas.height;
  const expCtx = exportCanvas.getContext('2d');

  expCtx.fillStyle = cCanvasBg;
  expCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
  expCtx.drawImage(el.canvas, 0, 0);

  const link = document.createElement('a');
  link.download = `${getSafeFileTitle()}.png`;
  link.href = exportCanvas.toDataURL('image/png');
  link.click();
  showToast(`Exported ${getSafeFileTitle()}.png`);
}

function exportSvgImage() {
  const tokens = parseTokens(el.rawInput.value);
  const showGuides = el.showGuidesToggle.checked;
  const m = getLayoutMetrics(tokens);
  const cs = getComputedStyle(document.documentElement);
  const cCanvasBg = cs.getPropertyValue('--canvas-bg').trim() || '#0a0c0f';
  const cScript = cs.getPropertyValue('--ink-script').trim() || '#38bdf8';
  const cLabel = cs.getPropertyValue('--text-secondary').trim() || '#a1a9b8';
  const cGuide = cs.getPropertyValue('--guide-dot').trim() || 'rgba(232,236,242,0.18)';

  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${m.cssWidth}" height="${m.cssHeight}" viewBox="0 0 ${m.cssWidth} ${m.cssHeight}">`,
    `<rect width="100%" height="100%" fill="${cCanvasBg}"/>`
  ];

  m.placements.forEach(({ tok, cx: curX, cy: curY, labelY }) => {
    if (showGuides) {
      for (let gx = -3; gx <= 3; gx++) {
        for (let gy = -3; gy <= 3; gy++) {
          if (!isValidGridPoint(gx, gy)) continue;
          parts.push(`<circle cx="${(curX + gx * m.gridStep).toFixed(2)}" cy="${(curY + gy * m.gridStep).toFixed(2)}" r="0.9" fill="${cGuide}"/>`);
        }
      }
    }

    const anchorR = Math.max(1.8, 2.1 * Math.min(m.scale, 2)).toFixed(2);
    const strokeW = Math.max(1.15, 1.35 * Math.min(m.scale, 1.8)).toFixed(2);
    if (tok.isNumeric) {
      parts.push(`<circle cx="${curX.toFixed(2)}" cy="${curY.toFixed(2)}" r="${anchorR}" fill="${cCanvasBg}" stroke="${cScript}" stroke-width="${Math.max(1.1, 1.3 * Math.min(m.scale, 1.8)).toFixed(2)}"/>`);
    } else {
      parts.push(`<circle cx="${curX.toFixed(2)}" cy="${curY.toFixed(2)}" r="${anchorR}" fill="${cScript}"/>`);
    }

    if (tok.sequence.length > 0) {
      let d = `M ${curX.toFixed(2)} ${curY.toFixed(2)}`;
      let prevChar = '';
      const loops = [];

      tok.sequence.forEach(({ char, vec }) => {
        const targetX = curX + vec[0] * m.gridStep;
        const targetY = curY + vec[1] * m.gridStep;

        if (char === prevChar) {
          loops.push(`<circle cx="${targetX.toFixed(2)}" cy="${targetY.toFixed(2)}" r="${Math.max(2.1, 2.6 * Math.min(m.scale, 1.8)).toFixed(2)}" fill="none" stroke="${cScript}" stroke-width="${strokeW}"/>`);
        } else {
          d += ` L ${targetX.toFixed(2)} ${targetY.toFixed(2)}`;
        }

        prevChar = char;
      });

      parts.push(`<path d="${d}" fill="none" stroke="${cScript}" stroke-width="${strokeW}" stroke-linecap="round" stroke-linejoin="miter"/>`);
      parts.push(...loops);
    }

    if (m.showLabels) {
      const safeWord = tok.word.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      parts.push(`<text x="${curX.toFixed(2)}" y="${labelY.toFixed(2)}" text-anchor="middle" fill="${cLabel}" font-size="${m.labelFontSize}" font-family="monospace">${safeWord}</text>`);
    }
  });

  parts.push('</svg>');
  const blob = new Blob([parts.join('\n')], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = `${getSafeFileTitle()}.svg`;
  link.href = url;
  link.click();
  URL.revokeObjectURL(url);
  showToast(`Exported ${getSafeFileTitle()}.svg`);
}

// -----------------------------------------------------------------------------
// 4B. PURE-JS GIF89A TRACE EXPORTER
// -----------------------------------------------------------------------------
function parseHexRgb(hex, fallback) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return fallback;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function buildThemeGifPalette(colors) {
  const bg = parseHexRgb(colors.cCanvasBg, [10, 12, 15]);
  const script = parseHexRgb(colors.cScript, [56, 189, 248]);
  const label = parseHexRgb(colors.cLabel, [161, 169, 184]);
  const tip = parseHexRgb(colors.cTip, [232, 236, 242]);
  const guide = [52, 56, 63];

  const palette = new Uint8Array(128 * 3);
  let offset = 0;

  const pushRamp = (a, b, steps) => {
    for (let i = 0; i < steps; i++) {
      const t = steps === 1 ? 0 : i / (steps - 1);
      palette[offset++] = Math.round(a[0] + (b[0] - a[0]) * t);
      palette[offset++] = Math.round(a[1] + (b[1] - a[1]) * t);
      palette[offset++] = Math.round(a[2] + (b[2] - a[2]) * t);
    }
  };

  pushRamp(bg, script, 40);
  pushRamp(bg, label, 24);
  pushRamp(bg, tip, 24);
  pushRamp(script, tip, 24);
  pushRamp(bg, guide, 16);

  // 5-5-5 RGB lookup table -> nearest palette index
  const lut = new Uint8Array(32768);
  for (let r5 = 0; r5 < 32; r5++) {
    const r = (r5 << 3) | (r5 >> 2);
    for (let g5 = 0; g5 < 32; g5++) {
      const g = (g5 << 3) | (g5 >> 2);
      for (let b5 = 0; b5 < 32; b5++) {
        const b = (b5 << 3) | (b5 >> 2);
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let p = 0; p < 128; p++) {
          const dr = r - palette[p * 3];
          const dg = g - palette[p * 3 + 1];
          const db = b - palette[p * 3 + 2];
          const dist = dr * dr + dg * dg + db * db;
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = p;
          }
        }
        lut[(r5 << 10) | (g5 << 5) | b5] = bestIdx;
      }
    }
  }

  return { palette, lut };
}

function quantizeImageData(rgba, width, height, lut) {
  const len = width * height;
  const indices = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    const p = i * 4;
    const key = ((rgba[p] >> 3) << 10) | ((rgba[p + 1] >> 3) << 5) | (rgba[p + 2] >> 3);
    indices[i] = lut[key];
  }
  return indices;
}

function encodeGifLzw(indices, minCodeSize = 7) {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  const HT_SIZE = 8192;
  const HT_MASK = HT_SIZE - 1;
  const htKeys = new Int32Array(HT_SIZE);
  const htVals = new Int16Array(HT_SIZE);

  const out = [];
  let bitBuf = 0;
  let bitCount = 0;
  let subBlock = [];

  const flushSubBlock = () => {
    if (subBlock.length === 0) return;
    out.push(subBlock.length);
    for (let i = 0; i < subBlock.length; i++) out.push(subBlock[i]);
    subBlock = [];
  };

  const pushByte = b => {
    subBlock.push(b);
    if (subBlock.length === 255) flushSubBlock();
  };

  const emit = (code, bits) => {
    bitBuf |= code << bitCount;
    bitCount += bits;
    while (bitCount >= 8) {
      pushByte(bitBuf & 0xff);
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  htKeys.fill(-1);
  let nextCode = eoiCode + 1;
  let codeSize = minCodeSize + 1;
  let maxCode = 1 << codeSize;

  emit(clearCode, codeSize);
  let prefix = indices[0];

  for (let i = 1; i < indices.length; i++) {
    const sym = indices[i];
    const key = (prefix << 8) | sym;
    let slot = ((prefix << 5) ^ sym) & HT_MASK;
    while (htKeys[slot] !== -1 && htKeys[slot] !== key) {
      slot = (slot + 1) & HT_MASK;
    }

    if (htKeys[slot] === key) {
      prefix = htVals[slot];
    } else {
      emit(prefix, codeSize);
      if (nextCode < 4096) {
        htKeys[slot] = key;
        htVals[slot] = nextCode++;
        if (nextCode > maxCode && codeSize < 12) {
          codeSize++;
          maxCode <<= 1;
        }
      } else {
        emit(clearCode, codeSize);
        htKeys.fill(-1);
        nextCode = eoiCode + 1;
        codeSize = minCodeSize + 1;
        maxCode = 1 << codeSize;
      }
      prefix = sym;
    }
  }

  emit(prefix, codeSize);
  emit(eoiCode, codeSize);
  if (bitCount > 0) {
    pushByte(bitBuf & 0xff);
  }
  flushSubBlock();
  out.push(0x00);
  return out;
}

function encodeGifFrames(width, height, frames, palette) {
  const bytes = [];
  const pushStr = s => {
    for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i));
  };
  const pushU16 = v => {
    bytes.push(v & 0xff, (v >> 8) & 0xff);
  };

  // GIF89a Header + Logical Screen Descriptor (128-color GCT -> 0xF6)
  pushStr('GIF89a');
  pushU16(width);
  pushU16(height);
  bytes.push(0xf6, 0x00, 0x00);

  for (let i = 0; i < palette.length; i++) {
    bytes.push(palette[i]);
  }

  // NETSCAPE2.0 infinite loop extension
  bytes.push(0x21, 0xff, 0x0b);
  pushStr('NETSCAPE2.0');
  bytes.push(0x03, 0x01, 0x00, 0x00, 0x00);

  for (const frame of frames) {
    // Graphic Control Extension
    bytes.push(0x21, 0xf9, 0x04, 0x00);
    pushU16(frame.delayCs);
    bytes.push(0x00, 0x00);

    // Image Descriptor
    bytes.push(0x2c);
    pushU16(0);
    pushU16(0);
    pushU16(width);
    pushU16(height);
    bytes.push(0x00);

    // Image Data (LZW min code size = 7)
    bytes.push(7);
    const lzw = encodeGifLzw(frame.indices, 7);
    for (let i = 0; i < lzw.length; i++) {
      bytes.push(lzw[i]);
    }
  }

  bytes.push(0x3b);
  return new Uint8Array(bytes);
}

function exportTraceGif() {
  const tokens = parseTokens(el.rawInput.value);
  if (tokens.length === 0) {
    showToast('Type some text first to export a GIF');
    return;
  }

  const btn = el.btnExportGif;
  btn.disabled = true;
  btn.textContent = 'GIF…';

  setTimeout(() => {
    try {
      const showGuides = el.showGuidesToggle.checked;
      const m = getLayoutMetrics(tokens);
      const colors = getThemeColors();
      const { palette, lut } = buildThemeGifPalette(colors);

      const gifScale = Math.min(2, Math.max(1, Math.floor(800 / Math.max(m.cssWidth, 1))));
      const width = Math.max(1, Math.round(m.cssWidth * gifScale));
      const height = Math.max(1, Math.round(m.cssHeight * gifScale));

      const offCanvas = document.createElement('canvas');
      offCanvas.width = width;
      offCanvas.height = height;
      const offCtx = offCanvas.getContext('2d', { willReadFrequently: true });
      offCtx.setTransform(gifScale, 0, 0, gifScale, 0, 0);

      const timeline = buildTraceTimeline(tokens);
      const targetFps = timeline.totalSec > 8 ? 14 : 20;
      const delayCs = Math.round(100 / targetFps);
      const stepCount = Math.min(180, Math.max(10, Math.round(timeline.totalSec * targetFps)));

      const captureFrame = (traceProgress, frameDelayCs) => {
        renderCipherToContext(offCtx, tokens, m, {
          showGuides,
          traceProgress,
          activeHoverIndex: -1,
          activeIsTracing: true,
          fillBg: true,
          colors
        });
        const imgData = offCtx.getImageData(0, 0, width, height);
        return {
          indices: quantizeImageData(imgData.data, width, height, lut),
          delayCs: frameDelayCs
        };
      };

      const frames = [];
      // Brief opening frame before strokes begin
      frames.push(captureFrame(tokens.map(() => 0), 20));

      for (let f = 1; f <= stepCount; f++) {
        const t = (f / stepCount) * timeline.totalSec;
        const progress = getTraceProgressAt(timeline, tokens, t);
        frames.push(captureFrame(progress, delayCs));
      }

      // Final completed hold frame without tracer dot
      frames.push(captureFrame(null, 110));

      const gifBytes = encodeGifFrames(width, height, frames, palette);
      const blob = new Blob([gifBytes], { type: 'image/gif' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = `${getSafeFileTitle()}_trace.gif`;
      link.href = url;
      link.click();
      URL.revokeObjectURL(url);
      showToast(`Exported ${getSafeFileTitle()}_trace.gif`);
    } catch {
      showToast('Could not export trace GIF');
    } finally {
      btn.disabled = false;
      btn.textContent = 'GIF';
    }
  }, 20);
}

// -----------------------------------------------------------------------------
// 5. COORDINATE DECODER
// -----------------------------------------------------------------------------
function autoResizeTextarea(textarea) {
  if (!textarea) return;
  textarea.style.height = 'auto';
  textarea.style.height = `${Math.max(96, textarea.scrollHeight)}px`;
}

function decodeCoordinates() {
  autoResizeTextarea(el.decodeInput);
  const raw = el.decodeInput.value;
  if (!raw.trim()) {
    el.decodeOutput.textContent = 'Paste coordinates above to translate them back into text.';
    return;
  }

  const isCompactOrStructured = /\)\(/.test(raw) || /[^\d\s(),;→↺+-]/.test(raw);

  if (isCompactOrStructured) {
    let foundAny = false;
    const decoded = raw.replace(/(?:\(\s*-?\d+\s*,\s*-?\d+\s*\)↺?)+/g, run => {
      const matches = [...run.matchAll(/\(\s*(-?\d+)\s*,\s*(-?\d+)\s*\)/g)];
      if (matches.length === 0) return run;
      foundAny = true;
      return matches
        .filter(m => !(Number(m[1]) === 0 && Number(m[2]) === 0))
        .map(m => reverseCombined[`${Number(m[1])},${Number(m[2])}`] ?? '?')
        .join('');
    });

    el.decodeOutput.textContent = foundAny ? decoded : 'No valid (x,y) coordinates found.';
    return;
  }

  const wordGroups = raw.trim().split(/(?:\r?\n|\s*;\s*|,(?![^(]*\)))+/);

  const decodedWords = wordGroups.map(group => {
    const matches = [...group.matchAll(/\(\s*(-?\d+)\s*,\s*(-?\d+)\s*\)/g)];
    if (matches.length === 0) return '';
    return matches
      .filter(m => !(Number(m[1]) === 0 && Number(m[2]) === 0))
      .map(m => reverseCombined[`${Number(m[1])},${Number(m[2])}`] ?? '?')
      .join('');
  }).filter(Boolean);

  el.decodeOutput.textContent = decodedWords.length > 0
    ? decodedWords.join(' ')
    : 'No valid (x,y) coordinates found.';
}

// -----------------------------------------------------------------------------
// 6. INTERACTIVE REFERENCE GRID MAP
// -----------------------------------------------------------------------------
function createSvgEl(tag, attrs = {}) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, v);
  }
  return node;
}

function renderReferenceGrid() {
  const svg = el.refGridSvg;
  svg.innerHTML = '';

  const mode = el.refModeSelect.value;
  const map = mode === 'numbers' ? numberGrid : mode === 'letters' ? tsaheyluGrid : combinedGrid;
  const rev = mode === 'numbers' ? reverseNumbers : mode === 'letters' ? reverseLetters : reverseCombined;

  const CX = 240;
  const CY = 188;
  const STEP_X = 62;
  const STEP_Y = 47;

  // Read theme tokens for SVG / canvas consistency
  const cs = getComputedStyle(document.documentElement);
  const cGridLine = cs.getPropertyValue('--grid-line').trim() || 'rgba(232,236,242,0.1)';
  const cTextMuted = cs.getPropertyValue('--text-muted').trim() || '#70798a';
  const cText = cs.getPropertyValue('--text').trim() || '#e8ecf2';
  const cSurface = cs.getPropertyValue('--surface').trim() || '#15181d';
  const cSunken = cs.getPropertyValue('--surface-sunken').trim() || '#0b0d10';
  const cScript = cs.getPropertyValue('--ink-script').trim() || '#38bdf8';
  const cDigit = cs.getPropertyValue('--ink-digit').trim() || '#f5b942';

  // Vertical grid lines (x: -2 to 2)
  for (let gx = -2; gx <= 2; gx++) {
    const x = CX + gx * STEP_X;
    svg.appendChild(createSvgEl('line', {
      x1: x, y1: CY - 3 * STEP_Y,
      x2: x, y2: CY + 3 * STEP_Y,
      stroke: cGridLine,
      'stroke-width': gx === 0 ? '1.4' : '1',
      'stroke-dasharray': gx === 0 ? 'none' : '3,3'
    }));
  }

  // Horizontal grid lines (y: -3 to 3; outer y = ±3 spans x: -2 to 2, y = 0 spans x: ±3)
  for (let gy = -3; gy <= 3; gy++) {
    const y = CY + gy * STEP_Y;
    const xSpan = gy === 0 ? 3 : 2;
    svg.appendChild(createSvgEl('line', {
      x1: CX - xSpan * STEP_X, y1: y,
      x2: CX + xSpan * STEP_X, y2: y,
      stroke: cGridLine,
      'stroke-width': gy === 0 ? '1.4' : '1',
      'stroke-dasharray': gy === 0 ? 'none' : '3,3'
    }));
  }

  // Axis labels
  for (let gx = -3; gx <= 3; gx++) {
    const lbl = createSvgEl('text', {
      x: CX + gx * STEP_X,
      y: 18,
      'text-anchor': 'middle',
      fill: cTextMuted,
      'font-size': '11',
      'font-family': 'var(--font-mono)'
    });
    lbl.textContent = `x:${gx}`;
    svg.appendChild(lbl);
  }

  for (let gy = -3; gy <= 3; gy++) {
    const lbl = createSvgEl('text', {
      x: 16,
      y: CY + gy * STEP_Y + 4,
      'text-anchor': 'middle',
      fill: cTextMuted,
      'font-size': '11',
      'font-family': 'var(--font-mono)'
    });
    lbl.textContent = `${gy}`;
    svg.appendChild(lbl);
  }

  // Origin dot
  svg.appendChild(createSvgEl('circle', {
    cx: CX, cy: CY,
    r: mode === 'numbers' ? '8' : '6.5',
    fill: mode === 'numbers' ? cSunken : cScript,
    stroke: cScript,
    'stroke-width': '1.8'
  }));
  const startLabel = createSvgEl('text', {
    x: CX, y: CY + 23,
    'text-anchor': 'middle',
    fill: cTextMuted,
    'font-size': '11',
    'font-family': 'var(--font-mono)'
  });
  startLabel.textContent = '(0, 0)';
  svg.appendChild(startLabel);

  // Character dots
  for (let gx = -3; gx <= 3; gx++) {
    for (let gy = -3; gy <= 3; gy++) {
      if (!isValidGridPoint(gx, gy)) continue;
      if (gx === 0 && gy === 0) continue;

      const x = CX + gx * STEP_X;
      const y = CY + gy * STEP_Y;
      const ch = rev[`${gx},${gy}`];

      if (!ch) {
        svg.appendChild(createSvgEl('circle', {
          cx: x, cy: y, r: 3.5,
          fill: cGridLine
        }));
        continue;
      }

      const isDigit = /^\d$/.test(ch);
      const strokeColor = isDigit ? cDigit : cScript;

      const g = createSvgEl('g', { style: 'cursor:pointer' });
      const circle = createSvgEl('circle', {
        cx: x, cy: y, r: 15,
        fill: cSurface,
        stroke: strokeColor,
        'stroke-width': '1.5'
      });
      const text = createSvgEl('text', {
        x, y: y + 4.5,
        'text-anchor': 'middle',
        fill: cText,
        'font-size': '13',
        'font-weight': '500',
        'font-family': 'var(--font-sans)'
      });
      text.textContent = ch.toUpperCase();

      g.appendChild(circle);
      g.appendChild(text);

      g.addEventListener('mouseenter', () => {
        circle.setAttribute('fill', strokeColor);
        text.setAttribute('fill', cSunken);
        el.refReadout.textContent = `${ch.toUpperCase()} (${map[ch][0]}, ${map[ch][1]})`;
      });
      g.addEventListener('mouseleave', () => {
        circle.setAttribute('fill', cSurface);
        text.setAttribute('fill', cText);
      });
      g.addEventListener('click', () => {
        el.rawInput.value += ch;
        handleUpdate();
        showToast(`Added "${ch.toUpperCase()}" to text`);
      });

      svg.appendChild(g);
    }
  }
}

// -----------------------------------------------------------------------------
// 7. JOURNAL STORAGE & COORDINATION
// -----------------------------------------------------------------------------
function handleUpdate() {
  stopTrace(false);
  autoResizeTextarea(el.rawInput);
  const tokens = parseTokens(el.rawInput.value);
  el.wordCount.textContent = `${tokens.length} word${tokens.length === 1 ? '' : 's'}`;
  renderCoordinates(tokens, el.rawInput.value);
  drawCipher();
  updateGlyphInspector();
}

function loadSignalFromHash() {
  const match = window.location.hash.match(/^#signal=(.+)$/);
  if (!match) return false;
  try {
    const decoded = decodeURIComponent(match[1]);
    if (!decoded.trim()) return false;
    el.rawInput.value = decoded;
    el.entryTitle.value = '';
    el.savedDropdown.value = '';
    return true;
  } catch {
    return false;
  }
}

async function shareSignalLink() {
  const raw = el.rawInput.value.trim();
  if (!raw || parseTokens(raw).length === 0) {
    showToast('Type some text first to share a link');
    return;
  }
  const hash = `#signal=${encodeURIComponent(raw)}`;
  const url = `${window.location.href.split('#')[0]}${hash}`;
  try {
    history.replaceState(null, '', hash);
  } catch {
    // Ignore history errors on restricted origins
  }
  try {
    await navigator.clipboard.writeText(url);
    showToast('Shareable signal link copied');
  } catch {
    showToast('Link updated in address bar — copy URL manually');
  }
}

function getEntries() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

function refreshEntriesDropdown(selectedKey = '') {
  const entries = getEntries();
  el.savedDropdown.innerHTML = '<option value="">Saved entries</option>';
  Object.keys(entries).sort().forEach(key => {
    const opt = document.createElement('option');
    opt.value = key;
    const dateStr = entries[key].updatedAt
      ? new Date(entries[key].updatedAt).toLocaleDateString()
      : '';
    opt.textContent = dateStr ? `${key} (${dateStr})` : key;
    el.savedDropdown.appendChild(opt);
  });
  if (selectedKey && entries[selectedKey]) {
    el.savedDropdown.value = selectedKey;
  }
}

function saveCurrentEntry() {
  const title = el.entryTitle.value.trim() || `Entry ${new Date().toISOString().slice(0, 10)}`;
  const entries = getEntries();
  entries[title] = {
    title,
    content: el.rawInput.value,
    updatedAt: new Date().toISOString()
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  el.entryTitle.value = title;
  refreshEntriesDropdown(title);
  showToast(`Saved "${title}"`);
}

function loadSelectedEntry() {
  const title = el.savedDropdown.value;
  if (!title) return;
  const entries = getEntries();
  if (entries[title]) {
    el.entryTitle.value = entries[title].title;
    el.rawInput.value = entries[title].content;
    handleUpdate();
    showToast(`Loaded "${title}"`);
  }
}

function newEntry() {
  el.entryTitle.value = '';
  el.rawInput.value = '';
  el.savedDropdown.value = '';
  handleUpdate();
  el.rawInput.focus();
}

function deleteCurrentEntry() {
  const title = el.savedDropdown.value || el.entryTitle.value.trim();
  if (!title) {
    showToast('Select or enter an entry title first');
    return;
  }
  const entries = getEntries();
  if (!entries[title]) {
    showToast('Entry not found');
    return;
  }
  delete entries[title];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  el.entryTitle.value = '';
  refreshEntriesDropdown();
  showToast(`Deleted "${title}"`);
}

const HANDLE_DB_NAME = 'tsaheylu_fs_handles';
const HANDLE_STORE_NAME = 'handles';
const BACKUP_DIR_KEY = 'backup_dir';

function openHandleDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(HANDLE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(HANDLE_STORE_NAME)) {
        req.result.createObjectStore(HANDLE_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getSavedBackupDir() {
  try {
    const db = await openHandleDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE_NAME, 'readonly');
      const req = tx.objectStore(HANDLE_STORE_NAME).get(BACKUP_DIR_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function saveBackupDir(handle) {
  try {
    const db = await openHandleDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE_NAME, 'readwrite');
      tx.objectStore(HANDLE_STORE_NAME).put(handle, BACKUP_DIR_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage failures silently
  }
}

function getBackupFileName() {
  const title = el.entryTitle.value.trim();
  if (title) {
    return `${getSafeFileTitle()}.json`;
  }
  return `tsaheylu_journal_backup_${new Date().toISOString().slice(0, 10)}.json`;
}

function mergeRestoredEntries(rawJson) {
  const parsed = JSON.parse(String(rawJson));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid format');
  }

  const existing = getEntries();
  const merged = { ...existing };
  const rawKeys = Object.keys(parsed);
  let validCount = 0;

  for (const key of rawKeys) {
    const item = parsed[key];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    if (typeof item.content !== 'string') continue;

    const title = typeof item.title === 'string' && item.title.trim() ? item.title.trim() : key;
    const incomingTime = typeof item.updatedAt === 'string' ? Date.parse(item.updatedAt) : NaN;
    const normalized = {
      title,
      content: item.content,
      updatedAt: Number.isNaN(incomingTime) ? '' : new Date(incomingTime).toISOString()
    };

    validCount++;
    const current = merged[key];
    if (!current) {
      merged[key] = normalized;
      continue;
    }

    const currentTime = typeof current.updatedAt === 'string' ? Date.parse(current.updatedAt) : NaN;
    if (!Number.isNaN(incomingTime) && (Number.isNaN(currentTime) || incomingTime >= currentTime)) {
      merged[key] = normalized;
    } else if (Number.isNaN(currentTime) && Number.isNaN(incomingTime)) {
      merged[key] = normalized;
    }
  }

  if (rawKeys.length > 0 && validCount === 0) {
    throw new Error('No valid entries found');
  }

  localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  refreshEntriesDropdown();
  showToast(`Restored ${validCount} entr${validCount === 1 ? 'y' : 'ies'}`);
}

function fallbackDownloadJson(data, filename) {
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = filename;
  link.href = url;
  link.click();
  URL.revokeObjectURL(url);
  showToast(`Backed up ${filename}`);
}

async function exportJSON() {
  const data = JSON.stringify(getEntries(), null, 2);
  const filename = getBackupFileName();

  if (typeof window.showDirectoryPicker !== 'function') {
    fallbackDownloadJson(data, filename);
    return;
  }

  let dirHandle;
  const savedDir = await getSavedBackupDir();

  try {
    dirHandle = await window.showDirectoryPicker({
      mode: 'readwrite',
      startIn: savedDir || 'documents'
    });
  } catch (err) {
    if (err?.name === 'AbortError') return;
    // Retry with documents if the remembered handle is no longer valid
    try {
      dirHandle = await window.showDirectoryPicker({
        mode: 'readwrite',
        startIn: 'documents'
      });
    } catch (retryErr) {
      if (retryErr?.name === 'AbortError') return;
      fallbackDownloadJson(data, filename);
      return;
    }
  }

  try {
    await saveBackupDir(dirHandle);
    const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(data);
    await writable.close();
    showToast(`Saved ${filename} to ${dirHandle.name}`);
  } catch {
    fallbackDownloadJson(data, filename);
  }
}

async function triggerRestoreJSON() {
  if (typeof window.showOpenFilePicker !== 'function') {
    el.importJsonInput.click();
    return;
  }

  const savedDir = await getSavedBackupDir();
  let fileHandle;

  try {
    [fileHandle] = await window.showOpenFilePicker({
      startIn: savedDir || 'documents',
      types: [
        {
          description: 'JSON Backup',
          accept: { 'application/json': ['.json'] }
        }
      ],
      multiple: false
    });
  } catch (err) {
    if (err?.name === 'AbortError') return;
    try {
      [fileHandle] = await window.showOpenFilePicker({
        startIn: 'documents',
        types: [
          {
            description: 'JSON Backup',
            accept: { 'application/json': ['.json'] }
          }
        ],
        multiple: false
      });
    } catch (retryErr) {
      if (retryErr?.name === 'AbortError') return;
      el.importJsonInput.click();
      return;
    }
  }

  try {
    const file = await fileHandle.getFile();
    const text = await file.text();
    mergeRestoredEntries(text);
  } catch {
    showToast('Could not read backup file');
  }
}

function importJSON(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      mergeRestoredEntries(reader.result);
    } catch {
      showToast('Could not read backup file');
    } finally {
      event.target.value = '';
    }
  };
  reader.readAsText(file);
}

// -----------------------------------------------------------------------------
// 8. EVENTS & STARTUP
// -----------------------------------------------------------------------------
el.tabs.forEach(btn => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.tab;
    el.tabs.forEach(b => {
      const active = b.dataset.tab === target;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    });
    Object.entries(el.panels).forEach(([name, panel]) => {
      const active = name === target;
      panel.hidden = !active;
      panel.classList.toggle('active', active);
    });
    if (target === 'studio') {
      stopTrace(false);
      autoResizeTextarea(el.rawInput);
      drawCipher();
    }
    if (target === 'decoder') {
      stopTrace(false);
      autoResizeTextarea(el.decodeInput);
    }
    if (target === 'reference') {
      stopTrace(false);
      renderReferenceGrid();
    }
  });
});

el.rawInput.addEventListener('input', handleUpdate);
el.btnSizeDec.addEventListener('click', () => setSizePt(getCurrentSizePt() - 1));
el.btnSizeInc.addEventListener('click', () => setSizePt(getCurrentSizePt() + 1));
el.sizeInput.addEventListener('input', () => {
  const val = parseInt(el.sizeInput.value, 10);
  if (!Number.isNaN(val) && val >= MIN_SIZE_PT && val <= MAX_SIZE_PT) {
    el.btnSizeDec.disabled = val <= MIN_SIZE_PT;
    el.btnSizeInc.disabled = val >= MAX_SIZE_PT;
    drawCipher();
  }
});
el.sizeInput.addEventListener('change', () => setSizePt(getCurrentSizePt()));
el.showGuidesToggle.addEventListener('change', () => {
  stopTrace(false);
  drawCipher();
});
el.showLabelsToggle.addEventListener('change', () => {
  stopTrace(false);
  drawCipher();
});
el.btnTrace.addEventListener('click', startTrace);
el.btnShareSignal.addEventListener('click', shareSignalLink);

el.canvas.addEventListener('pointermove', event => {
  if (!lastLayout || isTracing) return;
  const rect = el.canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const nextIndex = lastLayout.placements.findIndex(
    p => x >= p.cellX && x <= p.cellX + p.cellW && y >= p.cellY && y <= p.cellY + p.cellH
  );
  if (nextIndex !== hoveredIndex) {
    hoveredIndex = nextIndex;
    el.canvas.classList.toggle('is-inspecting', hoveredIndex >= 0);
    updateGlyphInspector();
    drawCipher();
  }
});

el.canvas.addEventListener('pointerleave', () => {
  if (hoveredIndex !== -1) {
    hoveredIndex = -1;
    el.canvas.classList.remove('is-inspecting');
    updateGlyphInspector();
    if (!isTracing) drawCipher();
  }
});
el.savedDropdown.addEventListener('change', loadSelectedEntry);

document.getElementById('btnNew').addEventListener('click', newEntry);
document.getElementById('btnSave').addEventListener('click', saveCurrentEntry);
document.getElementById('btnDelete').addEventListener('click', deleteCurrentEntry);
document.getElementById('btnExportJson').addEventListener('click', exportJSON);
el.btnRestoreJson.addEventListener('click', triggerRestoreJSON);
el.importJsonInput.addEventListener('change', importJSON);

document.getElementById('btnCopyCoords').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(el.coordDisplay.textContent);
    showToast('Coordinates copied');
  } catch {
    showToast('Copy failed — select and copy manually');
  }
});

document.getElementById('btnExportPng').addEventListener('click', exportCanvasImage);
document.getElementById('btnExportSvg').addEventListener('click', exportSvgImage);
el.btnExportGif.addEventListener('click', exportTraceGif);

el.decodeInput.addEventListener('input', decodeCoordinates);
document.getElementById('btnUseCurrentCoords').addEventListener('click', () => {
  const tokens = parseTokens(el.rawInput.value);
  if (tokens.length === 0) {
    showToast('No coordinates to load — type text in Studio first');
    return;
  }
  el.decodeInput.value = encodeTextToCoordinates(el.rawInput.value);
  decodeCoordinates();
});
document.getElementById('btnSendToStudio').addEventListener('click', () => {
  const decoded = el.decodeOutput.textContent.trim();
  if (!decoded || decoded.startsWith('Paste coordinates') || decoded.startsWith('No valid')) {
    return;
  }
  el.rawInput.value = decoded;
  handleUpdate();
  document.querySelector('[data-tab="studio"]').click();
});

el.refModeSelect.addEventListener('change', renderReferenceGrid);
window.addEventListener('resize', () => {
  stopTrace(false);
  autoResizeTextarea(el.rawInput);
  autoResizeTextarea(el.decodeInput);
  drawCipher();
});
window.addEventListener('hashchange', () => {
  if (loadSignalFromHash()) {
    handleUpdate();
  }
});

refreshEntriesDropdown();
loadSignalFromHash();
handleUpdate();
renderReferenceGrid();
