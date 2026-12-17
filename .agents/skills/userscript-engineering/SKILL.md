---
name: userscript-engineering
description: Design, implement, or review Torn userscript behavior and runtime lifecycle.
---

# Userscript engineering

Follow the active request, repository AGENTS.md and applicable standards; this skill supplies methodology, not additional authority. Read [best practices](references/best-practices.md) when selecting techniques or resolving platform and lifecycle questions.

1. Inspect affected source, counterpart editions, tests and observable behavior. Establish the defect or intended behavior, interfaces, persisted state, route/lifecycle and cross-script producers and consumers before changing them. Identify unknowns requiring runtime evidence.
2. Classify each affected path using `docs/performance-standards.md`; identify actual or measurable bottlenecks and preserve freshness, native readiness, manual interaction and game compliance. Keep latency-critical native dispatch synchronous and minimal. Do not trade correctness or intelligence freshness for a benchmark.
3. Choose the smallest complete change. Initialize only on relevant routes and enabled states; account for dynamic navigation, remounts, duplicate injection and detached nodes. Scope DOM discovery and observers, delegate events where useful, avoid redundant writes and interleaved layout reads/writes, and clean up timers, observers and listeners. Use scheduling only where latency and correctness permit.
4. Cache configuration or DOM references only with a clear invalidation and replacement strategy. Evaluate storage, dependencies, allocations and main-thread work in context rather than applying universal micro-optimizations.
5. For requests, preserve existing permission and key integration; validate external data and units. Consider in-flight deduplication, bounded concurrency, timeout/cancellation, stale-response rejection, rate limits and bounded retries where appropriate. Derive countdowns from absolute time and handle visibility and timer drift without losing required freshness.
6. Preserve shared DOM attributes, events, ordering and ownership contracts with other scripts. Check Tampermonkey and PDA capabilities at runtime and verify platform-specific behavior; never infer support from a name alone. Use safe DOM insertion, minimal necessary permissions and protect credentials.
7. Apply `userscript-verification` when performing functional, regression, compatibility or performance verification. Report actual evidence and unresolved runtime or compatibility assumptions; do not claim a performance improvement without measurement.

For user-facing interface design, implementation or review, apply [userscript-ui](../userscript-ui/SKILL.md) under AGENTS.md; consult [UI standards](../../../docs/ui-standards.md) for approved visual specifications.
