# Tsaheylu Cipher & Journal

A lightweight, standalone web app that turns words and numbers into **Tsaheylu Script**—a radial connect-the-dots cipher plotted on a 7&times;7 Cartesian grid centered at `(0, 0)`.

## Features

- **Cipher Studio**
  - **Text:** Type plain words, numbers, or mixed text.
  - **Coordinates:** View and copy the ordered `(x, y)` coordinates.
  - **Script:** Render crisp, Retina-ready Tsaheylu glyphs with **Linear** or **Orbital** line styles, adjustable **Scale**, optional **Guides**, optional word **Labels**, and **PNG / SVG export**.
- **Decoder**
  - Paste `(x, y)` coordinates (comma-separated per word) to translate them back into letters and numbers automatically.
- **Interactive Grid Map**
  - Inspect all letter (`a–z`) and outer-ring number (`0–9`) positions together on the 7&times;7 grid. Click any dot to append that character directly to your text.
- **Browser Journal**
  - Save, load, delete, back up (`.json`), and restore journal entries directly in `localStorage`.

## How the Grid Works

- Every word starts at the center anchor `(0, 0)`.
- Letters (`a–z`) fill the inner grid starting from `A (0, -1)` spiraling clockwise.
- Numbers (`0–9`) sit on the outer ring with no overlap:
  - `0 (1,-3)`, `1 (2,-3)`, `2 (3,0)`, `3 (2,3)`, `4 (1,3)`
  - `5 (-1,3)`, `6 (-2,3)`, `7 (-3,0)`, `8 (-2,-3)`, `9 (-1,-3)`
- Repeated characters in a row (like `ss` in `Essence`) draw a small loop at that coordinate.

## Running Locally

No build step or dependencies required—just open `index.html` in any modern browser.
