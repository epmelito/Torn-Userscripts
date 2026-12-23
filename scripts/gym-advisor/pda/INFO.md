**Nice mode is currently in beta. Please share feedback with LikidySpliff [4548605]. During the beta, it is recommended to enable diagnostic recording in Settings before using Nice mode.**

# Likidy's Gym Advisor for Torn PDA

A gym training assistant for Torn PDA that helps maintain your preferred battle stat ratios while using your available energy efficiently.

Set target percentages for Strength, Defense, Speed, and Dexterity. Gym Advisor calculates recommended training allocations, estimates stat gains, and helps identify the best available gyms for each stat.

Nice mode helps plan manual training toward the Nice merit. Recommendations and energy estimates are conditional and do not guarantee the merit.

### Features

- **Custom stat ratios:** Select the stats to train and configure your preferred percentages.
- **Automatic train suggestions:** Calculates and fills recommended train counts directly into Torn's gym interface.
- **Best gym recommendations:** Identifies efficient gyms for each stat based on observed unlock information.
- **Membership notifications:** Shows when a standard gym membership is available for purchase, with its price when available.
- **Training protection:** Prevents training excluded stats or training in a less efficient gym when a better unlocked gym is identified.
- **War stacking mode:** Blocks all Train controls and suspends training recommendations, automatic count updates and gain previews while enabled.
- **Estimated stat gains:** Previews estimated gains to two decimal places, including multi-train estimates, and updates them when train counts change.
- **Live happiness support:** Uses current happiness for training estimates, including during happy jumps. If unavailable, uses an explicitly labeled 5,025 happiness estimate.
- **Perk support:** Uses the Torn API to account for active gym training bonuses.
- **Smart input management:** Updates recommendations as energy becomes available and clears stale or completed training allocations.
- **Manual override:** Unlock all stats / gyms bypasses Gym Advisor's normal training restrictions until you turn it off. War stacking mode takes precedence.
- **Saved preferences:** Remembers target ratios and settings between sessions.
- **Mobile support:** Adapted for Torn PDA's mobile gym interface.

Estimates are not guaranteed; gain scaling above 50 million in a stat remains provisional.

### Nice beta and diagnostics

Enable **Nice merit mode** in Settings. Follow the suggested gym, stat and train count; training remains manual. Nice requires a Torn API key with user **basic**, **gym**, **perks** and **log** access, including gym log category 125. Settings provides a link to create a restricted key.

Enable diagnostic recording in Settings before using Nice during the beta. Export or clear recordings there. Exports can contain private stats and gameplay information: review them before sharing. PDA recordings are session only and are lost on reload.

### Getting started

Install through Torn PDA's userscript manager, open Torn's gym, and configure your preferred stat ratios under **Settings**.

To enable stacking protection, open **Settings** and check **War stacking mode**. Uncheck it to resume normal recommendations and training behavior. The change applies immediately and is remembered between sessions.

Gym Advisor can use Torn PDA's built-in API key for perk-adjusted estimates. To use a dedicated key instead, enter it in **Settings** and select **Load perks**. A replacement key is saved only after validation. Use **Load perks** to refresh or retry; **Clear key** removes the dedicated key and returns to PDA's built-in key when available. Settings displays the result and remains open after saving preferences.

**Note:** Gym Advisor provides recommendations and estimates only. It never automatically performs training. All Train actions remain manual.

**Browser edition:** https://greasyfork.org/en/scripts/604774-likidy-s-gym-advisor
