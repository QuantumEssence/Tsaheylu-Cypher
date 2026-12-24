# Tsaheylu Cipher & Journal

![Tsaheylu Cipher — Hello Universe](preview.svg)

A zero-dependency, standalone web workbench that encodes, decodes, traces, and archives words and numbers in **Tsaheylu Script**—a radial coordinate-based constructed script plotted on a bounded 7&times;7 Cartesian lattice centered at `(0, 0)`.

- **Live Demo:** [quantumessence.github.io/Tsaheylu-Cypher](https://quantumessence.github.io/Tsaheylu-Cypher/)
- **Deep-Link Example:** [`#signal=Hello%20Universe`](https://quantumessence.github.io/Tsaheylu-Cypher/#signal=Hello%20Universe)

---

## Formal Specification

Tsaheylu Script models each word or numeric token as an ordered polyline walk over a discrete 2D lattice:

1. **Bounded 7&times;7 Lattice:**
   Valid coordinates lie within $x, y \in \{-3, -2, -1, 0, 1, 2, 3\}$ with corner exclusions:
   - Inner 5&times;5 core: $|x| \le 2 \land |y| \le 2$
   - Outer ring: $(|y| = 3 \land |x| \le 2) \lor (|x| = 3 \land y = 0)$

2. **Origin Anchor Invariant & Token Typing:**
   Every token walk begins at the origin $(0, 0)$:
   - **Lexical tokens** (`a–z`, mixed alphanumeric) render a **solid** origin dot.
   - **Purely numeric tokens** (`^\d+$`) render a **hollow** origin dot.

3. **Bijective Character Mapping $f: \Sigma \to \mathbb{Z}^2$:**
   - **Letters ($\Sigma_{\text{alpha}}$, `a–z`):** Mapped onto the inner core starting at `a -> (0, -1)` and spiraling clockwise around `(0, 0)`.
   - **Digits ($\Sigma_{\text{num}}$, `0–9`):** Partitioned onto the non-overlapping outer ring:
     - `0 (1,-3)`, `1 (2,-3)`, `2 (3,0)`, `3 (2,3)`, `4 (1,3)`
     - `5 (-1,3)`, `6 (-2,3)`, `7 (-3,0)`, `8 (-2,-3)`, `9 (-1,-3)`

4. **$C^0$ Loop State Transition:**
   When consecutive identical characters occur ($c_i = c_{i-1}$, such as `ll` in `hello`), the stroke draws a closed loop around $f(c_i)$ instead of a zero-length segment, preserving visual injectivity.

5. **Coordinate Serialization:**
   Alphanumeric tokens serialize into contiguous `(x,y)` tuples while preserving spaces, line breaks, and punctuation in place:
   ```text
   (1,0)(1,-1)(2,2)(2,2)(0,2) (-1,0)(0,1)(2,0)(-2,0)(1,-1)(-1,1)(-2,2)(1,-1)
   ```
   The Decoder also remains backward-compatible with legacy comma-separated word groups and Hover Inspector vector paths.

---

## Features

- **Studio:** Type plain words, numbers, or mixed text; adjust scale (`8pt–72pt`); toggle **Guides** and **Labels**; and export Retina-ready **PNG**, **SVG**, or animated **GIF** files named after your entry title.
- **Hover Vector Inspector:** Hover any glyph on the canvas to highlight its cell, reveal its local lattice, and inspect its step-by-step `(0,0) → (x,y)` vector path.
- **Signal Trace Animation & GIF Export:** Click **Trace** to animate each glyph stroke-by-stroke outward from `(0, 0)` (respects `prefers-reduced-motion`), or click **GIF** to save the full looping trace animation as a `.gif`.
- **Shareable `#signal=` Links:** Click **Share link** to copy a URL with `#signal=<encoded-text>` that loads directly into the Studio without touching `localStorage` journal entries.
- **Decoder:** Paste structured coordinates (preserving punctuation and line breaks), legacy comma-separated `(x, y)` groups, or Hover Inspector vector paths to decode back to text, or pull the active Studio coordinates with **Use current**.
- **Interactive Grid Map:** Inspect all `a–z` and `0–9` coordinates on the 7&times;7 lattice and click any node to append it to your Studio text.
- **LocalStorage Journal & File System Backup:** Save, load, and delete entries locally, and export/restore `.json` backups with timestamp-aware collision resolution.

---

## Running Locally & Deploying to GitHub Pages

No build step or package manager is required—open `index.html` in any modern browser, or serve the folder with any static HTTP server:

```bash
python -m http.server 8765
```

To host on **GitHub Pages**:
1. Push the repository to GitHub (`main` branch).
2. Open **Settings &rarr; Pages**.
3. Under **Build and deployment**, select **Deploy from a branch**, choose `main` and `/ (root)`, then click **Save**.
