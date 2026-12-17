# Attack Hospital Timer Web

Shows the attack target's hospital countdown using a Torn API key stored locally by Tampermonkey. Set or clear the key with the userscript menu. The timer sits at the bottom center of the character window, 65 px from the bottom, in wide, medium and narrow layouts using the verified dual-panel or shared-panel structure. It does not intercept pointer input.

The revised position has user-confirmed visual acceptance. Live responsive layout and opponent stat modifier row clearance remain to be verified; visual acceptance does not verify functionality or performance.

The countdown uses the API's absolute expiry timestamp. Its text turns yellow at 60 seconds, orange at 10 seconds and red at 3 seconds. Hospital status refreshes at most every 30 seconds; network and invalid-response retries wait at least 45 seconds. Work pauses in hidden tabs and during combat through the confirmed result. Non-combat attack restrictions do not determine hospital status.

Combined war configuration post-HTML initialization medians were 372 ms for a historical Tampermonkey-disabled baseline, 480 ms for the historical war configuration, 490 ms for optimized A1, 424 ms for current Tampermonkey-disabled B, and 532 ms for optimized A2. The pooled optimized median was 515.5 ms across ten runs. These results do not establish a statistically reliable improvement, isolate individual script overhead, or measure complete input-to-request latency. The controller's resolver measurements exclude this timer's capture-phase input overhead.

Bounded reconciliation may miss unusually delayed DOM replacements; resize again or navigate if needed. Server-clock correction remains deferred.
