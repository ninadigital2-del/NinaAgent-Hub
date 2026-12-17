# Content Planner — mobile calendar, Apple-Calendar-style interaction

> Status: Approved by COO 2026-12-17, pending implementation.

## Problem

The Calendar tab uses the same grid layout on mobile as on desktop, just
shrunk: event chips become tiny colored dots, titles are hidden, and the
"+N เพิ่มเติม" overflow link opens a centered popup modal. This is cramped
and doesn't match how people expect a calendar to behave on a phone —
there's no single clear "tap a day to see what's on it" flow, and the grid
itself looks smaller than a native phone calendar despite using the same
screen width (because cell height/day-number size were sized for a grid
that also had to fit event chips, and that assumption no longer holds once
those chips go away).

## Scope

Mobile only (viewport < 1024px, the same breakpoint the follow-up panel
already switches on). Desktop behavior is unchanged in every respect.
Applies to both admin/team view and the client-facing read-only view,
since both share this same calendar component.

## Design

### 1. Calendar grid — bigger, dots only

- Day cells grow (larger `min-height`, more padding) now that they no
  longer need to fit event chips or hint icons.
- Day number renders larger/bolder, Apple-Calendar-style.
- Each day shows only small colored status dots (reusing the existing
  per-status colors from `cal-item-<status>`) under the day number — no
  title text, no "+N เพิ่มเติม" link (made unnecessary by point 2 below).

### 2. Tap a day → inline content list below the grid

- Tapping anywhere in an in-month day cell sets that date as "selected"
  and re-renders an inline list of that day's content items directly
  below the calendar grid (reusing `openDayModal()`'s existing per-item
  row template — title, brand, owner, status pill — extracted into a
  shared render function instead of only building modal HTML).
- On first load, today's date is auto-selected (matching native Calendar
  apps), so the list is never empty-by-default.
- The follow-up (Task Hub) panel keeps its existing position directly
  below this new list — visual stacking order becomes: grid → day's
  content list → follow-up panel.

### 3. Bottom sheets for item detail (mobile only)

Three existing centered modals switch to an iOS-style bottom sheet
presentation under the mobile breakpoint: slide up from the bottom edge,
full width, rounded top corners, dismiss via tapping the backdrop or a
close control. Desktop keeps the current centered-modal presentation for
all three, unchanged.

- **Content detail** (`#detail-modal`, opened by `viewDetail()`) — tapping
  a row in the new day's content list opens this, same as it does today
  from the List tab.
- **Task Hub item** (`#taskhub-modal`, the embed-mode modal built
  earlier) — tapping a row in the follow-up panel opens this.
- **Day modal** (`#day-modal`) is retired on mobile — the inline list in
  point 2 replaces what it showed. It's still used as-is on desktop
  (reached via "+N เพิ่มเติม", which still exists there).

Implementation: a shared CSS class pair (e.g. `.sheet-mobile` applied to
the modal's inner panel) toggled by the existing `hidden` state, with the
visual difference expressed purely in CSS (`position`, `inset`,
`border-radius`, a `transform: translateY(...)` transition) gated by a
`max-width: 1023px` media query — no JS branching needed to pick
presentation, only the one new "selected day" state value and its render
function are new JS.

## Out of scope (explicitly not doing)

- Swipe-down-to-dismiss gesture on the bottom sheets — tap-outside/close
  button only, for this round.
- Any change to the List, Report, or Dashboard tabs' own item rows/modals
  beyond the shared `#detail-modal` picking up the new bottom-sheet style
  everywhere it's used (including when opened from List), since it's one
  shared component.
- Any change to admin-only interactions that don't make sense on touch to
  begin with (drag-and-drop rescheduling) — untouched, already effectively
  desktop-only in practice.

## Testing

Playwright at phone viewport width (<1024px) and desktop width, verifying:
auto-selected today on load, day tap updates the inline list, content/task
rows open their respective bottom sheets with the slide-up transition,
desktop is pixel-identical to before at every one of these interactions.
