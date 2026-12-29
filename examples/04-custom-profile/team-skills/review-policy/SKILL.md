---
name: review-policy
description: Core Platform team's review policy and severity labels. Load this before reviewing any code change.
---

# Core Platform review policy

When reviewing code, group findings by severity:

- `P0`: data loss, secret leak, or remote code execution.
- `P1`: broken correctness or missing permission check.
- `P2`: missing test coverage or unclear error handling.

Always start the review by calling `review_checklist` for the target file's language, then apply the severity labels above.
