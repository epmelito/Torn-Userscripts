# Likidy's War Stack Planner

A ranked war Xanax stacking planner for Torn that recommends dose windows and shows when your chosen energy target can be ready.

### Features

- **Configurable target and war time:** Set an energy target from 1 to 1,000 E. The planner reads upcoming or current faction ranked wars from the Torn API, or you can enter a manual war start.
- **Conservative schedule:** Plans up to four Xanax doses with eight-hour intervals between future doses and respects the current drug cooldown. Optionally avoid a saved sleep window.
- **Readiness options:** Choose whether the final drug cooldown must clear by the deadline. A signed offset moves that deadline before or after war start for either mode.
- **Overview and Schedule:** See the next recommended action, current energy and drug cooldown, warnings, and a chronological timeline with separate war start and readiness milestones where needed.
- **Stack tracking:** Start tracking at 0 E with a clear cooldown, or adopt an existing stack as unverified. The planner uses current API bars and cooldowns, drug counters, and available Torn log timestamps while distinguishing observations from projections and uncertain history.
- **Saved preferences:** Keeps settings and tracking state between sessions.

### Getting started

Install through Tampermonkey, open Torn, and enter your Torn API key under **Settings > API settings**. The key is saved in Tampermonkey. Set your energy target, sleep preference, cooldown requirement, and readiness offset. Leave manual war start blank to use the faction API.

**Note:** This planner provides recommendations only. It does not automatically consume Xanax or perform training. Scheduling assumes successful doses; API errors, incomplete logs, and overdoses can make a plan uncertain. Live validation in Tampermonkey is ongoing.

**Torn PDA edition:** https://greasyfork.org/en/scripts/604778-likidy-s-war-stack-planner-pda
