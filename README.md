# AI Conversation Exporter

**An independently maintained fork of [ChatGPT & Claude Conversation Exporter](https://github.com/maks-bond/chatgpt-conversation-exporter), originally created by [Maksym Bondarenko (@maks-bond)](https://github.com/maks-bond).** The original project and its six upstream commits provide the working foundation for this fork; the subsequent changes are repairs, reliability improvements, architectural refinement and a local conversation-transfer feature.

## Acknowledgements and provenance

Thank you to Maksym Bondarenko for creating and maintaining the original exporter, including its ChatGPT and Claude adapters, metadata and DOM extraction strategies, export formats, timestamp support and standalone console fallback. This project builds on his work rather than claiming its original authorship.

- [Original repository](https://github.com/maks-bond/chatgpt-conversation-exporter)
- [Original developer's GitHub profile](https://github.com/maks-bond)
- [Upstream commit history](https://github.com/maks-bond/chatgpt-conversation-exporter/commits/main/)
- [Upstream baseline (v1.4.0)](https://github.com/maks-bond/chatgpt-conversation-exporter/commit/318ffbfea8e62aafb7e7c69c1a8f20c7d839d9e6)
- The upstream Claude-support commit also credits Claude Opus 5.5 as a co-author; acknowledgement to [Anthropic](https://www.anthropic.com/) for that recorded AI assistance.
- Fork maintenance: [@thytabakman-jpg](https://github.com/thytabakman-jpg), with [ChatGPT](https://chatgpt.com/) assistance and the [Take-5](https://github.com/thytabakman-jpg/Take-5) improvement methodology. This does not imply certified native Take-5 execution.
- Technical reference: Google's [Chrome Extensions documentation](https://developer.chrome.com/docs/extensions/) for Manifest V3 and browser APIs; ChatGPT by [OpenAI](https://openai.com/) and [Claude](https://claude.ai/) by Anthropic are supported platforms, not sponsors or endorsers of this fork.

The upstream history, authorship and co-author attribution remain intact in Git. This fork is independently maintained and is not affiliated with or endorsed by the original developer, OpenAI, Anthropic or Google.

**Licensing:** The upstream repository had no explicit software licence at the verified baseline or at this review. Attribution and GitHub's fork relationship do not constitute a general licence to modify or redistribute the software outside GitHub. No MIT licence or other licence grant is asserted by this fork; obtain permission or an applicable licence from the relevant rights holders before external redistribution.

A local-only Chrome extension that exports the conversation currently open on
`chatgpt.com`, `claude.ai`, `gemini.google.com`, `grok.com`,
`perplexity.ai`, or `chat.deepseek.com`. It supports Markdown, JSON, plain text,
a local transfer package, per-message timestamps where available, clipboard
output, and DevTools console output. ChatGPT and Claude use their existing
conversation-data adapters. Gemini, Grok, Perplexity, and DeepSeek attempt experimental structured-history retrieval with DOM fallback. Their structured endpoints have not been qualified against live browser sessions, and completeness remains unverified.

## Quick orientation

**Goal:** capture the current conversation locally, export it in a usable format, and distinguish confirmed messages from missing or unverified content.

| If you want to… | Start here | Verify by… |
| --- | --- | --- |
| Install and export | [Install](#install) and [Use](#use) | Check the downloaded file and warnings |
| Understand supported content | [What is exported](#what-is-exported) and [Limitations](#limitations) | Compare selected messages with the open conversation |
| Investigate a failure | [Troubleshooting](#troubleshooting) | Reproduce the case and inspect diagnostics |
| Change implementation | [Knowledge Web](Knowledge%20Web.md) | Inspect owning source and run `node tests/export.test.js` |
| Understand past decisions | [Running Notes](RUNNING_NOTES.md) | Reconcile dated observations with current source |

**Important distinction:** a successful download is not proof that every server-side message was captured. Read completeness warnings before relying on an archive.

## Install

1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select the `extension` directory inside the extracted repository (the folder containing `manifest.json`). Do not select the repository root or the ZIP itself.
5. Reload any supported service tab that was already open.

## Use

1. Open a conversation on ChatGPT, Claude, Gemini, Grok, Perplexity, or DeepSeek.
2. Click the extension toolbar icon.
3. Keep **Load every virtualized message** checked to request the selected conversation path; review warnings.
4. Keep **Include message dates when available** checked to enrich messages
   with their server creation times.
5. Select Markdown, JSON, plain text, or Transfer package.
6. Click **Download**. This is the recommended action for large conversations.

For complete exports, the extension first reads ChatGPT's conversation metadata
for the selected conversation path. This avoids losing old messages when the
page only keeps a small virtualized subset mounted in the DOM. If metadata is
unavailable, it falls back to scrolling the page to hydrate visible turn shells;
keep the tab open and do not manually scroll until it finishes.

### Claude

On `claude.ai` the extension reads the conversation from Claude's own
conversation API (the same one the web app uses, authenticated by your existing
cookies). The exporter attempts to recover the selected branch and server timestamps without relying on mounted transcript rows; completeness is not guaranteed. Only
visible text is exported: thinking, tool calls, and tool results are skipped;
attached files appear as `[Attachment: name]`.

If that request fails, it falls back to the DOM: it scrolls to the top until no
earlier messages load, then sweeps down the virtualized transcript, capturing
each row as it mounts. In that mode timestamps are only available for messages
whose action bar rendered a date, and rows that never mounted are reported as
missing.

**Copy** uses the clipboard and is convenient for smaller conversations.
**Console** writes the resulting string to the DevTools console for the ChatGPT
tab. Chrome may display content-script logs under an extension execution
context.

### Gemini, Grok, Perplexity and DeepSeek

These adapters attempt experimental structured-history retrieval on full exports.
When the endpoint or schema cannot be validated, the exporter falls back to
rendered DOM collection. Gemini uses a page-world bridge to keep session
parameters in the page. Neither synthetic tests nor a successful download
prove that the complete server-side history was captured. Review warnings.

## Standalone fallback

If you do not want to install the extension, open DevTools on the conversation,
open the Console, paste the complete contents of [standalone-console.js](standalone-console.js), and
press Enter. It downloads a simpler Markdown transcript. The extension provides
better Markdown preservation and diagnostics.

## What is exported

- User and assistant message text
- Headings, lists, quotes, code blocks, tables, links, and inline formatting in
  assistant responses
- Turn IDs, message IDs, model names, and attachment labels in JSON
- Message creation times displayed in the browser's local time zone with explicit UTC offset; JSON also retains the legacy Pacific field
- Image filenames/alt text, but not private or expiring image URLs

It does not export account data, bootstrap scripts, cookies, access tokens,
message action buttons, the composer, sidebar content, hidden context records,
or reasoning/thought metadata.

Complete export and timestamp enrichment make a local request to the current
conversation's ChatGPT metadata endpoint. If that endpoint requires
authentication, the extension obtains a short-lived session token in memory for
that request only. It is never logged, persisted, or included in the export.
If metadata is unavailable, the extension falls back to the DOM export path.

Markdown and text display the browser's local time zone. JSON retains UTC `createdAt`, `createdAtLocal`, and the legacy `createdAtPacific`. Unavailable values remain `null`.

## Limitations

- ChatGPT's DOM is not a public API and may change.
- Gemini, Grok, Perplexity, and DeepSeek use experimental structured retrieval with DOM fallback; their server-side completeness remains unverified and site changes may break extraction.
- Complete message export and timestamps rely on an undocumented ChatGPT
  metadata endpoint. If that endpoint changes, the extension falls back to DOM
  extraction, which may only include currently mounted messages.
- Branch alternatives that are not selected in the visible conversation are
  not exported.
- Generated widgets, canvases, and rich app results may degrade to visible text.
- Known missing turns, unsupported content, attachment-only labels and uncertain DOM completeness are reported in all export formats. Selected-path validation cannot certify every rich result or server-side message.
- Download starts a background job without opening a second extension window. Keep the original conversation tab open until collection finishes; the toolbar popup may be closed. Reopen it to see status or cancel. Chrome's own download settings determine whether it asks where to save. Copy and Console still use the toolbar popup.

## Privacy and security

All parsing occurs locally in the current tab. There are no analytics or third-party services. Metadata requests are restricted to the current supported origin, reject redirects, and have a timeout.

Do not share full ChatGPT page source. It can contain your email address, account
identifiers, session tokens, access tokens, location data, and private chat text.
If page source containing tokens was shared, sign out of ChatGPT on all devices
to invalidate the session before continuing.

## Troubleshooting

- **No conversation found:** Make sure a conversation, rather than the new-chat
  page, is open.
- **Reload after installing:** A statically declared content script is added to
  tabs only after they load.
- **Incomplete text output:** Reload the extension in `chrome://extensions`,
  refresh the ChatGPT tab, and run the export with **Load every virtualized
  message** checked. Inspect the reported export source and warnings.
- **Selector changes:** See [RUNNING_NOTES.md](RUNNING_NOTES.md) for the selector strategy.

Chrome extension structure follows the official Manifest V3 content-script and
downloads API documentation:

- https://developer.chrome.com/docs/extensions/reference/manifest/content-scripts
- https://developer.chrome.com/docs/extensions/reference/api/downloads

## Regression tests

Run `node tests/export.test.js` using Node.js 20 or newer from the repository root. The synthetic tests cover selected paths, missing data, whitespace, attachment notices, output formats, cancellation, and standalone ordering. They do not access any real conversation, account or network. The suite has expanded beyond its original 61 checks, including privacy filtering, attachment payload exclusion, Unicode and large-transcript rendering, timestamp opt-out and concurrent/cancelled export recovery. These tests exercise synthetic JavaScript fixtures; passing them does not qualify Chrome extension messaging, popup downloads, clipboard permissions or either live site's current DOM/API.

### 1.6.0 architecture and safety

Shared helpers own branch traversal, expected-count arithmetic and export warnings. Site adapters retain site-specific selectors, authentication and content rules. Credentialed requests are GET-only and restricted to known conversation endpoints on the current site; redirects are rejected. Export metadata retains the conversation path but not query parameters or fragments. Switching paths during an export discards its result. Windows reserved filenames are escaped. Claude warns about unsupported rich blocks; attachment bytes and intentionally excluded internal records remain outside the transcript. DOM fallback cannot certify a complete server transcript. Original formats and actions remain available.

## Transfer to a new conversation

Select **Transfer package (.md)** and download or copy. This preserves the same Markdown transcript and prefixes local instructions for Goal-based context recovery, consolidation and architecture. The transfer-format option adds no network request and does not invoke an AI service or upload the transcript; the normal extraction process may use the platform's existing authenticated session. Upload the package yourself to a new conversation and request a transfer prompt. Review warnings and retain the original Markdown/JSON export when archival fidelity matters. A transfer package is not a generated summary and does not guarantee that the destination AI can read an arbitrarily large file in a single context. For very large exports, review the document in sequential sections.

Version 1.7.0 also rejects empty export results, preserves plain user prompts in the ChatGPT DOM fallback, detects changes in the discovered turn inventory, captures the title before extraction, and reuses timestamp formatters within an export.

### 1.7.1 reliability repairs

The exporter rejects unsupported format/action values and checks the original conversation before extraction, including across the dedicated download-window handoff. Controls remain disabled until tab inspection finishes. Claude DOM exports retain the highest discovered row count and report size changes; the standalone fallback refuses empty downloads. No permissions, supported formats, attribution or platform support were removed. Live Chrome and Edge qualification remains outstanding.

### 1.8.0 packaging and performance

The seven runtime files now live in `extension/`; development notes, tests and the standalone fallback remain separate at the repository root. Load only the extension folder in Chrome or Edge. The ChatGPT exporter reuses successful metadata within a single export, avoids fetching the same metadata again when it contains no timestamps, and scans mounted nodes rather than every empty turn shell during scrolling. Claude attempts the saved organization before listing alternatives. These changes retain the original full-export path and optional timestamp retry after failed metadata retrieval. If the metadata route is unavailable, scrolling can still be slow: virtualized messages must actually mount. Live elapsed-time improvement is not yet measured. No new permissions or external services.

### 1.9.0 emergency continuation interface and visual recovery

The primary Download conversation button exports standard Markdown with all messages requested and individual timestamps off. The expandable Other export options retains Transfer Markdown (with context-recovery instructions), plain text, JSON, timestamps, partial export, Copy to clipboard and Developer console. The light/dark interface uses native HTML/CSS and original circular inline SVG artwork; no assets or dependencies were added.

Recoverable citation URLs and links from mounted message content are supplemented only when not already present in the transcript. Rendered substantive SVGs are reconstructed as inert, fenced source using an allowlist; no script, external asset, event handler or whole page is serialized. Visible source code in messages remains intact. The optional slower visual scan mounts older turns and merges only exact matching message IDs and roles. It cannot recover private frame internals, original interactive runtime/state, inaccessible files or all off-screen visual content. Do not assume a static SVG is an interactive visualization. Sandbox links may expire in a new chat. JSON keeps supplemental structured fields; Markdown and text include readable source blocks. Existing privacy protections and original credits remain.

### 1.10.0 single-action background downloads

Download orchestration runs in a Manifest V3 service worker, independently of the toolbar popup. A hidden extension document creates and revokes local Blob URLs; it requires the browser's `offscreen` permission (Chrome/Edge 116+), not Windows administrator access. No new host permissions, external network destinations, persistent transcript storage or third-party dependencies are added. Keep the original conversation tab available while collecting. Browser save-location preferences still apply. Background status and cancellation are available by reopening the toolbar popup; a badge indicates activity, completion or failure. Ten runtime files are required. Earlier dedicated-window notes are historical. Native Take-5 certification and live-site qualification remain outstanding.

### 1.10.1 compact popup

The existing circular inline-SVG design now uses a 290 px minimum popup width (previously 340 px), an 82 px primary-action minimum height (previously 116 px), and tighter spacing. All controls, export behaviour and permissions remain unchanged. The ten runtime files remain in `extension/`.

### 1.11.0 candidate — missing-message recovery and Google Meet

The ChatGPT full export now attempts exact-ID rendered recovery of skipped selected visible messages, independently of the optional visual scan. Remaining known gaps include message IDs, positions and reasons; partial downloads have a distinct filename and warning badge. The metadata count and rendered recovery still cannot certify inaccessible rich content or an unfinished server response. No hidden records are exported.

Google Meet: join a call, obtain participant permission, enable live captions, open the exporter and select Start capture. The in-page indicator and count confirm capture. Stop and download before leaving or refreshing; capture is held in the current tab's memory only. Captions are never uploaded or committed. The adapter reads the English-labelled caption region and known caption row selectors only, so layout/language changes may prevent capture. It cannot recover speech before start, missing captions, audio, or official Drive transcripts. This is a candidate pending real Chrome/Meet testing, including interruption and long-meeting tests. Google Meet origin access is the only added site permission. Existing upstream attribution and licensing limitations remain.

### 1.11.1 candidate — local interrupted capture recovery

Explicitly started Google Meet captures checkpoint to extension-local storage roughly once per second and on Stop; they persist across tab reloads/browser restarts until manually cleared. Open the same Meet URL, open the extension, refresh the saved list and select a capture. Recovery never resumes capture automatically. Concurrent captures use separate IDs. Storage is not encrypted by the extension; avoid sensitive capture on shared devices and clear after verified download. Browser quota, crash timing, missing captions and selector changes can still cause gaps; storage errors are displayed. The storage permission is new. No transcript contents are transmitted by this feature. Real Chrome/Meet testing remains required.

## 1.17.0 archive and usability improvements

- **Archive bundle (.json)** contains Markdown, structured conversation data and an export receipt in one self-contained file. It is not a ZIP archive.
- Filenames include the platform, title and UTC export date, plus partial status when known.
- Export preferences persist locally in Chrome storage.
- The popup lists the last ten exports; up to 200 per-conversation metadata records are retained locally, without storing transcript text. Clearing history does not delete downloads.
- Export receipts include captured/discovered message counts, known missing entries, extraction source and warnings. No source can certify inaccessible messages or alternate branches.
- The four experimental structured adapters still require authenticated live-browser qualification. Synthetic tests are not a release certification.

For installation instructions see [INSTALL.md](INSTALL.md).

**Directory scope:** The synchronized directory below is a deliberately limited public-facing index, not a complete inventory of repositories or proof of access. For cross-project ownership and task routing, consult the [portfolio routing map](https://github.com/thytabakman-jpg/Research-System/blob/main/portfolio-operations/README.md#repository-routing) and verify access to each destination. Do not add private repository names, paths or metadata to this public README. The managed directory block is maintained by its registry; edit the registry, not the generated entries.

<!-- REPOSITORY-DIRECTORY:START -->
## Repository directory

This directory is synchronized from a private registry. Follow each repository's own instructions for authoritative sources and release procedures.

| Repository | Purpose |
|---|---|
| [`AI-Conversation-Exporter`](https://github.com/thytabakman-jpg/AI-Conversation-Exporter) | Conversation export utilities |
| [`Local-File-Renamer`](https://github.com/thytabakman-jpg/Local-File-Renamer) | Local file renaming |
| [`PaperForge`](https://github.com/thytabakman-jpg/PaperForge) | Document tooling |
| [`Personal-Tools`](https://github.com/thytabakman-jpg/Personal-Tools) | Drawing Library and personal tools |
| [`Take-2`](https://github.com/thytabakman-jpg/Take-2) | Earlier Take generation |
| [`Take-3`](https://github.com/thytabakman-jpg/Take-3) | Earlier Take generation |
| [`Take-4`](https://github.com/thytabakman-jpg/Take-4) | Earlier Take generation |
| [`Take-5`](https://github.com/thytabakman-jpg/Take-5) | Working ICC controller |

<!-- REPOSITORY-DIRECTORY:END -->
