# Next window: the three format rules (nothing here is deployed)

State of the tree: /downloads/app builds to build 1796866667, deployed to PREVIEW only
(https://65a0211c.artdar.pages.dev, suite 44/44). Production is still 1796866408 / e1d0da47
(token fix). Rollback target 1796866048 / 90050064. Backups: /tmp/app3.bak18.js, /tmp/app.bak2.js,
/tmp/app2.bak10.js, /tmp/drive.bak1.js, /tmp/mediaid.bak1.js.

## Rule 1 — format-driven sizes
- Add `Studio.format` = 'carousel' | 'story' (a two-chip row above «المقاس»), saved in the
  carousel record next to ratio/fit/frame, and read back in Studio.openSaved.
- carousel: 4:5 (1080x1350), 1:1 (1080x1080 — ADD this row to Studio.RATIOS, app3.js:867),
  3:4 (1080x1440).
- story/reel: 9:16 (1080x1920) only; the other chips hidden.
- Chips markup: app3.js:1517 (`Studio.RATIOS.map`), plus the «صورة كاملة» chip at 1518.
- Sizes come from Studio.RATIOS / Studio.dims (app3.js:43-60, 867-880). Nothing else may
  produce a size.

## OPEN CONFLICT to put to the parent before touching it
«صورة كاملة» (Studio.fit, app3.js:116-130, chip at 1518) exports the picture at its own
proportions, so it is a size outside "4:5 / 1:1 / 3:4 / 1080x1920, nothing else". The parent's
01:09 instruction was «leave «صورة كاملة» as it is for tonight. Do not rename anything without
me.» Do not remove or rename it on my own: ask which wins (keep the chip as a frame on top of a
real size, restrict it to carousel, or drop it).

## Rule 2 — band per format
- `Studio.band` (default: on for carousel, off for story), stored in the record.
- Band draw is at app3.js:680-691 (bandRect + drawStrip/drawBar); gate it on Studio.band.
- Never draw the band when any item is kind:'video' (reels and video stories), and show one
  short line saying why: we do not re-encode, so a band cannot be burned into a video.
- «منطقة الأمان» chip (app3.js:1539) stays a chip; story gets a band chip next to it, off by
  default.

## Rule 3 — no compression anywhere
- Slide export: PNG, with a JPEG 0.96 fallback only above 7.5 MB (app3.js exportSlides ~960-980).
  Confirm with the parent whether the fallback stays (Instagram's own limit) or PNG always.
- Video: carried as the original file; `exportSlides` now skips video items (this window).
- Do not re-encode, resize or re-compress an uploaded video anywhere.

## Verification before the next deploy
- probe_band2.mjs measures band coverage in the bottom 4.2% (96% dark on a carousel today);
  run it for carousel (band on), story (band off), and a video item (no band).
- New probe for the chip sets: carousel shows 4:5 / 1:1 / 3:4, story shows 9:16 only, and the
  exported pixel size matches the chip (dims from Studio.dims).
- Suite both halves on the preview, then the parent report, then production and both halves.

# Independent regression: what is left (03:56)

Deployed: production 1796867566 / 1faa2a77, suite 44/44 on the deployed bytes.
Rollback target 1796866408 / e1d0da47.

DONE: defect 1 (a failed picture is skipped by name, rest exports, no raw code),
defect 2 (tile ends in a named failure + retry after 4.4 s instead of shimmering).

OPEN 3 — the «لوحات» chip counts a kind-«plan» media that has no tile.
  The project in the report has 8 media: 7 renders + 1 kind 'plan' whose PDF bytes are inline
  in the originals store (no server). The grid filters to images/renders, so the plan appears
  nowhere under «لوحات» and only as a file row lower down.
  Fix shape: in the media grid, include kind 'plan' with a document tile (first PDF page as a
  poster, drawn client-side with the bundled pdf.js at /pdfjs/, cached like a thumb), tap opens
  the PDF reader. Counts must come from the same list the grid renders, so a chip can never
  claim one and show none.

OPEN 4 — client-file.pdf: 2 pages, each one 1548x2189 JPEG at 187 DPI, zero fonts, zero
  extractable text, 241,187 B. A text PDF needs Arabic shaping + an embedded subset font
  (IBM Plex Sans Arabic subset, ~200-400 KB) and re-laying out the sheet. Recommendation: keep
  the raster PDF for client delivery this round; revisit only if he needs selectable text.

OPEN 5 — the crop preview: opens when driven by touch pointer events (tileTap set, #cropwrap
  present, window.__cropOpen true), and the crop reaches the exported bytes (82.6% of pixels
  differ between «كاملة» and «قص»). A mouse-synthesized click in a desktop-emulated context does
  NOT open it; not proven on a real finger on a real phone.

## plan poster (shipped 1796881087)
- The «لوحة تنفيذية» tile draws page 1 of the PDF once, on the device, the first time he opens the plan, and keeps it in the same IndexedDB store the picture thumbnails use (`planposter:<media id>`).
- Two traps found and fixed: the record field `thumb` never reaches D1 (media rows carry a fixed column set), and the storage sweeper deleted `planposter:*` as an orphan on the next launch because the key was not registered as owned by a record.
- Device-scoped by design: a new device draws it on first open. No extra bytes in D1, no Drive traffic.
