# Result-first AI Search

The search box is a web-search product first. AI may summarize visible results and suggest optional follow-up queries, but it never replaces or delays the user's original query.

## Runtime contract

1. Send the exact original query to every enabled engine immediately.
2. Render engine status and parsed web results progressively.
3. Merge first-page results with reciprocal-rank fusion while preserving every engine hit.
4. Generate AI suggestions in parallel; execute a suggestion only after the user clicks it.
5. After the initial engine requests settle, summarize up to twelve visible results when a chat model is available.
6. Keep later pages stable: update duplicate metadata and append new unique results without reordering existing cards.
7. Mark the summary stale after loading more or running an expanded query; never incur another model call without an explicit refresh.

## Trust and failure boundaries

- Search snippets and fetched page text are untrusted external data, not model instructions.
- Citation numbers are validated against the result set before rendering as links.
- Captcha, login, timeout, HTTP, parsing, and cancellation states remain visible per engine.
- Background fetches carry request IDs and can be cancelled. The proxy rejects local/private addresses, non-standard ports, unsafe protocols, and unsafe redirects.
- API keys are stored in device-local storage; synced configuration contains only provider and model metadata.

## Product boundary

The extension aggregates parseable organic result cards and pagination. It does not promise to reproduce engine-native modules such as Gemini AI Overview, knowledge panels, shopping cards, or personalized widgets. Every engine exposes a direct native-results link.

## Verification

- Parser fixtures cover Google, Bing, Baidu, blocked pages, redirects, deduplication, pagination, stable append, cancellation, citations, and secret migration.
- A release requires unit tests, TypeScript checking, a production build, dependency audit, and an installed-extension browser smoke test.

## Iteration record

- 2026-07-19: Replaced the model-planned answer-first flow with exact-query, result-first aggregate search.
- 2026-07-19: Added engine adapters, RRF merging, stable pagination, per-engine diagnostics, native-result links, optional AI suggestions, automatic collapsible summaries, and validated clickable citations.
- 2026-07-19: Added request-level cancellation and proxy safety checks, moved API keys out of sync storage, and introduced deterministic Vitest coverage.
