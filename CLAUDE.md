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
- Never consume GitHub-hosted Actions runner minutes without explicit task-specific permission. Inspect workflow triggers before GitHub writes; use approved local or verified self-hosted execution when appropriate.
- Earlier ChatGPT conversations are not automatically available to Claude. Use tracked decisions, and request a focused handoff for unrecorded context. Never copy private repository content into a public repository.
