// Background job coordination. Transcript data is never persisted.
"use strict";
const jobs = new Map();
const formats = new Set(["markdown", "transfer", "json", "text", "bundle"]);
const mimeTypes = new Set(["text/markdown;charset=utf-8", "text/plain;charset=utf-8", "application/json;charset=utf-8"]);
const pathOf = url => (url || "").split(/[?#]/, 1)[0];
const supported = url => /^https:\/\/(chatgpt\.com|chat\.openai\.com|claude\.ai|gemini\.google\.com|grok\.com|www\.perplexity\.ai|perplexity\.ai|chat\.deepseek\.com|meet\.google\.com)\//.test(url);
const popupUrl = chrome.runtime.getURL("popup.html");
const offscreenUrl = chrome.runtime.getURL("offscreen.html");
let heartbeat, blobUsers = 0, blobQueue = Promise.resolve();

function publish(job, state, message, progress) {
  job.status = { state, message, progress, conversation: job.conversation };
  const text = state === "running" ? "…" : state === "complete" ? "✓" : state === "partial" || state === "error" ? "!" : "";
  chrome.action.setBadgeText({ tabId: job.tabId, text }).catch(() => {});
  chrome.runtime.sendMessage({ type: "export-job-update", tabId: job.tabId, status: job.status }).catch(() => {});
}
function manageHeartbeat() {
  const active = [...jobs.values()].some(job => job.active);
  if (active && !heartbeat) heartbeat = setInterval(() => chrome.runtime.getPlatformInfo().catch(() => {}), 20000);
  if (!active && heartbeat) { clearInterval(heartbeat); heartbeat = undefined; }
}
// Serialize document creation and release across simultaneous exports.
function blobOperation(operation) {
  const next = blobQueue.then(operation);
  blobQueue = next.catch(() => {});
  return next;
}
function createBlob(content, mime) {
  return blobOperation(async () => {
    const existing = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"], documentUrls: [offscreenUrl] });
    if (!existing.length) await chrome.offscreen.createDocument({
      url: "offscreen.html", reasons: ["BLOBS"], justification: "Create local conversation download Blob URLs."
    });
    try {
      const result = await chrome.runtime.sendMessage({ type: "export-blob-create", content, mime });
      if (!result?.ok || !result.url?.startsWith("blob:" + chrome.runtime.getURL(""))) throw new Error(result?.error || "Could not create local download.");
      blobUsers++;
      return result.url;
    } catch (error) {
      if (!blobUsers) await chrome.offscreen.closeDocument().catch(() => {});
      throw error;
    }
  });
}
function releaseBlob(url) {
  return blobOperation(async () => {
    try { await chrome.runtime.sendMessage({ type: "export-blob-release", url }); }
    finally {
      blobUsers--;
      if (!blobUsers) await chrome.offscreen.closeDocument().catch(() => {});
    }
  });
}
function waitForDownload(id) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (state, error) => {
      if (settled || !["complete", "interrupted", "erased"].includes(state)) return;
      settled = true;
      chrome.downloads.onChanged.removeListener(changed);
      chrome.downloads.onErased.removeListener(erased);
      if (state === "complete") resolve();
      else reject(new Error(error || "Download interrupted."));
    };
    const changed = delta => { if (delta.id === id) finish(delta.state?.current, delta.error?.current); };
    const erased = removed => { if (removed === id) finish("erased"); };
    chrome.downloads.onChanged.addListener(changed);
    chrome.downloads.onErased.addListener(erased);
    chrome.downloads.search({ id }).then(([item]) => {
      if (!item) finish("erased");
      else finish(item.state, item.error);
    }).catch(error => finish("interrupted", error.message));
  });
}
async function perform(job, settings) {
  let url;
  try {
    const tab = await chrome.tabs.get(job.tabId);
    if (!supported(tab.url) || pathOf(tab.url) !== job.conversation) throw new Error("Conversation changed before export. Reopen the exporter and try again.");
    if (job.cancelled) throw new Error("Export cancelled.");
    const result = await chrome.tabs.sendMessage(job.tabId, { type: "chat-export-run", action: "download", expectedConversation: job.conversation, ...settings });
    if (job.cancelled) throw new Error("Export cancelled.");
    if (!result?.ok) throw new Error(result?.error || "Export failed.");
    if (typeof result.content !== "string" || !result.content.length || typeof result.filename !== "string" ||
        !/^[^/\\]+\.(md|txt|json)$/.test(result.filename) || !mimeTypes.has(result.mime)) throw new Error("Invalid export payload.");
    url = await createBlob(result.content, result.mime);
    if (job.cancelled) throw new Error("Export cancelled.");
    publish(job, "running", "Saving conversation…");
    job.downloadId = await chrome.downloads.download({ url, filename: result.filename, saveAs: false });
    if (job.cancelled) chrome.downloads.cancel(job.downloadId).catch(() => {});
    await waitForDownload(job.downloadId);
    if (result.receipt && typeof result.receipt === "object") {
      try {
        const key = "exportHistory";
        const stored = await chrome.storage.local.get(key);
        const history = Array.isArray(stored[key]) ? stored[key] : [];
        const entry = { ...result.receipt, url: job.conversation,
          exportedAt: new Date().toISOString(), format: settings.format, filename: result.filename };
        const previous = history.find(item => item.url === entry.url);
        entry.previousExportAt = previous?.exportedAt || null;
        await chrome.storage.local.set({ [key]: [entry, ...history.filter(item => item.url !== entry.url)].slice(0, 200) });
      } catch (_) { /* A completed download is not invalidated by optional history storage. */ }
    }
    const warnings = result.warnings?.length ? " Warning: " + result.warnings.join(" ") : " Selected path checked; rich content may be omitted.";
    const dates = result.timestampsRequested ? " " + result.timestamps + "/" + result.count + " timestamps found." : "";
    publish(job, result.missing || result.warnings?.length ? "partial" : "complete", result.count + " messages downloaded." + dates + warnings);
  } catch (error) {
    publish(job, job.cancelled ? "cancelled" : "error", job.cancelled ? "Export cancelled." : (error.message || "Export failed."));
  } finally {
    if (url) await releaseBlob(url).catch(() => {});
    job.active = false;
    job.downloadId = undefined;
    if (job.removed) jobs.delete(job.tabId);
    manageHeartbeat();
  }
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id) return false;
  if (message?.type === "chat-export-progress" && sender.tab?.id != null) {
    const job = jobs.get(sender.tab.id);
    if (job?.active && !job.cancelled && pathOf(sender.url || sender.tab.url) === job.conversation) {
      publish(job, "running", message.phase + ": " + message.completed + "/" + message.total + " turns captured", { completed: message.completed, total: message.total });
    }
    return false;
  }
  if (sender.tab || pathOf(sender.url) !== popupUrl || !Number.isInteger(message?.tabId)) return false;
  const tabId = message.tabId, job = jobs.get(tabId);
  if (message.type === "export-job-status") {
    respond({ ok: true, status: job?.conversation === message.conversation ? job.status : null });
  } else if (message.type === "export-job-start") {
    if (job?.active) { respond({ ok: false, error: "An export is already running in this tab." }); return false; }
    if (!supported(message.conversation) || pathOf(message.conversation) !== message.conversation || !formats.has(message.settings?.format)) {
      respond({ ok: false, error: "Invalid export request." }); return false;
    }
    const settings = { format: message.settings.format, loadAll: Boolean(message.settings.loadAll), includeTimestamps: Boolean(message.settings.includeTimestamps), recoverVisuals: Boolean(message.settings.recoverVisuals) };
    const next = { tabId, conversation: message.conversation, active: true, cancelled: false };
    jobs.set(tabId, next);
    publish(next, "running", "Starting export…");
    manageHeartbeat();
    respond({ ok: true, status: next.status });
    void perform(next, settings);
  } else if (message.type === "export-job-cancel") {
    if (!job?.active || job.conversation !== message.conversation) { respond({ ok: false, error: "No matching export is running." }); return false; }
    job.cancelled = true;
    publish(job, "running", "Cancellation requested…");
    if (job.downloadId != null) chrome.downloads.cancel(job.downloadId).catch(() => {});
    else chrome.tabs.sendMessage(tabId, { type: "chat-export-cancel" }).catch(() => {});
    respond({ ok: true });
  }
  return false;
});
chrome.tabs.onRemoved.addListener(tabId => {
  const job = jobs.get(tabId);
  if (job?.active) job.removed = true;
  else jobs.delete(tabId);
});
