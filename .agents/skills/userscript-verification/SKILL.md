---
name: userscript-verification
description: Verify Torn userscript changes, compatibility, and performance with risk-scaled evidence.
---

# Userscript verification

Follow the active request, repository AGENTS.md and applicable standards; this skill supplies methodology, not additional authority. Read [best practices](references/best-practices.md) for profiling and test design when relevant.

1. Identify affected behavior, platform editions, execution paths and performance classification. Select the smallest set of checks that satisfies applicable requirements and resolves material risks; stop when sufficient evidence exists. Avoid redundant tests, exhaustive matrices and repeated benchmarks without concrete justification; do not introduce a dependency or framework without separate justification and approval.
2. Review the affected diff and interfaces, run required syntax checks and focused existing regression tests, and add small meaningful tests where practical. Ensure tests exercise maintained source, not a disconnected rewrite. Distinguish syntax evidence from runtime behavior.
3. Where behavior warrants it, use representative sanitized DOM fixtures and relevant responsive layouts. Exercise replacement, remount, disabled and background states, cleanup, stale references and cross-script ownership. Simulate time and network deterministically, including missing data, errors, delayed or out-of-order responses and concurrency.
4. For affected performance-sensitive paths, compare baseline and candidate under comparable browser, configuration, workload and game state. Measure applicable startup, input, CPU, DOM, timers, observers, requests, storage and memory, including combined scripts where interactions matter. Preserve freshness and correctness while measuring.
5. Use monotonic timing for durations, warm up where appropriate, record sample size and resolution, and assess variability, repeatability and instrumentation overhead. Report median and tail latency only where sample size and resolution support them; distinguish batch averages from individual latencies. Do not infer improvements from static review or noisy differences.
6. Separate static findings, synthetic tests, browser profiles and live Torn/PDA/Tampermonkey evidence. Use ordinary gameplay for live checks and do not spend extra in-game resources solely for testing without authorization. Report failures, deferred and unverified checks, inapplicable checks and remaining risks.

For rendered presentation verification, use [userscript-ui](../userscript-ui/SKILL.md) when the task also designs, implements or reviews user-facing UI. Apply [UI standards](../../../docs/ui-standards.md) to the affected presentation; skill selection remains governed by AGENTS.md.
