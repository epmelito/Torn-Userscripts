# Torn Userscripts: Codex guidance

## Purpose and authority

Maintain Torn City userscripts intended for public redistribution. Repository placement follows intended redistribution and verified rights, not authorship alone; do not publicly distribute third-party material without the necessary rights and authorization. Prioritize small, reliable fixes and practical user-facing functionality over new architecture or process.

The user's current request defines the task. Existing source, metadata, and observable behavior define the implementation baseline. Read only the affected files and directly relevant tests or documentation; do not use old handoffs as proof of current behavior. Flag material conflicts or unknowns instead of guessing.

## Working approach

### Skill selection

Invoke the following skills for the responsibilities actually in scope; combine them when a task spans responsibilities. A design, implementation or review does not itself imply a separate verification or compliance review, but invoke verification when performing those checks. Skill guidance supplements this file and does not override repository requirements, approved user decisions or the task scope.

- [$userscript-engineering](.agents/skills/userscript-engineering/SKILL.md): designing, implementing or reviewing userscript functionality, architecture or runtime behavior.
- [$userscript-verification](.agents/skills/userscript-verification/SKILL.md): functional verification, regression testing, compatibility testing or performance assessment.
- [$userscript-ui](.agents/skills/userscript-ui/SKILL.md): designing, implementing or reviewing user-facing interfaces, interaction flows or analytical presentation.
- [$frontend-design](.agents/skills/frontend-design/SKILL.md): designing a new interface or materially redesigning an existing one; not routine implementation of an approved visual direction.
- [$web-design-guidelines](.agents/skills/web-design-guidelines/SKILL.md): explicit compliance review of implemented UI against accessibility, usability and interface standards; read its pinned local rules for that review.

| Task | Skills for the described work |
| --- | --- |
| Calculation correction with functional checks | userscript-engineering, userscript-verification |
| Persistence implementation with functional checks | userscript-engineering, userscript-verification |
| New interface design | userscript-engineering, userscript-ui, frontend-design |
| Implement approved interface with functional checks | userscript-engineering, userscript-ui, userscript-verification |
| Explicit implemented UI compliance review | userscript-engineering, userscript-ui, web-design-guidelines; userscript-verification if testing behavior or compatibility |
| Combat performance investigation | userscript-engineering, userscript-verification |
| Minor UI copy or styling change with functional checks | userscript-engineering, userscript-ui, userscript-verification |
| Documentation-only maintenance | None of these unless the task separately includes their responsibilities |

Examples assume the stated scope; add or omit skills as actual responsibilities change. If scope materially changes, reassess selection and report the change. Load reference documents only under their stated conditions, not recursively. [UI standards](docs/ui-standards.md) own visual specifications; [performance standards](docs/performance-standards.md) own performance classifications and acceptance. [External design provenance](.agents/skills/EXTERNAL-DESIGN.md) records licensing and limits.


Read and apply `docs/performance-standards.md` before implementing, reviewing or testing performance-sensitive functionality.

Minimize token consumption through focused context retrieval, bounded implementation scope, and concise reporting. Avoid repeated instructions, unnecessary file reads, broad searches, and verbose successful-test output without compromising correctness or required evidence.

- Work directly in the verified local checkout in VS Code. The VS Code workspace contains separate public and private userscript repositories; discover their roots from the local workspace configuration. Authorized shared maintenance may cover both repositories in one work package; scope feature development to its intended repository. Independently verify each repository's root, origin, branch, working tree, and applicable instructions before editing, and run Git operations and validation separately in each. Preserve unrelated changes and never transfer or expose private code or contents through the public repository.
- Apply Occam's razor: prefer the smallest complete, correct, robust, and maintainable solution, standalone vanilla JavaScript, and existing simple patterns. Additional complexity, including frameworks, bundlers, dependencies, shared abstractions, optimization complexity, or restructuring, requires demonstrated justification. TypeScript and isolated build tooling are approved for Stock Market Monitor for analytical complexity and runtime portability; vanilla JavaScript remains the default.
- Organize each userscript family under `scripts/<feature>/`, with platform-specific deliverables, `CHANGELOG.md`, and `INFO.md` in `web/` and `pda/`. Place automated tests, test fixtures and test-specific utilities under the feature's `tests/` directory. Larger features separate implementation modules, platform deliverables and documentation. Follow these conventions for new development; structural changes must update affected references and test commands.
- Preserve existing features, layout, configuration, persisted state, and public interfaces unless the task explicitly changes them. Do not silently fix unrelated issues.
- Investigate relevant code and reproduce or explain defects before changing behavior. Prefer verified runtime evidence; request targeted DevTools evidence when source and fixtures are insufficient. Keep diagnostics within Torn's rules and follow existing naming and formatting conventions. Apply the verification skill and performance standard to scale evidence to risk.
- Routine tasks need no GitHub issue, feature branch, pull request, or extra governance file. For substantial applications, use issues for coherent, independently verifiable work packages; an issue may contain multiple implementation slices and pull requests remain optional. Use the current authorized branch. GitHub issue and pull request mutations are user executed through PowerShell and GitHub CLI. Do not commit, push, tag, or publish unless requested.
- This root `AGENTS.md` is the sole agent instruction file in this repository. Put feature-specific requirements in the relevant specification or README.
- Complete authorized inspection, editing, and focused validation without asking for approval at every step. Stop for a material design choice, destructive operation, external publication, or missing access.

## Userscript and compatibility contracts

Read `docs/ui-standards.md` when designing or modifying relevant UI; it is the authoritative palette and design specification for custom userscripts.

