# Engineering playbook

Researched 2026-12-06. These techniques are options, not additional policy; select them according to the actual runtime and repository requirements. Read only the sections relevant to the change.

## DOM discovery and replacement

Start from a verified route-specific root and query the smallest stable subtree. Prefer an initial lookup plus targeted observation of its parent if the root arrives asynchronously. A cached element can remain connected yet belong to an old view: check both `isConnected` and current root/identity before reuse. On React replacement, discard row and child references and rediscover from the new root; do not attach listeners to each render without removing old ones. Cache immutable selectors or configuration decisions, not mutable native readiness.

```js
function currentRow(root, cached, id) {
  if (cached?.isConnected && root.contains(cached) && cached.dataset.id === id) return cached;
  return [...root.querySelectorAll('[data-id]')].find(row => row.dataset.id === id) ?? null;
}
```

This illustrative lookup avoids selector interpolation; use a verified direct selector or map if profiling justifies it. Never assume a cached node is current just because it exists. For measured layout thrashing, group necessary geometry reads before writes, and skip DOM writes when the value is unchanged. Large selectors, repeated full-document scans, layout reads after writes, and rebuilding unchanged markup increase work without guaranteeing freshness. See [layout](https://web.dev/articles/avoid-large-complex-layouts-and-layout-thrashing) and [resource loading](https://web.dev/learn/performance/optimize-resource-loading).

## Observers, polling and time

Use an observer when relevant changes appear as DOM mutations; observe the smallest stable owner with the needed `childList` or filtered attributes. Process relevant records, avoid reacting to your own writes, and disconnect on teardown. Observation does not detect elapsed time or remote changes. Use a timer when time or remote freshness requires it, with a cadence derived from user-visible precision and API limits; avoid overlapping asynchronous intervals. A recursive timeout scheduled after completion can avoid overlap but changes cadence and must not violate freshness requirements. Background throttling and visibility changes can delay callbacks; on resume refresh if required. Calculate remaining time from an absolute timestamp, not a counter decremented per tick. See [observe](https://developer.mozilla.org/en-US/docs/Web/API/MutationObserver/observe), [timers](https://developer.mozilla.org/en-US/docs/Web/API/Window/setInterval), and [visibility](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API).

## Lifecycle and asynchronous races

Assign each mounted view ownership of its listeners, observer, timers and requests. Teardown must be idempotent and invalidate outstanding work even if a transport cannot abort. Abort reduces wasted work but is not sufficient: a promise may already have resolved, or a manager API may not support cancellation. Check a generation and target identity immediately before applying results:

```js
let generation = 0;
function beginView() { return ++generation; }
function endView() { ++generation; } // also disconnect, clear and abort owned resources
async function refresh(view, root, load) {
  const data = await load();
  if (view !== generation || !root.isConnected) return;
  render(root, data);
}
```

Capture the generation when starting the view, and use a separate request sequence or server timestamp if two requests within the same view can finish out of order. Check identity again when applying to recycled rows. Handle rejection and cancellation explicitly. Do not rely on an `active` flag alone if an old request can finish after a new mount.

## Requests, caches and freshness

Deduplicate equivalent in-flight reads by a key including endpoint, parameters and relevant account/context; remove the entry in `finally`, including on failure. Share the result only where callers have compatible cancellation and freshness needs. Bound concurrency when a fan-out could overwhelm the service, and reject older responses using a request sequence or verified server timestamp. Set timeouts using capabilities actually supported by the transport; `fetch` resolves on HTTP errors, so check `response.ok`. Retry only appropriate transient failures with bounded backoff and rate-limit awareness; do not retry permanent authorization errors indefinitely. Preserve unknown/error states instead of fabricating valid zero values. Validate endpoint, units and response shape against current evidence. See [fetch](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch).

Cache configuration outside hot paths only with an invalidation path for settings changes and cross-context updates. Web Storage is synchronous; IndexedDB is asynchronous and adds transactional and lifecycle complexity. Neither is automatically preferable; avoid storage reads and serialization on a critical input path. [Web Storage](https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API), [IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API).

## Main thread and interoperability

Profile representative startup and recurring work before changing algorithms. Reduce unnecessary allocations, scans, parsing and writes when they account for measured work; yield or split only noncritical work where freshness and order remain correct. Scheduling work later does not remove it, and deferring manual dispatch changes behavior. [Long tasks](https://web.dev/articles/optimize-long-tasks), [INP](https://web.dev/articles/optimize-inp).

For shared DOM or events, record each producer, consumer, units, missing value, update trigger and cleanup owner. Preserve handshakes for sorting/filtering and avoid removing another script's nodes or attributes. Test both initialization orders and replacement; asynchronous attributes may arrive after the initial render. Avoid observer feedback loops and competing reorders. A DOM marker may signal sort ownership rather than general filtering; inspect the actual producer before interpreting it.

## Security and platform boundaries

Treat API and page content as untrusted: validate type, range and units, use `textContent` for text and construct links only after validating their destination. Do not log keys, store captured private payloads in fixtures, or send credentials to unapproved services. Preserve existing grant, origin and storage contracts; request only needed permissions. Feature-detect manager/PDA APIs and test their different callbacks, storage, navigation and cancellation semantics on the intended runtime. The [Tampermonkey documentation](https://www.tampermonkey.net/documentation.php) exposed limited content during research; consult it and verify behavior in the manager. See [PDA userscripts](https://github.com/Manuito83/torn-pda/blob/master/userscripts/README.md), [Torn rules](https://www.torn.com/rules.php), [OWASP JavaScript](https://cheatsheetseries.owasp.org/cheatsheets/JavaScript_and_TypeScript_Security_Cheat_Sheet.html), [REST](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html), and [HTML5](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html).

## Skill format sources

[Codex skills](https://developers.openai.com/codex/skills), [Agent Skills specification](https://agentskills.io/specification), [maintenance example](https://developers.openai.com/blog/skills-agents-sdk), and [skill evaluations](https://developers.openai.com/blog/eval-skills). Format validation does not demonstrate activation or effectiveness.
