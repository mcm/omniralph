---
---

Delegating a triaged work item to Om, in Linear or with Omniralph's start-work button, now starts its run even when the triage session was never archived. Linear reuses that open session and sends only the issue's delegate change, which Om now acts on (`@omniralph/web` and `@omniralph/tracker`, which are private). No published package changes.
