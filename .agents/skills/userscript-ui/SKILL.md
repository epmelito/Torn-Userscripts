---
name: userscript-ui
description: Design, implement, or review Torn userscript interfaces, interaction flows, and analytical presentation.
---

# Userscript UI

Follow the active request and [AGENTS.md](../../../AGENTS.md); select skills using its invocation rules. [UI standards](../../../docs/ui-standards.md) own the approved visual specifications. This skill adds presentation methodology, not runtime or test methodology. Protect native Torn layouts and interactions, scope styles to the userscript, and respect platform and lifecycle constraints.

Define a bounded design, implementation or review scope and the user's goals and intended interactions. Organize information around the user's questions; use hierarchy, compact purposeful presentation, meaningful defaults and progressive disclosure. Choose tables for precise comparison and charts for meaningful relationships; make labels, units, scales, controls and responsive composition understandable. Use clear, consistent terminology and interaction patterns without exposing implementation details unnecessarily.

Distinguish observations from derived values and estimates, and identify unavailable, stale or failed data without implying zero or certainty. Provide appropriate loading, empty, partial, error and disabled states. Use semantic HTML, keyboard-operable controls, visible focus and readable contrast; do not rely solely on color.

Verify rendered UI with representative sanitized data, applicable states and viewport sizes, and exercise affected controls when practical. Report what was actually observed and missing evidence. For reviews, give reproducible evidence, user impact and severity for each finding; distinguish a blocking problem from nonblocking polish and unknowns. Do not expand a bounded review into a general audit.

For product-interface design or substantive layout decisions, read [Impeccable operate](references/impeccable/operate.md). After the visual direction is settled, read [craft floor](references/impeccable/craft-floor.md) when implementing or reviewing substantive UI composition. Neither reference is mandatory for a minor copy or styling change. Their upstream hooks and commands are not installed; their absolute aesthetic preferences and implementation examples are subordinate to repository standards, approved decisions and task scope. See [provenance](../EXTERNAL-DESIGN.md). Select [frontend-design](../frontend-design/SKILL.md) and [web-design-guidelines](../web-design-guidelines/SKILL.md) only under AGENTS.md's separate rules; no recursive skill loading is implied.