- Maintain equivalent core functionality across Web/Tampermonkey and Torn PDA while respecting their different APIs, storage, lifecycle, navigation, and UI constraints. Inspect the counterpart edition when changing shared behavior, update both where appropriate, and report intentional differences.
- Keep every published script installable as a readable, standalone `.user.js` userscript. Do not introduce minification, obfuscation, remote code loaders, or a build pipeline without an approved reason.
- Preserve platform-specific `@name`, `@namespace`, `@match`/`@include`, `@grant`, `@connect`, and update-related metadata needed for installation, permissions, storage, and compatibility unless a change is necessary and understood. Keep `@description` identical across Web and PDA unless genuine platform functionality warrants a difference. Use consistent product terminology across metadata, `INFO.md`, and shared changelog entries. Do not redirect Greasy Fork updates to development sources.
- Owner-authored code is all rights reserved by default. Preserve applicable third-party licenses, copyright notices, and attribution; do not remove or relicense third-party material without verified authority. Original scripts use `major.minor.patch` for each edition; increment versions for releases that change published code, not unfinished local experiments. For third-party derivatives, normalize ordinary numeric upstream versions of one to three components to three components by zero-padding, then append `-likidy.N` (for example, upstream `2.3` becomes `2.3.0-likidy.1`). Preserve the exact upstream version verbatim in `UPSTREAM.md` and source comments. Increment `N` for each intentional release; reset it to `1` only when integrating a strictly newer normalized upstream version. Assess nonstandard upstream versions individually. Do not retroactively renumber existing releases. Version numbering does not isolate updates; verify manager compatibility before relying on automatic distribution. Public derivatives need distinct identities, preserved attribution and licenses, and their own approved publication and update sources; review and integrate upstream changes deliberately.
- Equivalent shared feature releases of original scripts use matching `major.minor` versions, normally with patch `0`. Platform-specific bug fixes increment only the affected edition's patch; the next shared feature release realigns both at the next appropriate shared version. Alignment must reflect functional parity: inspect actual functionality and published versions before initial alignment, never downgrade a published version, and never bump solely for cosmetic alignment.
- Every platform edition must contain its own `CHANGELOG.md` and `INFO.md`. Preserve changelog history; baseline a missing changelog at the current `@version` without inventing earlier entries. Record meaningful user-facing changes newest first and update each affected changelog whenever its release version changes.
- Treat each edition's `INFO.md` as the source of truth for its Greasy Fork Additional Info when published there. Keep shared Web/PDA descriptions aligned, allowing genuine platform differences. Development editions use an accurate, minimal placeholder until a verified feature description is approved. Update descriptions when a release changes functionality, installation, compatibility, or other documented behavior; keep them concise and do not advertise unimplemented or unverified features.
- Preserve existing API key, permissions, and storage integration. Do not embed real keys, tokens, player secrets, or captured private API payloads in source, tests, logs, or commits. Never send them to an unapproved service.
- Verify Torn API endpoints, response fields, time units, cooldown logic, and missing/error states against current contracts or evidence. Do not silently turn unknown data into a valid value.
- For UI changes, handle Torn's dynamic navigation and rerenders without duplicate elements, event handlers, observers, or uncontrolled polling. Keep overlays small, readable, and consistent with the affected script's existing design.
- Avoid automatic gameplay actions or behavior that may violate Torn's scripting rules. Raise the concern before implementing a questionable interaction; do not reinterpret an advisory feature as permission to perform gameplay actions automatically.
- Preserve user-requested UI cleanup and explicitly approved behavior. Planned functionality is not implemented functionality.

## Active-war performance

Apply `docs/performance-standards.md` to the actual execution paths. The user disables non-war scripts during active wars; do not impose combat-specific requirements or arbitrary sub-millisecond budgets on unrelated scripts.

For combat assistance, require one fresh deliberate manual input per native action; reject synthetic and repeated key events, discard unavailable inputs, and fail closed on ambiguous state. Never automate combat, send direct combat requests, or bypass native availability.

## Verification and delivery

Select the minimum checks that satisfy applicable requirements and resolve material risks; stop when sufficient evidence exists. Avoid redundant tests, exhaustive matrices and repeated benchmarks without concrete justification. Follow `docs/performance-standards.md` for mandatory performance verification.

- For each edited `.js`/`.user.js` file, run `node --check` when Node is available. Run focused existing tests for changed behavior; do not invent a test command or dependency when the repository has none.
- Inspect the complete affected diff and run `git diff --check` for tracked changes. Also inspect new untracked files, which `git diff` does not show.
- When practical, add a small focused regression test for meaningful logic changes. Clearly identify behavior that still needs real Tampermonkey or Torn PDA testing. Syntax checks alone do not establish runtime compatibility.
- Report concisely: files changed, behavior changed, validation run and outcomes, remaining risks, and any manual verification required. Do not paste entire scripts or large diffs by default.
- Greasy Fork synchronization is publication infrastructure requiring explicit user authorization. Once enabled, treat pushes to its tracked release branch as publication actions. Publish only validated, intentional releases with updated version metadata and changelogs. Do not push, publish, or alter release/update infrastructure without explicit user authorization.

## Local PowerShell evidence

When asking the user to run local PowerShell commands, use the checked-in `.chatgpt/powershell-helpers.ps1` functions `Invoke-CopyOutput` and `Invoke-NativeCommand` to display and copy command evidence. These helpers are for user-facing diagnostics, not required inside the application or Codex's own execution environment. If unavailable, say so rather than inventing their behavior.
