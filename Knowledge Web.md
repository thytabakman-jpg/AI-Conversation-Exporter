# AI-Conversation-Exporter Knowledge Web

**Scope:** Lightweight navigation for this repository's current `main` tree. **Status:** Active independently maintained Chrome extension fork. This is not a generated dependency graph, scientific certification, or a second authority.

## Navigation by task

**Learning objective:** find the authoritative implementation, understand its inputs and outputs, and verify a change without confusing historical notes with current behaviour.

1. **Install or export:** use [README.md](README.md), then confirm current site permissions and script loading in [extension/manifest.json](extension/manifest.json).
2. **Inspect platform capture:** ChatGPT → [extension/chatgpt.js](extension/chatgpt.js); Claude → [extension/claude.js](extension/claude.js); Gemini/Grok/Perplexity/DeepSeek → [extension/dom-platforms.js](extension/dom-platforms.js); Google Meet captions → [extension/meet.js](extension/meet.js).
3. **Trace common behaviour:** [extension/shared.js](extension/shared.js) supplies shared extraction and rendering helpers. [extension/background.js](extension/background.js) coordinates downloads, and [extension/offscreen.js](extension/offscreen.js) owns temporary Blob URLs.
4. **Trace the user interface:** [extension/popup.html](extension/popup.html), [extension/popup.js](extension/popup.js), and [extension/popup.css](extension/popup.css).
5. **Verify a change:** run `node tests/export.test.js`, inspect the relevant scenario names in [tests/export.test.js](tests/export.test.js), and separately report browser-only behaviour not covered by synthetic tests.
6. **Investigate history:** [RUNNING_NOTES.md](RUNNING_NOTES.md) records past observations and maintenance; historical sections are not a substitute for current source.

**Check your understanding:** can you name the owning source, any consumer, the test evidence, and the unverified browser behaviour? If not, follow the relevant link before changing code.

## Find the owning source

| Start here | Responsibility |
| --- | --- |
| [README.md](README.md) | Install, export formats, provenance and licence boundaries |
| [RUNNING_NOTES.md](RUNNING_NOTES.md) | Current maintenance notes |
| [extension/](extension/) | Chrome extension implementation |

## Cross-repository authority
- [Research-System](https://github.com/thytabakman-jpg/Research-System) is the approved current research destination for its admitted files; [Reaserch](https://github.com/thytabakman-jpg/Reaserch) retains historical material and unmatched responsibilities.
- [Limits-of-Justification](https://github.com/thytabakman-jpg/Limits-of-Justification) owns its admitted philosophy and Is–Ought research, including relocated Authority and Truth.
- [Take-5](https://github.com/thytabakman-jpg/Take-5) remains the working ICC implementation pending verified, authorized cutover; [ICC-System](https://github.com/thytabakman-jpg/ICC-System) is a separate destination and also contains the Study Guide on its designated source branch.
- [Personal-Tools](https://github.com/thytabakman-jpg/Personal-Tools/blob/main/Documentation/Knowledge%20Web.md) has its own portable-tools Knowledge Web and Drawing Library instructions. These are cross-links, not imported authority.

## Change impact and evidence
Identify **task → source owner → consumers/references → verification**. Distinguish navigation, runtime, specification, verification and historical provenance links. Read actual source and test results before claiming behaviour. Respect upstream authorship and unresolved redistribution licensing. Verify ChatGPT and Claude export separately; never assume full message hydration without evidence.

## Limits
This index does not assert exhaustive file coverage or validated dependency closure. Resolve the current branch and current governing files at use time. For historical or retired projects, a new navigation file does not reactivate the project.
