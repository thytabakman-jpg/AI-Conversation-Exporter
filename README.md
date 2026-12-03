# AI Conversation Exporter

Based on [ChatGPT Conversation Exporter by maks-bond](https://github.com/maks-bond/chatgpt-conversation-exporter). Original history and attribution are preserved. No licence grant is asserted.

A local-only Chrome extension that exports the conversation currently open on
`chatgpt.com` or `claude.ai`. It supports Markdown, JSON, plain text, a local transfer package, per-message timestamps,
clipboard output, and DevTools console output.

## Install

1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select this `chatgpt-conversation-exporter` directory.
5. Reload any ChatGPT tab that was already open.

## Use

1. Open the ChatGPT conversation you want to export.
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
cookies). That returns every message on the branch you are viewing, with
server timestamps, regardless of how much of the transcript is mounted. Only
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

## Standalone fallback

If you do not want to install the extension, open DevTools on the conversation,
open the Console, paste the complete contents of `standalone-console.js`, and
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
- Complete message export and timestamps rely on an undocumented ChatGPT
  metadata endpoint. If that endpoint changes, the extension falls back to DOM
  extraction, which may only include currently mounted messages.
- Branch alternatives that are not selected in the visible conversation are
  not exported.
- Generated widgets, canvases, and rich app results may degrade to visible text.
- Known missing turns, unsupported content, attachment-only labels and uncertain DOM completeness are reported in all export formats. Selected-path validation cannot certify every rich result or server-side message.
- Download opens a dedicated extension window. Keep that window and the conversation tab open until the save begins. Copy and Console still use the toolbar popup. If an export is very large, use Download and leave the dedicated window open until the file finishes saving.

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
- **Selector changes:** See `RUNNING_NOTES.md` for the selector strategy.

Chrome extension structure follows the official Manifest V3 content-script and
downloads API documentation:

- https://developer.chrome.com/docs/extensions/reference/manifest/content-scripts
- https://developer.chrome.com/docs/extensions/reference/api/downloads

## Regression tests

Run `node tests/export.test.js` using Node.js 20 or newer from the repository root. The synthetic tests cover selected paths, missing data, whitespace, attachment notices, output formats, cancellation, and standalone ordering. They do not access any real conversation, account or network.

### 1.6.0 architecture and safety

Shared helpers own branch traversal, expected-count arithmetic and export warnings. Site adapters retain site-specific selectors, authentication and content rules. Credentialed requests are GET-only and restricted to known conversation endpoints on the current site; redirects are rejected. Export metadata retains the conversation path but not query parameters or fragments. Switching paths during an export discards its result. Windows reserved filenames are escaped. Claude warns about unsupported rich blocks; attachment bytes and intentionally excluded internal records remain outside the transcript. DOM fallback cannot certify a complete server transcript. Original formats and actions remain available.

## Transfer to a new conversation

Select **Transfer package (.md)** and download or copy. This preserves the same Markdown transcript and prefixes local instructions for Goal-based context recovery, consolidation and architecture. No AI request, account credential, or conversation upload is initiated by the exporter. Upload the package yourself to a new conversation and request a transfer prompt. Review warnings and retain the original Markdown/JSON export when archival fidelity matters. A transfer package is not a generated summary and does not guarantee that the destination AI can read an arbitrarily large file in a single context. For very large exports, review the document in sequential sections.

Version 1.7.0 also rejects empty export results, preserves plain user prompts in the ChatGPT DOM fallback, detects changes in the discovered turn inventory, captures the title before extraction, and reuses timestamp formatters within an export.
