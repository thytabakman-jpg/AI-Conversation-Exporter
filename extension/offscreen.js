// Hidden local document owns Blob URL lifetime.
"use strict";
const urls = new Set();
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || sender.tab) return false;
  if (message?.type === "export-blob-create") {
    try {
      const url = URL.createObjectURL(new Blob([message.content], { type: message.mime }));
      urls.add(url);
      respond({ ok: true, url });
    } catch (error) { respond({ ok: false, error: error.message }); }
  } else if (message?.type === "export-blob-release") {
    if (urls.delete(message.url)) URL.revokeObjectURL(message.url);
    respond({ ok: true });
  }
  return false;
});
