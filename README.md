# Pinkify

Chrome extension that turns every colour on every website pink, while keeping pure 
greys, white, black and photos exactly as they are.

| Before | After |
|---|---|
| ![GitHub without Pinkify](screenshots/before.png) | ![GitHub with Pinkify](screenshots/after.png) |

## Features

- **Recolours everything colourful**: text, backgrounds, borders, buttons, links,
  SVG icons, gradients and shadows, including hover states and content that
  loads later (infinite scroll, popups, single-page apps).
- **Leaves neutrals alone**: pure greys (`#777777`, white, black) stay the same.
  Off-greys (like `#f5f5f7`) get a faint pink tint.
- **Leaves photos and videos alone**: `<img>`, `<video>`, `<canvas>` and background photos aren't touched.
- **Purple text selection**, so highlighted text stays readable on pink pages.
- **Popup with three shades**: Magenta, Hot pink and Rosy, plus an on/off switch.
  Changes apply instantly to every open tab.

## Installation

Pinkify isn't on the Chrome Web Store, so you load it manually:

1. Download or clone this repository.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the `pinkify` folder (the one containing `manifest.json`).
5. Refresh any tabs that were already open.

## Usage

Click the Pinkify icon in the toolbar (pin it from the puzzle-piece menu if you don't see it):

- Use the **switch** to turn Pinkify on or off. While it's off, the icon shows an "off" badge.
- Pick a **shade**: Magenta, Hot pink or Rosy.

Your settings are saved and apply to all sites.

## How it works

### The colour maths

Colours can come in any CSS format: `rgb()`, `hsl()`, or newer ones like `oklch()` and
`lab()` (used by Tailwind CSS v4). Anything that isn't `rgb()` is converted to RGB by
painting it onto a 1×1 canvas and reading the pixel back.

Every colour on the page is converted from RGB to **HSL** (hue, saturation, lightness).
Pinkify replaces only the **hue** with pink and keeps the saturation and lightness, so
dark blue becomes dark pink and pale yellow becomes pale pink. That's why pages stay
readable.

A colour counts as a pure grey when its red, green and blue values are exactly
equal (`r === g === b`). Those are skipped. Colours with very low saturation
(off-greys) have their saturation slightly boosted so the tint is visible.

### Applying it to the page (`content.js`)

The content script runs on every page and, for each element:

1. Reads the real colours with `getComputedStyle()`.
2. Converts each colour to its pink version.
3. Writes it back as an inline style with `!important`, saving the site's original
   value so it can be restored when Pinkify is turned off.

Reads and writes are done in separate passes to avoid 
[layout thrashing](https://developer.mozilla.org/en-US/docs/Glossary/Reflow), and big
pages are processed in chunks with `requestAnimationFrame` so the page doesn't freeze.

Some things need extra handling:

- **New content**: a `MutationObserver` watches for added elements and for
  attribute changes that usually mean a style change (`class`, `aria-current`, `data-state`, ...).
- **Hover, focus and click states**: `:hover` changes colours without changing the
  DOM, so Pinkify re-checks the elements around the pointer on mouse and focus events.
  Transitions are paused while colours are read, so the final colour is read, not a halfway value.
- **Pseudo-elements** (`::before` / `::after`): these aren't real DOM nodes, so
  JavaScript can't give them inline styles. Pinkify tags the parent element
  (`data-pinkify="12"`) and writes a CSS rule like
  `[data-pinkify="12"]::after { background-color: ... !important }` into its own `<style>` tag.
  An example is the orange underline under GitHub's active tab.

### Settings (`popup.html`, `popup.js`, `background.js`)

The popup saves `enabled` and `hue` to `chrome.storage.local`. Every tab's content
script listens with `chrome.storage.onChanged` and re-applies the colours right away.
`background.js` only updates the "off" badge on the icon.

## Customising

### Adding a new shade

Add a button to the shade list in `popup.html`. `data-hue` is the hue in degrees
(0–360), and `--swatch` is just the colour of the dot shown in the popup:

```html
<button class="shade" data-hue="300" style="--swatch: hsl(300 80% 60%)">
  <span class="dot"></span>Orchid
</button>
```

No JavaScript changes are needed. Any hue works, so you could make any other color version too.

### Other settings in `content.js`

| Setting | Default | What it does |
|---|---|---|
| `OFFGREY_BOOST` | `2` | How much pinker off-greys get. `1` keeps their original tint, `3`–`4` makes them clearly pink. |
| `OFFGREY_LIMIT` | `0.2` | Saturation below which a colour counts as an off-grey. |
| `HIGHLIGHT` | `rgba(150, 90, 235, 0.35)` | Colour of selected text. The last number is the transparency. |
| `CHUNK_SIZE` | `400` | How many elements are recoloured per frame. Lower it if very large pages stutter. |

After editing, click the reload icon on Pinkify's card in `chrome://extensions` and refresh your tabs.

## Known limitations

- Hover effects on recoloured elements change instantly instead of fading.
- Elements inside Shadow DOM aren't recoloured.
- The original colours may flash for a moment while a page loads.
- Chrome doesn't allow extensions on its own pages (`chrome://` pages, the Chrome Web Store).

## Project structure

```
pinkify/
├── manifest.json   # Extension config (Manifest V3)
├── content.js      # Recolours the page
├── popup.html      # Popup UI
├── popup.css
├── popup.js        # Saves settings to chrome.storage
├── background.js   # Shows the "off" badge
└── icons/          # Logo (logo.svg) and PNG icons
```

## License

[MIT](LICENSE)
