# Install AI Conversation Exporter in Chrome

The extension is installed locally from the `extension/` directory. It is not a Chrome Web Store package.

1. Download the [repository ZIP](https://github.com/thytabakman-jpg/AI-Conversation-Exporter/archive/refs/heads/main.zip).
2. Extract the ZIP to a permanent folder.
3. In Chrome, open `chrome://extensions` and enable **Developer mode**.
4. Select **Load unpacked**.
5. Select the extracted **extension** subfolder containing `manifest.json`, **not** the repository root or the ZIP itself.
6. Open a supported conversation, refresh that tab, click the extension icon, and export.

To update, download and extract the latest repository ZIP to the same permanent location, then click **Reload** on the extension card in `chrome://extensions`. Keep the folder in place after installation.

## Supported sites

ChatGPT, Claude, Gemini, Grok, Perplexity, DeepSeek and opt-in Google Meet captions.

ChatGPT and Claude have structured-history retrieval with DOM fallback. Gemini, Grok, Perplexity and DeepSeek now attempt experimental structured-history retrieval on full exports, then fall back to DOM collection when endpoints or response formats cannot be validated. Gemini uses a page-world RPC bridge that keeps session parameters in the page. These paths have synthetic coverage but have not been validated in live browsers. Long, unloaded, branched or collapsed content may still be missing. An export warning is not proof that all messages were recovered.

## Privacy and security

Exports are initiated by the user. The extension does not upload transcript data to a third-party service. Review exported files before sharing them. Do not paste authentication tokens or cookies into the extension.

## Qualification

Run `node tests/export.test.js` from the repository root. This is synthetic testing, not live browser verification. The Chrome unpacked-extension install and real exports need browser-level checks before declaring a release fully qualified.

Version 1.17.0 adds a self-contained JSON archive bundle, dated filenames, local export preferences and recent-export metadata. It is a development build until live-browser qualification is completed.
