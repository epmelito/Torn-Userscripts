# Torn Userscripts: Codex guidance

## Purpose and authority

Maintain the existing Torn City userscripts distributed through Greasy Fork. Prioritize small, reliable fixes and practical user-facing functionality over new architecture or process.

The user's current request defines the task. Existing source, metadata, and observable behavior define the implementation baseline. Read only the affected files and directly relevant tests or documentation; do not use old handoffs as proof of current behavior. Flag material conflicts or unknowns instead of guessing.

## Working approach

Read and apply `docs/performance-standards.md` before implementing, reviewing or testing performance-sensitive functionality.

Minimize token consumption through focused context retrieval, bounded implementation scope, and concise reporting. Avoid repeated instructions, unnecessary file reads, broad searches, and verbose successful-test output without compromising correctness or required evidence.

- Work directly in the verified local checkout in VS Code. The VS Code workspace contains separate public and private userscript repositories; discover their roots from the local workspace configuration. Authorized shared maintenance may cover both repositories in one work package; scope feature development to its intended repository. Independently verify each repository's root, origin, branch, working tree, and applicable instructions before editing, and run Git operations and validation separately in each. Preserve unrelated changes and never transfer or expose private code or contents through the public repository.
- Apply Occam's razor: prefer the smallest complete, correct, robust, and maintainable solution, standalone vanilla JavaScript, and existing simple patterns. Additional complexity, including frameworks, bundlers, dependencies, shared abstractions, optimization complexity, or restructuring, requires demonstrated justification.
- Organize each userscript family under `scripts/<feature>/`, with platform-specific source, `CHANGELOG.md`, and `INFO.md` in `web/` and `pda/` subdirectories. Keep shared tests at the feature root unless a dedicated test directory becomes justified.
- Preserve existing features, layout, configuration, persisted state, and public interfaces unless the task explicitly changes them. Do not silently fix unrelated issues.
- Investigate the relevant code and reproduce or explain the defect before changing behavior. Prefer verified runtime evidence over assumptions about DOM structure, selectors, application behavior, and performance; request targeted DevTools evidence when source and fixtures are insufficient. Scale diagnostics to risk and uncertainty, with deeper profiling for performance-critical war scripts. Avoid speculative implementation and redundant testing, and keep diagnostics within Torn's rules. Follow existing naming and formatting conventions.
- Routine tasks need no GitHub issue, feature branch, pull request, or extra governance file. Use the current authorized branch. Do not commit, push, tag, or publish unless requested.
- Centralize standing guidance here. Do not create feature-level `AGENTS.md` files without explicit user approval; put feature-specific requirements in approved task scopes.
- Complete authorized inspection, editing, and focused validation without asking for approval at every step. Stop for a material design choice, destructive operation, external publication, or missing access.

## Userscript and compatibility contracts

Read `docs/ui-standards.md` when designing or modifying relevant UI; it is the authoritative palette and design specification for custom userscripts.

- Maintain equivalent core functionality across Web/Tampermonkey and Torn PDA while respecting their different APIs, storage, lifecycle, navigation, and UI constraints. Inspect the counterpart edition when changing shared behavior, update both where appropriate, and report intentional differences.
- Keep every published script installable as a readable, standalone `.user.js` userscript. Do not introduce minification, obfuscation, remote code loaders, or a build pipeline without an approved reason.
- Preserve platform-specific `@name`, `@namespace`, `@match`/`@include`, `@grant`, `@connect`, and update-related metadata needed for installation, permissions, storage, and compatibility unless a change is necessary and understood. Keep `@description` identical across Web and PDA unless genuine platform functionality warrants a difference. Use consistent product terminology across metadata, `INFO.md`, and shared changelog entries. Do not redirect Greasy Fork updates to development sources.
- Owner-authored code is all rights reserved by default. Preserve applicable third-party licenses, copyright notices, and attribution; do not remove or relicense third-party material without verified authority. Use `major.minor.patch` versions for each edition and increment them for releases that change published code, not unfinished local experiments.
- Equivalent shared feature releases use matching `major.minor` versions, normally with patch `0`. Platform-specific bug fixes increment only the affected edition's patch; the next shared feature release realigns both at the next appropriate shared version. Alignment must reflect functional parity: inspect actual functionality and published versions before initial alignment, never downgrade a published version, and never bump solely for cosmetic alignment.
- Every platform edition must contain its own `CHANGELOG.md` and `INFO.md`. Preserve changelog history; baseline a missing changelog at the current `@version` without inventing earlier entries. Record meaningful user-facing changes newest first and update each affected changelog whenever its release version changes.
- Treat each edition's `INFO.md` as the source of truth for its Greasy Fork Additional Info. Keep shared Web/PDA descriptions aligned, allowing genuine platform differences. Development editions use an accurate, minimal placeholder until a verified feature description is approved. Update descriptions when a release changes functionality, installation, compatibility, or other documented behavior; keep them concise and do not advertise unimplemented or unverified features.
- Preserve existing API key, permissions, and storage integration. Do not embed real keys, tokens, player secrets, or captured private API payloads in source, tests, logs, or commits. Never send them to an unapproved service.
- Verify Torn API endpoints, response fields, time units, cooldown logic, and missing/error states against current contracts or evidence. Do not silently turn unknown data into a valid value.
- For UI changes, handle Torn's dynamic navigation and rerenders without duplicate elements, event handlers, observers, or uncontrolled polling. Keep overlays small, readable, and consistent with the affected script's existing design.
- Avoid automatic gameplay actions or behavior that may violate Torn's scripting rules. Raise the concern before implementing a questionable interaction; do not reinterpret an advisory feature as permission to perform gameplay actions automatically.
- Preserve user-requested UI cleanup and explicitly approved behavior. Planned functionality is not implemented functionality.

