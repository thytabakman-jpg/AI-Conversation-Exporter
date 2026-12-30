const $ = (selector) => document.querySelector(selector);
const controls = [$("#download"), $("#downloadOptions"), $("#copy"), $("#console")];
let activeTabId;
let expectedConversation;
let ready = false;
let busy = false;
let backgroundJob = false;

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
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

function explainError(message) {
  const value = String(message || "Export failed.");
  if (/HTTP 401|HTTP 403|unauthorized|authentication required/i.test(value))
    return "Session authentication failed. Sign in to the AI service, refresh the conversation tab and retry.";
  if (/HTTP 429|rate limit/i.test(value))
    return "The service is rate limiting requests. Wait a few minutes before retrying.";
  if (/conversation changed/i.test(value))
    return "The conversation changed during export. Reopen the exporter on the original conversation.";
  if (/no exportable messages|no conversation turns/i.test(value))
    return "No messages were captured. Open an existing conversation, reload the tab and try the full export.";
  return value;
}
function setStatus(message, error = false) {
  $("#status").textContent = error ? explainError(message) : message;
  $("#status").style.color = error ? "var(--error)" : "";
}

function applyJobStatus(status) {
  if (!status || status.conversation !== expectedConversation) return;
  backgroundJob = status.state === "running";
  setBusy(backgroundJob);
  if (status.progress) {
    $("#progress").max = Math.max(status.progress.total, 1);
    $("#progress").value = status.progress.completed;
  }
  setStatus(status.message, status.state === "error" || status.state === "partial");
  if (status.state === "complete" || status.state === "partial") void refreshHistory();
}
function jobRequest(type, settings) {
  return chrome.runtime.sendMessage({ type, tabId: activeTabId, conversation: expectedConversation, settings });
}
chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type === "export-job-update" && message.tabId === activeTabId && !sender.tab) {
    applyJobStatus(message.status);
    return;
  }
  if (backgroundJob || message?.type !== "chat-export-progress" || sender.tab?.id !== activeTabId) return;
  $("#progress").max = Math.max(message.total, 1);
  $("#progress").value = message.completed;
  setStatus(`${message.phase}: ${message.completed}/${message.total} turns captured`);
});

