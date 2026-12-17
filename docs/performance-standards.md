# Performance standards

For applicable methodology, use the repository-local [userscript engineering](../.agents/skills/userscript-engineering/SKILL.md) and [userscript verification](../.agents/skills/userscript-verification/SKILL.md) skills. This standard remains authoritative.

## Performance classifications

Classify functionality according to its actual runtime sensitivity, not merely its parent script.

- Latency-critical: attack initiation, combat input handling, weapon resolution and similarly time-sensitive functionality. Maximum practical optimization is required.
- War-support: hospital timing, target selection, attack links, stat estimates and other functionality supporting active wars. Aggressively optimize startup, rendering, resource consumption and background activity.
- General-purpose: proportionate efficiency, correctness and maintainability without imposing combat-specific requirements.

A script may contain functionality belonging to multiple classifications.

## Engineering requirements

For latency-critical functionality:

- Keep input handling synchronous and lightweight wherever appropriate.
- Precompute invariant values and configuration-dependent decisions outside the hot path.
- Minimize DOM queries, allocations, computation, style calculations and layout reads.
- Scope DOM operations to the smallest relevant subtree.
- Avoid storage access, logging and script-generated network requests in the combat input path.
- Avoid recurring observers, polling and timers unless explicitly justified and approved.
- Ensure disabled functionality incurs negligible runtime overhead.
- Preserve fresh native readiness checks. Never cache mutable state where doing so compromises correctness.
- Evaluate startup, steady-state and input-path overhead.
- Preserve correctness, native availability checks, manual-input safeguards and Torn rules compliance.

For war-support functionality:

- Minimize initialization cost, unnecessary rendering, background activity and redundant API requests.
- Bound observers and timers to relevant lifecycle states.
- Avoid work on unrelated routes or when functionality is disabled.
- Consider aggregate overhead when multiple war scripts operate simultaneously.

For general-purpose functionality:

- Avoid unnecessary work and resource consumption.
- Prefer straightforward, maintainable implementations.
- Optimize demonstrated bottlenecks rather than introducing speculative complexity.

For active-war paths, minimize input latency, startup overhead, recurring CPU work, allocations, rendering costs and cumulative contention. Use narrowly scoped, verified selectors and targeted lookups; cache only when justified. Suspend unnecessary work when inactive or backgrounded. Avoid unnecessary global scans, repeated state reconstruction, serialization, configuration parsing, storage access, production logging, redundant DOM mutations and cosmetic animations. Restrict observers to relevant subtrees and mutation types, prevent feedback loops, and disconnect them when no longer needed. Handle stale DOM references and React replacement. Avoid synchronous layout thrashing; schedule countdowns and recurring updates against timer drift, throttling, timestamp precision and freshness requirements.

Keep critical manual action paths synchronous and minimal: no artificial delays, queued inputs, unnecessary asynchronous boundaries or UI rendering before native action dispatch. Prioritize correctness, native readiness, compatibility and required data freshness over benchmark results. Measurable regressions in latency-critical functionality are defects.

## Verification requirements

Select the smallest set of checks that satisfies these requirements and resolves material risks. Stop when sufficient evidence exists; avoid redundant tests, exhaustive matrices and repeated benchmarks without concrete justification. Mandatory checks and acceptance criteria remain in force.

- Review affected performance-sensitive paths for every relevant change.
- Run functional regression tests for implementation changes.
- Compare against an appropriate baseline when modifying performance-critical paths.
- Measure warm resolver latency when changing combat resolution.
- Measure startup overhead when changing relevant initialization, permissions or dependencies.
- Verify live input-to-request latency before releasing materially changed combat behavior.
- Profile combined war configurations when changes may affect interactions between scripts.
- Measure relevant hot paths and recurring workload in representative browser conditions with monotonic timing and appropriate profiling. Distinguish userscript execution, native rendering, network/server latency and human interaction; report sample sizes, median and P95 where meaningful.
- Use comparable environments, configurations, game states and sampling methods.
- Report measurement variability and limitations. Do not present noise as an established improvement.
- Keep diagnostic instrumentation outside production hot paths.
- Use ordinary gameplay for live combat verification. Do not expend additional energy solely for testing without explicit user approval.

Performance targets must be script-specific and justified. Do not impose universal sub-millisecond thresholds.

## Acceptance and reporting

For material performance-sensitive changes, report:

- Affected performance classification and execution paths.
- Additional or eliminated work compared with the baseline.
- Relevant baseline and candidate measurements, including median and P95 where appropriate.
- Functional regression results.
- Material performance regressions and their justification.
- Unverified behavior and outstanding measurements.

Distinguish mandatory correctness and engineering requirements from empirical performance targets.

Do not claim optimization or improved performance solely from source inspection or passing functional tests.

Unverified material performance requirements remain outstanding. Release requires completed relevant verification or explicit user acceptance of documented limitations.

## Responsibilities

- ChatGPT: performance-aware architecture, explicit work-package requirements, critical source review, benchmark design and acceptance review.
- Codex: optimized implementation, focused source inspection, regression testing, appropriate measurements and concise evidence-based reporting.
- User: live gameplay verification, approval of material tradeoffs and release authorization.
