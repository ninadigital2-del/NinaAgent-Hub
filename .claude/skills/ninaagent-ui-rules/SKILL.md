---
name: ninaagent-ui-rules
description: Mandatory UI rules for every page or tool in NinaAgent Hub (task-hub, content-planner, GAS web apps, any new HTML tool). Use whenever creating or editing UI — dropdowns/selects, buttons, forms, loading states — so they match the COO's design rules.
---

# NinaAgent Hub — UI rules (set by the COO)

These are requirements, not suggestions. Check every new or edited screen against them before saying it is done.

**Read `docs/gem-os/16_DESIGN_SYSTEM.md` first** (D-096): the shared colours, type, menu groups, task rows and tags. New pages follow it from the start. Existing pages are restyled one at a time, only when the COO asks. Its §1 says what is approved and what is still a draft.

## Rule 1 — Dropdown arrow is NOT flush right
The ▾ chevron of every `<select>` sits **10px in from the right edge**, 14px wide, slate grey, with 32px right padding so text never runs under it. Reference: `content-planner.html` → `select.form-input`.

```css
select {
  appearance: none; -webkit-appearance: none; -moz-appearance: none;
  padding-right: 32px;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='none' stroke='%2364748b' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><polyline points='5 7.5 10 12.5 15 7.5'/></svg>");
  background-repeat: no-repeat;
  background-position: right 10px center;
  background-size: 14px;
}
```

Pitfall (happened in Task Hub): any later rule using the `background:` **shorthand** on a select (e.g. `.filters select { background: #fff }`) silently erases the chevron. Use `background-color:` for selects, never `background:`.

## Rule 2 — Every press must visibly do something
Nobody should wonder "did it work?". For every button or clickable card/row:

1. **On press:** small press effect (`transform: scale(.97)` on `:active`).
2. **While working:** the pressed button shows a spinner + a working label (e.g. `กำลังบันทึก...`, `กำลังโหลด...`, `กำลังค้นหา...`) and is **disabled** so it can't be double-submitted. Restore the original label afterwards — on success AND on error.
3. **Any network call:** something moves even when no button was pressed (Task Hub: a thin moving bar at the top, `#netbar`, driven by an in-flight counter in `api()`).
4. **Loading areas** (lists, drawers) show a spinner + `กำลังโหลด...`, never a blank space.
5. **Finished:** a toast says what happened (`บันทึกแล้ว HUB-12`) or the error message from the server. Never claim success before the server confirms it.

References:
- `task-hub.js` → `busy(btn, label)` helper and `netBusy()`; `task-hub.css` → `.btn.is-busy::before`, `.spinner`, `.netbar`.
- `content-planner.html` → buttons swap to `<i class="fa-solid fa-spinner fa-spin"></i> กำลังบันทึก...` (pages that load Font Awesome may use that).

Respect `prefers-reduced-motion` (slow animations down, drop the press-scale).

## How to verify (do this every time)
Take real screenshots with Playwright (deviceScaleFactor 2) and LOOK at them:
- every dropdown shows its chevron inset from the right, including filter bars;
- slow the API down in the test (delay the route ~3s), press a button, screenshot mid-request: spinner + label + disabled + top bar visible.
Passing tests are not enough — Task Hub's tests passed while a CSS override had removed the filter chevrons; only the screenshot caught it.
