const $ = (selector) => document.querySelector(selector);
const controls = [$("#download"), $("#downloadOptions"), $("#copy"), $("#console")];
let activeTabId;
let expectedConversation;
let ready = false;
let busy = false;
const parameters = new URLSearchParams(location.search);
const persistent = parameters.has("tabId");
if (persistent) activeTabId = Number(parameters.get("tabId"));

async function getActiveTab() {
  const [tab] = persistent ? [await chrome.tabs.get(activeTabId)] : await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("No active browser tab was found.");
  activeTabId = tab.id;
  return tab;
}

async function send(message) {
  if (!activeTabId) await getActiveTab();
  try {
    return await chrome.tabs.sendMessage(activeTabId, message);
  } catch (error) {
    throw new Error("Reload the conversation tab after installing the extension, then try again.");
  }
}

function setBusy(value) {
  busy = value;
  controls.forEach((control) => { control.disabled = busy || !ready; });
  $("#format").disabled = busy;
  $("#loadAll").disabled = busy;
  $("#timestamps").disabled = busy;
  $("#recoverVisuals").disabled = busy;
  $("#progress").hidden = !busy;
  $("#cancel").hidden = !busy;
}

function setStatus(message, error = false) {
  $("#status").textContent = message;
  $("#status").style.color = error ? "var(--error)" : "";
}

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type !== "chat-export-progress" || sender.tab?.id !== activeTabId) return;
  $("#progress").max = Math.max(message.total, 1);
  $("#progress").value = message.completed;
  setStatus(`${message.phase}: ${message.completed}/${message.total} turns captured`);
});

async function run(action, useDefaults = false) {
  if (!ready || busy) return;
  const settings = useDefaults ? { format: "markdown", loadAll: true, includeTimestamps: false, recoverVisuals: false } : {
    format: $("#format").value, loadAll: $("#loadAll").checked, includeTimestamps: $("#timestamps").checked, recoverVisuals: Boolean($("#recoverVisuals").checked)
  };
  if (action === "download" && !persistent) {
    setBusy(true);
    try {
      if (!activeTabId) await getActiveTab();
      const query = new URLSearchParams({ tabId: String(activeTabId), conversation: expectedConversation, format: settings.format, loadAll: String(settings.loadAll), timestamps: String(settings.includeTimestamps), recoverVisuals: String(settings.recoverVisuals), action });
      await chrome.windows.create({ url: chrome.runtime.getURL("popup.html?" + query), type: "popup", width: 440, height: 490 });
      window.close();
    } catch (error) { setStatus(error.message, true); setBusy(false); }
    return;
  }
  setBusy(true);
  $("#progress").value = 0;
  setStatus("Starting export...");
  try {
    const response = await send({
      type: "chat-export-run",
      action,
      expectedConversation,
      ...settings
    });
    if (!response?.ok) throw new Error(response?.error || "Export failed.");

    if (action === "download") {
      const url = URL.createObjectURL(new Blob([response.content], { type: response.mime }));
      try {
        await chrome.downloads.download({ url, filename: response.filename, saveAs: true });
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
    } else if (action === "copy") {
      await navigator.clipboard.writeText(response.content);
    }

    const warnings = [...(response.warnings || [])];
    // The shared export engine supplies the same diagnostics as the file.
    const warning = warnings.length ? ` Warning: ${warnings.join(" ")}` : " Selected path checked; rich content may be omitted.";
    const timestamps = response.timestampsRequested
      ? ` ${response.timestamps}/${response.count} timestamps found.`
      : "";
    const source = response.source === "metadata" ? " Metadata export." : " DOM export.";
    setStatus(`${response.count} messages, ${response.characters.toLocaleString()} characters.${timestamps}${source}${warning}`);
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    setBusy(false);
  }
}

$("#download").addEventListener("click", () => run("download", true));
$("#downloadOptions").addEventListener("click", () => run("download"));
$("#copy").addEventListener("click", () => run("copy"));
$("#console").addEventListener("click", () => run("console"));
$("#cancel").addEventListener("click", async () => {
  try {
    await send({ type: "chat-export-cancel" });
    setStatus("Cancellation requested...");
  } catch (error) { setStatus(error.message, true); }
});

(async () => {
  try {
    const tab = await getActiveTab();
    if (!/^https:\/\/(chatgpt\.com|chat\.openai\.com|claude\.ai)\//.test(tab.url || "")) {
      throw new Error("The active tab is not ChatGPT or Claude.");
    }
    const current = tab.url.split(/[?#]/, 1)[0];
    expectedConversation = persistent ? parameters.get("conversation") : current;
    if (!expectedConversation || current !== expectedConversation) throw new Error("Conversation changed before export. Reopen the exporter and try again.");
    const info = await send({ type: "chat-export-inspect" });
    ready = true;
    setBusy(false);
    $("#summary").textContent = info.turns
      ? `${info.site}: ${info.turns} messages found; ${info.loaded} currently loaded.`
      : "No conversation turns found on this page.";
    if (persistent && parameters.get("action") === "download") {
      $("#format").value = parameters.get("format");
      $("#loadAll").checked = parameters.get("loadAll") === "true";
      $("#timestamps").checked = parameters.get("timestamps") === "true";
      $("#recoverVisuals").checked = parameters.get("recoverVisuals") === "true";
      await run("download");
    }
  } catch (error) {
    $("#summary").textContent = error.message;
    controls.forEach((control) => { control.disabled = true; });
  }
})();
