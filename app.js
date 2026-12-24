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

function renderCoordinates(tokens) {
  if (tokens.length === 0) {
    el.coordDisplay.textContent = '// No content typed yet.';
    return;
  }

  el.coordDisplay.textContent = tokens
    .map(t => (t.sequence.length === 0 ? '()' : t.sequence.map(i => `(${i.vec[0]},${i.vec[1]})`).join(' ')))
    .join(', ');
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
    const cx = gridOffsetX + col * (colW + wordGap) + colW / 2;
    const cy = padY + row * rowBoxH + glyphBoxH / 2;
    const labelY = padY + row * rowBoxH + glyphBoxH + labelFontSize + 2;
    return { tok, cx, cy, labelY, cellW: colW };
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

function drawCipher() {
  const tokens = parseTokens(el.rawInput.value);
  const showGuides = el.showGuidesToggle.checked;
  const m = getLayoutMetrics(tokens);

  const dpr = window.devicePixelRatio || 1;
  el.canvas.width = Math.floor(m.cssWidth * dpr);
  el.canvas.height = Math.floor(m.cssHeight * dpr);
  el.canvas.style.width = `${m.cssWidth}px`;
  el.canvas.style.height = `${m.cssHeight}px`;

  ctx.resetTransform();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, m.cssWidth, m.cssHeight);

  const cs = getComputedStyle(document.documentElement);
  const cCanvasBg = cs.getPropertyValue('--canvas-bg').trim() || '#0a0c0f';
  const cScript = cs.getPropertyValue('--ink-script').trim() || '#38bdf8';
  const cLabel = cs.getPropertyValue('--text-secondary').trim() || '#a1a9b8';
  const cMuted = cs.getPropertyValue('--text-muted').trim() || '#70798a';

  if (tokens.length === 0) {
    ctx.fillStyle = cMuted;
    ctx.font = '13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Type text above to draw Tsaheylu script', m.cssWidth / 2, m.cssHeight / 2);
    return;
  }

  m.placements.forEach(({ tok, cx: curX, cy: curY, labelY }) => {
    if (showGuides) {
      drawMatrixGuides(curX, curY, m.gridStep);
    }

    // Center anchor dot
    ctx.beginPath();
    ctx.arc(curX, curY, Math.max(1.8, 2.1 * Math.min(m.scale, 2)), 0, Math.PI * 2);
    if (tok.isNumeric) {
      ctx.fillStyle = cCanvasBg;
      ctx.fill();
      ctx.strokeStyle = cScript;
      ctx.lineWidth = Math.max(1.1, 1.3 * Math.min(m.scale, 1.8));
      ctx.stroke();
    } else {
      ctx.fillStyle = cScript;
      ctx.fill();
    }

    // Glyph path (linear)
    if (tok.sequence.length > 0) {
      ctx.strokeStyle = cScript;
      ctx.lineWidth = Math.max(1.15, 1.35 * Math.min(m.scale, 1.8));
      ctx.lineCap = 'round';
      ctx.lineJoin = 'miter';

      let prevChar = '';

      ctx.beginPath();
      ctx.moveTo(curX, curY);

      tok.sequence.forEach(({ char, vec }) => {
        const targetX = curX + vec[0] * m.gridStep;
        const targetY = curY + vec[1] * m.gridStep;

        if (char === prevChar) {
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(targetX, targetY, Math.max(2.1, 2.6 * Math.min(m.scale, 1.8)), 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(targetX, targetY);
        } else {
          ctx.lineTo(targetX, targetY);
        }

        prevChar = char;
      });
      ctx.stroke();
    }

    if (m.showLabels) {
      ctx.fillStyle = cLabel;
      ctx.font = `${m.labelFontSize}px monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(tok.word, curX, labelY);
    }
  });
}

function isValidGridPoint(gx, gy) {
  if (Math.abs(gx) <= 2 && Math.abs(gy) <= 2) return true;
  if (gy === -3 || gy === 3) return Math.abs(gx) <= 2;
  if (gx === -3 || gx === 3) return gy === 0;
  return false;
}

function drawMatrixGuides(cx, cy, gridStep) {
  const cGuide = getComputedStyle(document.documentElement).getPropertyValue('--guide-dot').trim() || 'rgba(232,236,242,0.18)';
  ctx.fillStyle = cGuide;
  for (let gx = -3; gx <= 3; gx++) {
    for (let gy = -3; gy <= 3; gy++) {
      if (!isValidGridPoint(gx, gy)) continue;
      ctx.beginPath();
      ctx.arc(cx + gx * gridStep, cy + gy * gridStep, 0.9, 0, Math.PI * 2);
      ctx.fill();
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
// 5. COORDINATE DECODER
// -----------------------------------------------------------------------------
function decodeCoordinates() {
  const raw = el.decodeInput.value.trim();
  if (!raw) {
    el.decodeOutput.textContent = 'Paste coordinates above to translate them back into text.';
    return;
  }

  const wordGroups = raw.split(',');

  const decodedWords = wordGroups.map(group => {
    const matches = [...group.matchAll(/\(\s*(-?\d+)\s*,\s*(-?\d+)\s*\)/g)];
    if (matches.length === 0) return '';
    return matches.map(m => reverseCombined[`${m[1]},${m[2]}`] ?? '?').join('');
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

  // Horizontal grid lines (y: -2 to 2, plus center extending out to x: ±3)
  for (let gy = -2; gy <= 2; gy++) {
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
  const tokens = parseTokens(el.rawInput.value);
  el.wordCount.textContent = `${tokens.length} word${tokens.length === 1 ? '' : 's'}`;
  renderCoordinates(tokens);
  drawCipher();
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
  const merged = { ...getEntries(), ...parsed };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  refreshEntriesDropdown();
  showToast('Backup restored');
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
    if (target === 'studio') drawCipher();
    if (target === 'reference') renderReferenceGrid();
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
el.showGuidesToggle.addEventListener('change', drawCipher);
el.showLabelsToggle.addEventListener('change', drawCipher);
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

el.decodeInput.addEventListener('input', decodeCoordinates);
document.getElementById('btnUseCurrentCoords').addEventListener('click', () => {
  el.decodeInput.value = el.coordDisplay.textContent;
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
window.addEventListener('resize', drawCipher);

refreshEntriesDropdown();
handleUpdate();
renderReferenceGrid();
