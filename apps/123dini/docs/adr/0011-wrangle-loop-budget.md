# 0011. A wrangle's loop budget: a fixed count now, a worker later

Status: accepted, 2026-12-08. Issue #23; the worker is built in stage 6 (#29).

## Context

A snippet can loop forever. The snippet layer counts loop iterations across a whole run and stops it at a limit (100 million by default, `RunOptions.loopLimit`). Cooks run on the main thread, so the wrangle passes a lower 10 million to keep the page from freezing for long. The options were: keep a fixed interactive budget, check elapsed time instead of counting, or run cooks off the main thread.

## Decision

- **Cooks move to a Web Worker** (stage 6). There a long snippet no longer freezes the page, a newer cook request can replace one under way, and the wrangle can use the snippet layer's default limit.
- **Until then, the fixed 10 million stays.** A count is deterministic: the same snippet stops at the same place on every machine, which an elapsed-time check would not give, and tests can rely on it.
- Elapsed time is not used as the budget.

## Consequences

- Nothing changes in code now. Stage 6 raises the wrangle's limit when the cook leaves the main thread, and updates this ADR's status.
- A snippet that needs more than 10 million iterations fails with the loop-limit problem until stage 6.
