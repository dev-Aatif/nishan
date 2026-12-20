# Nishan (نشان)

**Screenshot Redaction & Metadata Scrubber.** Paste any screenshot (`Cmd/Ctrl+V`), drag over sensitive keys, emails, or private details using 5 destructive redaction styles, inspect and strip embedded EXIF/GPS/PNG metadata, and copy a clean PNG in seconds — 100% locally in your browser.

## Features

- **Instant Paste, Drop & Dual Samples:** Press `Cmd/Ctrl+V` anywhere, drag-and-drop a PNG/JPEG/WebP image, or test with **Try receipt sample** (light-mode order receipt with emails, phone numbers, card numbers, IPs, account IDs, and PNG `tEXt` metadata) or **Try real photo** (real coworking photo JPEG with people, laptop screen, and embedded EXIF/GPS tags).
- **Interactive Corner Resize Handles:** Drag boxes to reposition them or grab any of the 4 corner handles (`NW`, `NE`, `SW`, `SE`) on the selected redaction box to adjust coverage cleanly.
- **Local OCR Secret Scanner (`S`):** WASM-powered OCR catches API keys, database URIs, JWT/Bearer tokens, emails, phone numbers, IPv4 addresses, account IDs, and card numbers on-device for 1-click auto-redaction.
- **5 Destructive Redaction Styles (`1`–`5`):**
  - **Pixelate** (`Light` / `Medium` / `Heavy`)
  - **Blur** (`Light` / `Medium` / `Heavy`)
  - **Solid** matte blackout bar
  - **Noise** random pixel scramble (`Light` / `Medium` / `Heavy`)
  - **Stamp** blackout bar with `REDACTED` label
- **Binary Metadata Inspector & Scrubber:** Parses PNG (`tEXt`, `iTXt`, `zTXt`, `tIME`, `pHYs`, `eXIf`, `iCCP`), JPEG (`EXIF`, `GPS`, `XMP`, `ICC`, `IPTC`, `COM`), and WebP (`EXIF`, `XMP`, `ICCP`) chunks locally, then strips all metadata on clean PNG export or copy.
- **Dark & Light Studio Themes:** Toggle seamlessly between Darkroom and Light modes.

## Local Development

```bash
npm install
npm run dev
```

## Testing & Production Build

```bash
npm test
npm run build
```
