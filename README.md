# Tsaheylu Cipher & Journal

A lightweight, standalone web app that turns words and numbers into **Tsaheylu Script**—a radial connect-the-dots cipher plotted on a 5&times;7 Cartesian grid centered at `(0, 0)`.

## Features

- **Cipher Studio**
  - **Level 1:** Type plain text or numbers.
  - **Level 2:** View and copy the ordered `(x, y)` coordinates.
  - **Level 3:** Render crisp, Retina-ready Tsaheylu glyphs with **Linear** or **Orbital** line styles, adjustable **Scale**, optional **Guides**, optional word **Labels**, and **PNG / SVG export**.
- **Decoder**
  - Paste `(x, y)` coordinates (comma-separated per word) to translate them back into letters or numbers.
- **Interactive Grid Map**
  - Inspect all letter (`a–z`) and number (`0–9`) positions on the 5&times;7 grid. Click any dot to append that character directly to Level 1.
- **Browser Journal**
  - Save, load, delete, back up (`.json`), and restore journal entries directly in `localStorage`.

## How the Grid Works

- Every word starts at the center anchor `(0, 0)`:
  - **Solid dot** = letter word (`a–z`)
  - **Hollow ring** = number word (`0–9`)
- Letters spiral clockwise around the center starting from `A (0, -1)`.
- Repeated letters in a row (like `ss` in `Essence`) draw a small loop at that coordinate.

## Running Locally

No build step or dependencies required—just open `index.html` in any modern browser.
