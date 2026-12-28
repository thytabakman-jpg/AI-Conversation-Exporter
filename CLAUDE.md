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
- Runner options: use suitable local checks or a verified self-hosted runner, including the owner's computer when available. Standard GitHub-hosted runners in public repositories are free for Actions compute; private hosted runners draw from included usage and may incur charges, while larger runners and storage may cost extra. GitHub-hosted runner minutes require explicit permission for the specific task. Before a push, pull request or dispatch, inspect workflow triggers, `runs-on`, permissions, side effects and applicable costs. For an authorized manual run, open Actions, select a workflow with `workflow_dispatch`, choose the branch and inputs, run it, then inspect the actual job and logs. Do not expose private files or secrets to public repositories. See https://docs.github.com/en/actions/concepts/billing-and-usage and https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow.
- Earlier ChatGPT conversations are not automatically available to Claude. Use tracked decisions, and request a focused handoff for unrecorded context. Never copy private repository content into a public repository.