## Active-war performance

Apply these requirements proportionately to actual runtime behavior. The user disables non-war scripts during active wars; optimize scripts that execute during them aggressively, especially attack initiation, combat execution, hospital timing, and target selection. General-purpose scripts retain normal efficiency, correctness, and maintainability standards. Do not impose combat-specific requirements or arbitrary sub-millisecond budgets on unrelated scripts.

- Minimize input latency, startup overhead, recurring CPU work, allocations, rendering costs, and cumulative contention among enabled scripts. Keep critical manual action paths synchronous and minimal: no artificial delays, queued inputs, unnecessary asynchronous boundaries, or UI rendering before native action dispatch.
- Use narrowly scoped, verified DOM selectors and targeted lookups. Cache only when justified, handling stale references and React node replacement. Avoid unnecessary global scans, polling, broad observers, repeated state reconstruction, serialization, configuration parsing, storage access, and production logging.
- Restrict necessary observers to relevant subtrees and mutation types, prevent feedback loops, and disconnect them when no longer needed. Avoid unnecessary synchronous style or layout calculations, interleaved layout reads and writes, redundant DOM mutations, and cosmetic animations.
- Scope execution to relevant pages and lifecycle states; suspend unnecessary work when inactive or backgrounded. Schedule countdowns and recurring updates to actual requirements, accounting for timer drift, throttling, timestamp precision, and data freshness where relevant.
- Preserve native readiness checks, correctness, reliability, compatibility, and Torn compliance over theoretical performance gains. For combat assistance, require one fresh deliberate manual input per native action; reject synthetic and repeated key events, discard unavailable inputs, and fail closed on ambiguous state. Never automate combat, send direct combat requests, or bypass native availability.
- Measure relevant hot paths and recurring workload under representative browser conditions using monotonic timing and appropriate profiling. Distinguish userscript execution, native rendering, network/server latency, and human interaction; report sample sizes, median, and P95 where meaningful. Treat measurable regressions in latency-critical functionality as defects and do not claim improvements without evidence.

## Verification and delivery

- For each edited `.js`/`.user.js` file, run `node --check` when Node is available. Run focused existing tests for changed behavior; do not invent a test command or dependency when the repository has none.
- Inspect the complete affected diff and run `git diff --check` for tracked changes. Also inspect new untracked files, which `git diff` does not show.
- When practical, add a small focused regression test for meaningful logic changes. Clearly identify behavior that still needs real Tampermonkey or Torn PDA testing. Syntax checks alone do not establish runtime compatibility.
- Report concisely: files changed, behavior changed, validation run and outcomes, remaining risks, and any manual verification required. Do not paste entire scripts or large diffs by default.
- Greasy Fork synchronization is publication infrastructure requiring explicit user authorization. Once enabled, treat pushes to its tracked release branch as publication actions. Publish only validated, intentional releases with updated version metadata and changelogs. Do not push, publish, or alter release/update infrastructure without explicit user authorization.

## Local PowerShell evidence

When asking the user to run local PowerShell commands, use the checked-in `.chatgpt/powershell-helpers.ps1` functions `Invoke-CopyOutput` and `Invoke-NativeCommand` to display and copy command evidence. These helpers are for user-facing diagnostics, not required inside the application or Codex's own execution environment. If unavailable, say so rather than inventing their behavior.
