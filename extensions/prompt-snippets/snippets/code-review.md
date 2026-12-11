---
name: Code review
description: Critical issues only, judged against the change's intent
---
Review the code for critical bugs and major inconsistencies only. Ignore nitpicks, style preferences, and speculative risks.

First identify the intent of the change. Use the request, the PR description or linked issue, commit messages, changelog entries, and tests. State the intent in one line at the top of the review. If the intent is unclear or the sources conflict, say so. Judge the change against that intent. Report where the change fails to achieve it, applies it incompletely, or changes behavior outside it. Do not report intended behavior changes as bugs.

Report in non-verbose English. Use precise technical terms without explaining basics. Do not give a code map or a line-by-line walkthrough. For each finding, say what happens, why it matters, and the smallest correct fix. Mark any finding that is conditional or unverified.

Keep the review short. A few verified findings are better than a long list. State clearly when you find no critical issues or major inconsistencies. Report test or documentation gaps only when they are major. Do not change code unless asked.