async function run(action, useDefaults = false) {
  if (!ready || busy) return;
  const settings = useDefaults ? { format: "markdown", loadAll: true, includeTimestamps: expectedConversation?.startsWith("https://meet.google.com/") || false, recoverVisuals: false } : {
    format: $("#format").value, loadAll: $("#loadAll").checked, includeTimestamps: $("#timestamps").checked, recoverVisuals: Boolean($("#recoverVisuals").checked)
  };
  if (action === "download") {
    setBusy(true);
    $("#progress").value = 0;
    setStatus("Starting background export…");
    backgroundJob = true;
    try {
      const response = await jobRequest("export-job-start", settings);
      if (!response?.ok) throw new Error(response?.error || "Could not start download.");
    } catch (error) { backgroundJob = false; setStatus(error.message, true); setBusy(false); }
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

    if (action === "copy") {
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


// Export preferences and history are stored locally; transcript text is never saved.
const preferenceIds = ["format", "loadAll", "timestamps", "recoverVisuals"];
let preferencesReady = false;
async function loadPreferences() {
  const data = await chrome.storage.local.get("exportPreferences");
  const saved = data.exportPreferences || {};
  for (const id of preferenceIds) {
    const control = $("#" + id);
    if (!(id in saved)) continue;
    if (control.type === "checkbox") control.checked = Boolean(saved[id]);
    else if ([...control.options].some(o => o.value === saved[id])) control.value = saved[id];
  }
  preferencesReady = true;
}
for (const id of preferenceIds) {
  $("#" + id).addEventListener("change", async () => {
    if (!preferencesReady) return;
    const preferences = Object.fromEntries(preferenceIds.map(key => {
      const element = $("#" + key);
      return [key, element.type === "checkbox" ? element.checked : element.value];
    }));
    await chrome.storage.local.set({exportPreferences: preferences});
  });
}
async function refreshHistory() {
  const data = await chrome.storage.local.get("exportHistory");
  const entries = Array.isArray(data.exportHistory) ? data.exportHistory : [];
  const root = $("#historyList");
  root.replaceChildren();
  if (!entries.length) { root.textContent = "No exports recorded yet."; return; }
  for (const item of entries.slice(0, 10)) {
    const p = document.createElement("p");
    const date = new Date(item.exportedAt);
    const label = Number.isNaN(date.getTime()) ? "Unknown date" : date.toLocaleString();
    p.textContent = (item.platform || "AI") + ": " + (item.title || "Conversation") +
      " · " + label + " · " + (item.captured || 0) + " messages" +
      (item.missing ? " · " + item.missing + " known missing" : "") +
      (item.previousExportAt ? " · updated export" : " · first recorded export");
    root.append(p);
  }
}
$("#clearHistory").addEventListener("click", async () => {
  if (!confirm("Clear the local export history? Downloaded files will remain unchanged.")) return;
  await chrome.storage.local.remove("exportHistory");
  await refreshHistory();
});
void refreshHistory();

$("#download").addEventListener("click", () => run("download", true));
$("#downloadOptions").addEventListener("click", () => run("download"));
$("#copy").addEventListener("click", () => run("copy"));
$("#console").addEventListener("click", () => run("console"));
$("#cancel").addEventListener("click", async () => {
  try {
    const result = backgroundJob ? await jobRequest("export-job-cancel") : await send({ type: "chat-export-cancel" });
    if (!result?.ok) throw new Error(result?.error || "Cancellation failed.");
    setStatus("Cancellation requested...");
  } catch (error) { setStatus(error.message, true); }
});

(async () => {
  try {
    const tab = await getActiveTab();
    await loadPreferences();
    if (!/^https:\/\/(chatgpt\.com|chat\.openai\.com|claude\.ai|gemini\.google\.com|grok\.com|www\.perplexity\.ai|perplexity\.ai|chat\.deepseek\.com|meet\.google\.com)\//.test(tab.url || "")) {
      throw new Error("The active tab is not a supported conversation or Google Meet page.");
    }
    const current = tab.url.split(/[?#]/, 1)[0];
    expectedConversation = current;
    if (!expectedConversation || current !== expectedConversation) throw new Error("Conversation changed before export. Reopen the exporter and try again.");
    const info = await send({ type: "chat-export-inspect" });
    if (info.site === "Google Meet") {
      $("#meetControls").hidden = false;
      $("#download .primary-label strong").textContent = "Download captured captions";
      $("#timestamps").checked = true;
      $("#meetStart").addEventListener("click", async () => { try { const r = await send({type:"meet-capture-start"}); if (!r?.ok) throw Error(r?.error || "Capture failed"); setStatus(r.message); } catch(e){setStatus(e.message,true);} });
      $("#meetStop").addEventListener("click", async () => { try { const r = await send({type:"meet-capture-stop"}); if (!r?.ok) throw Error(r?.error || "Stop failed"); setStatus(r.message); } catch(e){setStatus(e.message,true);} });
      const list=async()=>{
        const r=await send({type:"meet-capture-list"});
        if(!r?.ok) throw Error(r?.error||"Saved capture listing failed");
        const select=$("#meetSaved"); select.replaceChildren();
        for(const item of r.captures) {const option=document.createElement("option");option.value=item.id;option.textContent=item.start+" · "+item.count+" entries";select.append(option);}
        $("#meetRestore").disabled=!r.captures.length;
      };
      $("#meetRestore").addEventListener("click",async()=>{try{const r=await send({type:"meet-capture-restore",id:$("#meetSaved").value});setStatus(r?.message||r?.error,!r?.ok);}catch(e){setStatus(e.message,true);}});
      $("#meetList").addEventListener("click",()=>list().catch(e=>setStatus(e.message,true)));
      $("#meetClear").addEventListener("click", async () => { if(!confirm("Permanently delete the selected local caption capture?"))return;try{const r = await send({type:"meet-capture-clear"}); setStatus(r?.message || r?.error || "Clear failed",!r?.ok);await list();}catch(e){setStatus(e.message,true);} });
      await list().catch(e=>setStatus(e.message,true));
      $("#summary").textContent = info.capturing ? "Capturing captions locally" : "Capture not active. Enable Meet captions, then start capture.";
    }
    ready = true;
    setBusy(false);
    if (info.site !== "Google Meet") $("#summary").textContent = info.turns
      ? `${info.site}: ${info.turns} messages found; ${info.loaded} currently loaded.`
      : "No conversation turns found on this page.";
    const job = await jobRequest("export-job-status");
    if (job?.ok && job.status) applyJobStatus(job.status);
  } catch (error) {
    $("#summary").textContent = error.message;
    controls.forEach((control) => { control.disabled = true; });
  }
})();
