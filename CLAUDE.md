# Claude Code repository guide: AI-Conversation-Exporter

**Status:** Active independently maintained Chrome extension fork.

Start with [README.md](README.md) and [Knowledge Web.md](Knowledge%20Web.md). Use the Knowledge Web to find the smallest relevant authoritative file, then inspect its actual source, linked owners and verification evidence. Do not treat this onboarding file as a substitute for specifications or earlier conversation history.

## Task-specific context
- [RUNNING_NOTES.md](RUNNING_NOTES.md): Current maintenance notes.
- [extension/](extension/): Chrome extension implementation.

## Safety and continuity
- Respect upstream authorship and unresolved redistribution licensing. Verify ChatGPT and Claude export separately; never assume full message hydration without evidence.
- Search narrowly and inspect affected files before editing; preserve existing interfaces, provenance, tests, links and ownership.
- Verify the actual change, report untested claims explicitly, and distinguish committed code from published or activated behaviour.
- **Computing authorization:** For assigned work, freely use my computer or GitHub Actions on public repositories when execution is free. Never use paid computing or consume limited computing allowances without my explicit permission for that specific task. References: [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions), [GitHub-hosted runners](https://docs.github.com/en/actions/concepts/runners/github-hosted-runners), [Self-hosted runners](https://docs.github.com/en/actions/concepts/runners/self-hosted-runners). Check workflow triggers, `runs-on`, permissions and side effects; protect private files and secrets.
- Earlier ChatGPT conversations are not automatically available to Claude. Use tracked decisions, and request a focused handoff for unrecorded context. Never copy private repository content into a public repository.
