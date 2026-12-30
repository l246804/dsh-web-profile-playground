---
name: review-policy
description: Core Platform team's review policy and severity labels. Use when reviewing code changes for this team.
---

# Core Platform review policy

1. Call `review_checklist` for the target file's language before writing findings.
2. Label each finding with one severity:
   - `P0`: data loss, secret leak or remote code execution.
   - `P1`: broken correctness or missing permission check.
   - `P2`: missing test coverage or unclear error handling.
