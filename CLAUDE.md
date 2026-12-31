# Claude Code repository guide: AI-Conversation-Exporter

**Status:** Active independently maintained Chrome extension fork.

Start with [README.md](README.md) and [Knowledge Web.md](Knowledge%20Web.md). Use the Knowledge Web to find the smallest relevant authoritative file, then inspect its actual source, linked owners and verification evidence. Do not treat this onboarding file as a substitute for specifications or earlier conversation history.

## Contextual navigation rule

Link each actionable reference to an existing source file, procedure, test, owner, or evidence register directly where it appears. Prefer the exact canonical file or section anchor, even if a link repeats. Keep governing rules in their existing owner files rather than copying them here. Verify local links and preserve repository-specific authority, privacy, and execution restrictions.

## Agent workflow

1. Identify the user's requested behaviour and the specific platform or output format.
2. Use the [Knowledge Web](Knowledge%20Web.md) to locate the owner; confirm against [extension/manifest.json](extension/manifest.json) and actual source.
3. Separate current implementation from historical notes in [RUNNING_NOTES.md](RUNNING_NOTES.md).
4. Preserve unrelated behaviours, security restrictions and the original project's attribution.
5. Run `node tests/export.test.js` when JavaScript, manifest or tests change; report any unavailable browser verification explicitly.
6. State what was changed, committed, tested and still unverified as separate facts.

**Self-check:** Can another AI trace each claim to source or a named test without relying on this guide as evidence? If not, add the missing link or qualification.

## Task-specific context
- [RUNNING_NOTES.md](RUNNING_NOTES.md): Current maintenance notes.
- [extension/](extension/): Chrome extension implementation.

## Safety and continuity
- Respect upstream authorship and unresolved redistribution licensing. Verify ChatGPT and Claude export separately; never assume full message hydration without evidence.
- Search narrowly and inspect affected files before editing; preserve existing interfaces, provenance, tests, links and ownership.
- Verify the actual change, report untested claims explicitly, and distinguish committed code from published or activated behaviour.
- **Computing authorization:** For assigned work, freely use my computer or GitHub Actions on public repositories when execution is free. Never use paid computing or consume limited computing allowances without my explicit permission for that specific task. References: [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions), [GitHub-hosted runners](https://docs.github.com/en/actions/concepts/runners/github-hosted-runners), [Self-hosted runners](https://docs.github.com/en/actions/concepts/runners/self-hosted-runners). Check workflow triggers, `runs-on`, permissions and side effects; protect private files and secrets.
- Earlier ChatGPT conversations are not automatically available to Claude. Use tracked decisions, and request a focused handoff for unrecorded context. Never copy private repository content into a public repository.
