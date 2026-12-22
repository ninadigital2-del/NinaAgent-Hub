# Content Planner — easy per-brand color for client links

> Status: Approved by COO 2026-12-21, pending implementation.

## Problem

Client-link theming (`CLIENT_THEMES`, see `Content_Planner_GAS/SETUP.md`
§9) already supports a full custom look per brand, but setting one up
means hand-writing a 16-key light/dark color JSON object directly in
Apps Script's Script Properties editor — not something to do at the
moment of generating a client link, and not something a non-technical
teammate can do at all.

## Goal

At the exact point admins already generate a client link (the "สร้าง
ลิงก์สำหรับลูกค้า" modal), let them set *one* brand color — by uploading
the brand's logo (color sampled automatically) or picking it by hand —
and have the full light/dark theme derived from it automatically. No
Apps Script access, no JSON, no redeploy needed to add or change a
brand's color going forward.

`CLIENT_THEMES` is untouched and stays as the power-user escape hatch
for pixel-perfect control (exact fonts, every color by hand). The new
one-color path is a second, lower tier that covers the common case.

## Data model

New sheet tab in the same spreadsheet as `Content`: **`BrandColors`**
(`Brand`, `Color`, `SetAt`) — one row per brand, `Color` a `#rrggbb` hex
string. Kept separate from the Notion-synced `Brands` tab, which is
fully overwritten on every sync (`writeSyncedNames`) and would silently
wipe any color saved there.

## Backend (`Content_Planner_GAS/Code.gs`)

Two new admin-only actions (same trust model as every other admin
action — reachable only through the private base `/exec` URL, never
through a client link's branch):

- `doGet` `action=getBrandColor&brand=<name>` → `{ color: '#rrggbb' | '' }`
- `doPost` `action=setBrandColor` with `{ brand, color }` → validates
  `color` matches `/^#[0-9a-fA-F]{6}$/` (reject anything else — this
  value flows into generated CSS), upserts the `BrandColors` row,
  returns the saved value.

`getClientTheme_(brand)` (existing, used by the client-link `theme`
action) changes its lookup order:
1. `CLIENT_THEMES` Script Property, exact brand key — **unchanged**,
   still wins if present (full manual override).
2. Else, if `BrandColors` has a row for this brand, derive a full theme
   object from its single color via `deriveThemeFromColor_(brand, hex)`
   (new function) and return that.
3. Else `null`, same as today (brand gets the page's default look).

### Deriving a full theme from one color

`deriveThemeFromColor_(brand, hex)` builds the same shape as a
hand-written `CLIENT_THEMES` entry:

- `title`: the brand name as-is. `subtitle`: a fixed generic line
  ("Content Calendar · ดูแลโดย GEM Digital Agency"). `dashboardUrl`: `""`.
- `fonts`: fixed defaults matching the page's own look (`Prompt` for all
  three slots) — a derived theme does not attempt custom typography;
  that is exactly the kind of control `CLIENT_THEMES` stays available
  for.
- `status`: the same fixed map already used for AIS in the docs example
  (`Posted→brand, Review→info, Revision→warn, everything else→surface2`).
- `light`/`dark`: computed from the seed color converted to HSL —
  - `brand` = the seed color as-is (both modes).
  - `brandInk` = black or white, whichever has better contrast against
    `brand` (simple relative-luminance check).
  - `accent` = the seed hue/saturation at a lightness tuned for text use
    on a light background in light mode, and for use on a dark
    background in dark mode.
  - `bg`/`surface2`/`line` = the seed's hue at low saturation and very
    high (light mode) / very low (dark mode) lightness, so the page
    reads as a neutral surface gently tinted toward the brand rather
    than a loud brand-colored background.
  - `surface` = pure white (light) / a near-black neutral (dark) —
    never hue-tinted, so cards/content stay legible.
  - `ink`/`ink2`/`muted` = fixed neutral grays (not hue-tinted), same
    values for every brand — legibility matters more than brand
    matching for body text.
  - `infoBg`/`infoFg`/`warnBg`/`warnFg`/`critBg`/`critFg` = **fixed
    semantic colors**, identical for every derived theme and not
    derived from the brand color at all (status meaning — info/warn/
    critical — must stay recognizable and consistent across brands;
    the AIS hand-written example already does this: its info/warn/crit
    colors are plain blue/orange/red, unrelated to AIS's green brand).

This is a deliberately "good enough automatic default," not an attempt
at pixel-perfect brand matching — admins who need that already have
`CLIENT_THEMES`.

## Frontend (`content-planner.html`)

In the existing "สร้างลิงก์สำหรับลูกค้า" modal's result stage (shown
after picking a brand and the link is generated), add a new section:
**"สีแบรนด์ (ไม่บังคับ)"**:

- On opening this stage, call `getBrandColor` for the selected brand and
  pre-fill the picker with whatever is already saved (or a neutral
  default if none).
- A file input, "อัปโหลดโลโก้ (ไม่บังคับ)": on selecting an image, draw
  it to an off-screen `<canvas>`, sample a grid of pixels, bucket by
  rounded RGB, discard buckets that are near-white, near-black, or
  low-saturation gray, and set the native `<input type="color">` to the
  most common remaining bucket. The image itself is never uploaded
  anywhere — this is pure client-side color sampling.
- The `<input type="color">` itself, always editable directly regardless
  of whether a logo was uploaded — this is the fallback/override path.
- A small live preview swatch next to it.
- "บันทึกสีแบรนด์" button → calls `setBrandColor`, shows a saved
  confirmation inline (reusing the same loading/disable pattern as
  other buttons in this file, per `ninaagent-ui-rules`).

## Out of scope

- Fetching a website URL to extract a color — unreliable (most sites
  have no clean, parseable brand-color signal) and would need a new
  backend external-fetch path for uncertain payoff. Logo upload with
  client-side sampling covers the same need far more reliably.
- Any change to `CLIENT_THEMES` itself or its JSON shape.
- A UI to browse/edit every brand's saved color in one place — this
  ships at the point of generating a link only, matching the request.

## Testing

- Backend: a test file alongside the existing `Content_Planner_GAS/test/`
  suite — `getBrandColor`/`setBrandColor` unreachable from the client
  branch (mirroring the existing brand-isolation tests), hex validation
  rejects malformed input, `getClientTheme_` lookup order (CLIENT_THEMES
  wins over BrandColors wins over null), and `deriveThemeFromColor_`
  always returns all 16 required keys in both `light` and `dark`.
- Frontend: Playwright mock of the color-picker UI and the logo-upload
  sampling logic (a known-color test image, e.g. solid-color PNGs,
  checking the sampled hex is correct), plus a screenshot per
  `CLAUDE.md`'s mock-before-building rule.
