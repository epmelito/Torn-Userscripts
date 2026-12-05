# UI standards

This is the authoritative palette and design specification for future custom userscript UI. Do not introduce shared runtime styling dependencies solely for visual consistency or retroactively restyle existing scripts.

## Non-war palette

| Role | Color |
| --- | --- |
| Base background | #000000 |
| Panel | #160e23 |
| Secondary surface | #241531 |
| Input background | #21152e |
| Button background | #392050 |
| Primary border | #7e3cc1 |
| Subtle border | #382346 |
| Control border | #75518f |
| Primary accent | #a855f7 |
| Selected background | #6733a1 |
| Selected border | #bb86fc |
| Primary text | #f3e8ff |
| Secondary text | #b8a7c9 |
| Success / ready | #4ade80 |
| Warning / due | #fbbf24 |
| Error / critical | #f87171 |

## War palette

| Role | Color |
| --- | --- |
| Panel background | #333333 |
| Panel border | #444444 |
| Standard text | #cccccc |
| Secondary text | #aaaaaa |
| Input background | #111111 |
| Combat control background | #262626 |
| Control border | #656565 |
| Control text | #f1f1f1 |
| Success | #4ade80 |
| Warning | #facc15 |
| Urgent | #fb923c |
| Critical | #ff4545 |

## Shared design requirements

- Arial typography, with 12px standard settings text.
- Consistent typography across labels, buttons and dropdowns.
- Standard 5px border radius.
- Solid backgrounds rather than decorative gradients.
- Compact, left-aligned settings controls.
- Semantic status colors and readable control states.
- Responsive sizing, isolated styling and preservation of native layouts.
- War interfaces prioritize native Torn integration and minimal clutter.
- Gym Advisor intentionally retains its existing theme.
