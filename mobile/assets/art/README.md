# App art (not part of the design kit)

The kit's own art stays in `_source/RallyRoadbook_v2.1/assets/art/` and is never copied here.
These files are app-made variants of the kit's `mountain-pass` scene for other times of day, so the
winding screens can match the light at the course right now (`src/art.ts`, `src/domain/sun`).

| File | Light | Used when the sun is |
|---|---|---|
| `mountain-pass-dawn.webp` | dawn, valley mist | between civil dawn (−6°) and +6° in the morning |
| `mountain-pass-day.webp` | clear midday | above +6° |
| kit `mountain-pass.webp` | sunset (kit original) | between +6° and civil dusk in the evening |
| `mountain-pass-night.webp` | moonlit night | below −6° |

- Generated 2026-12-08 with Codex's built-in image tool from the kit's own `prompts.json` brief for
  `mountain-pass`, with only the time of day changed. Exact prompts, hashes and times: `prompts.json`.
- Original, no vehicles, people, words or logos. Converted to WebP (quality 80) at the kit art size.

## Vehicle types (driver card)

`vehicles/<kind>.webp` are app-made garage-select pictures for the driver card (`src/app/profile.tsx`,
`src/art.ts` `vehicleArt`): hatchback, sedan, coupe, wagon, suv, roadster and motorcycle.

- Generated 2026-12-08 with Codex's built-in image tool on a transparent background, in the same
  early real-time 3D arcade style as the pass art, painted in kit paper with a thin kit yellow stripe.
- Invented designs: no real model, no logos, badges, plates, words or people. Exact prompts, hashes and
  times: `prompts.json`. Cropped to the picture, 720 px on the longest side, WebP with alpha.
