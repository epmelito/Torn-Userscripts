# UI standards

This is the authoritative palette and design specification for future custom userscript UI. Do not introduce shared runtime styling dependencies solely for visual consistency or retroactively restyle existing scripts.

## Navigation and authority

[AGENTS.md](../AGENTS.md) determines skill invocation. For user-facing interfaces and analytical presentation, [userscript-ui](../.agents/skills/userscript-ui/SKILL.md) provides methodology and conditional reference loading. [Frontend design](../.agents/skills/frontend-design/SKILL.md) supports new designs or material redesigns; [web design guidelines](../.agents/skills/web-design-guidelines/SKILL.md) provide pinned local rules for explicit compliance reviews. [Engineering](../.agents/skills/userscript-engineering/SKILL.md) and [verification](../.agents/skills/userscript-verification/SKILL.md) cover runtime behavior and evidence, respectively; [performance standards](performance-standards.md) govern applicable performance requirements. See [external design provenance](../.agents/skills/EXTERNAL-DESIGN.md) for licenses and limitations. Load each only when its stated condition applies; links do not impose recursive reading.

Repository standards, approved user decisions and task scope prevail over external design preferences.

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

## User-facing language and terminology

- Use plain, natural, concise English and established Torn terminology where appropriate.
- Use sentence case for headings, labels and controls, except proper names and established acronyms.
- Give controls specific, action-oriented labels and use consistent terms for equivalent concepts.
- Avoid unnecessary implementation identifiers, technical jargon, redundant wording and filler.
- Clearly distinguish loading, refreshing, stale, unavailable, empty and error states; offer actionable recovery where possible.
- Use progressive disclosure for supplementary explanations.
- Distinguish observed, calculated, estimated and unavailable information accurately, with meaningful units and unambiguous timestamps.
- Do not simplify wording in ways that compromise analytical accuracy.

These repository language standards override conflicting external style preferences.
