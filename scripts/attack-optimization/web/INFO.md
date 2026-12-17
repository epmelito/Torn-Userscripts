# Attack Controller Web

A manual ATTACK button selects available native Start Fight, temporary weapon, the configured primary, secondary or melee weapon, or Leave controls. It sits at the top center of the defender character window, 6 px from the top. Wide, medium and narrow layouts use the verified dual-panel or shared-panel structure. The optional Space hotkey is disabled by default.

Warm-DOM resolver measurements used 100 invocations each. Blocked input: desktop median 0.30 ms, P95 0.40 ms; responsive median 0.20 ms, P95 0.20 ms. Successful Start Fight: desktop median 0.30 ms, P95 0.40 ms; two responsive measurements each had median 0.20 ms and P95 0.30 ms. Timer capture-phase input overhead is not included.

Combined war configuration post-HTML initialization medians were 372 ms for a historical Tampermonkey-disabled baseline, 480 ms for the historical war configuration, 490 ms for optimized A1, 424 ms for current Tampermonkey-disabled B, and 532 ms for optimized A2. The pooled optimized median was 515.5 ms across ten runs. These results do not establish a statistically reliable improvement, isolate individual script overhead, or measure complete input-to-request latency.

The revised position has user-confirmed visual acceptance. Active-combat clearance and responsive layout behavior remain pending ordinary gameplay verification; visual acceptance does not verify functionality or performance. Initially unequipped temporary weapon markup and the optional Space hotkey are not fully live-verified. Bounded reconciliation may miss unusually delayed DOM replacements; resize again or reload if needed.

Profile settings can be saved on your own profile and apply when the attack page is opened or refreshed. Firearm reload remains manual pending live verification.

## v0.2.0 validation

Thirteen unit tests and the browser fixture passed. The live pre-combat resolver measured medians of 0.2–0.3 ms and P95 of 0.3–0.4 ms across three layouts. In synthetic measurements, mounted-handler medians improved across all shared scenarios; P95 values represent batch means, not individual inputs.

Startup screening produced comparable navigation-to-mount medians of 700.9 ms for the baseline and 687.9 ms for the candidate. Synchronous initialization was 0.2 ms and 0.5 ms respectively. No material performance regression was observed; these measurements do not establish a definitive live speed improvement.

## Known limitations and outstanding validation

- Native primary and secondary weapon ammunition states remain unverified.
- Reload button availability, markup, pending states, and post-reload readiness require live verification.
- Empty magazines and exhausted reserve ammunition require live verification.
- Automated fixtures do not establish actual Torn firearm behavior.
- Live combat, keyboard input, and input-to-request latency remain to be verified.

Collect this evidence during ordinary gameplay, without dedicated attacks or additional energy expenditure solely for testing. Keep these items outstanding across subsequent versions until actual runtime evidence supports verification.
