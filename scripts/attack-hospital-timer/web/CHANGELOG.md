# Attack Hospital Timer Web changelog

## 1.2.0

- Added an optional personal hospital countdown on My Faction, disabled by default and controlled independently on your own profile. It uses Torn sidebar data without additional API requests.
- Moved the countdown to the bottom center of the character window, 65 px from the bottom; the revised position has user-confirmed visual acceptance.
- Live responsive layouts and clearance of the opponent stat modifier row require further verification; visual acceptance does not establish functional or performance verification.

## 1.1.0

- Moved the countdown to the top center of the character window, 6 px from the top, supporting wide, medium and narrow dual-panel or shared-panel layouts.
- Added remaining-time text colors and second-aligned countdown updates with separately scheduled API refreshes and retries.
- Added bounded layout reconciliation, hidden-tab and combat suspension, and rechecks after supported navigation or combat-state transitions.
- Recorded scoped combined war configuration measurements in INFO (now preserved in PERFORMANCE.md); unusually delayed DOM replacements and server-clock correction remain limitations.

## 1.0.3

- Baseline: supplied Attack Hospital Timer userscript.
