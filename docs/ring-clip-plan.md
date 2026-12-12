# Analytics ring: the selected slice is never cut (1.4.0)

Status: **built 2026-12-12, waiting for the owner's OK.** Comment tag `// 1.4.0 (RC-N)`.

## Why

On the owner's iPhone (TestFlight 10403) the selected slice of the Analytics
ring (Housing, 33%) was cut flat on its top and right.

The cause: a selected slice grows outward by 6 px × (ring radius ÷ 82). On Goals' 180 px ring
that's 6 px inside a 7 px margin, which is fine. The Analytics ring is up to 280 px
(1.3.2 AB-2), so the slice grew about 9.7 px but kept the same 7 px margin plus 1 px of
spacing. It overflowed the canvas by about 2 px, and Chart.js cut it there.

## Fix

- `CategoryRing.padFor(box)` returns the margin a ring of that size needs, so the
  selected slice ends at least 1 px inside the canvas. It is 7 for 180 px (Goals
  unchanged), 8 for 200, 9 for 240 and 10 for 280.
- `CategoryRing.layout` (geometry and tap zones) and the Analytics chart's
  `layout.padding` both use it.
- The resting Analytics ring is 3 px smaller in radius (132 → 129 at 280 px), which isn't noticeable.
- Tests:
  - `categoryRing.test.js`: every size from 160 to 320 px keeps the selected slice inside, and Goals keeps 7;
  - the 280 px radius is 129;
  - `ring_focus.spec.js` pins the new radii and checks the selected slice ≤ 139 px.
