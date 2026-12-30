// AI navigation: explicit capture lifecycle, caption observation, checkpoint
// persistence, restoration and cleanup. Capture remains opt-in; restoration
// must not silently resume recording. Check the Meet regression scenarios.
// Local, opt-in capture of visible Google Meet captions. No audio or network.
(() => {
  "use strict";
  const {register, buildResult} = globalThis.ChatExport;
  let active = false, start = null, end = null, meeting = null, observer = null, timer = null, indicator = null;
  let rows = [], current = new Map(), sawRegion = false, lostRegion = false;
  // Each explicitly started capture owns its own local storage key.
  const prefix = "meet-caption-capture:";
  let captureId = null, restored = false, storageError = null, dirty = false, writeQueue = Promise.resolve(), checkpointTimer = null, lastCheckpoint = null;
  const snapshot = () => ({version:1, id:captureId, meeting, start, end, active, sawRegion, lostRegion, restored, lastCheckpoint:new Date().toISOString(), rows:[...rows,...current.values()].map(row=>({...row}))});
  function checkpoint(force=false) {
    if (!captureId || (!dirty && !force)) return writeQueue;
    dirty = false;
    const data = snapshot(), key = prefix + captureId;
    const storage = chrome.storage?.local;
    if (!storage) { storageError = "Local checkpoint storage unavailable."; return Promise.resolve(); }
    writeQueue = writeQueue.catch(()=>{}).then(async()=>{
      try { await storage.set({[key]:data}); lastCheckpoint=data.lastCheckpoint; storageError=null; }
      catch(e) { storageError="Local checkpoint failed: "+String(e.message || e); dirty=true; }
    });
    return writeQueue;
  }
  async function savedCaptures() {
    const all=await chrome.storage.local.get(null);
    return Object.entries(all).filter(([key,value])=>key.startsWith(prefix) && value?.version===1 && value.meeting===meetingKey() && value.id===key.slice(prefix.length))
      .map(([,value])=>({id:value.id,start:value.start,lastCheckpoint:value.lastCheckpoint,count:value.rows?.length||0,active:value.active})).sort((a,b)=>String(b.start).localeCompare(String(a.start)));
  }
  async function restoreCapture(id) {
    if (active || captureId) throw Error("Stop, download and clear the current capture before opening another.");
    const key=prefix+id, value=(await chrome.storage.local.get(key))[key];
    if (!value || value.version!==1 || value.id!==id || value.meeting!==meetingKey() || !Array.isArray(value.rows)) throw Error("Saved capture does not match this meeting.");
    captureId=id; meeting=value.meeting; start=value.start; end=value.end || value.lastCheckpoint;
    rows=value.rows.map(row=>({...row})); current.clear(); sawRegion=Boolean(value.sawRegion); lostRegion=Boolean(value.lostRegion);
    restored=Boolean(value.active || value.restored); lastCheckpoint=value.lastCheckpoint; storageError=null;
    return rows.length+" saved caption entries opened. Capture is stopped; download or clear.";
  }
  async function clearCapture() {
    if (active) throw Error("Stop capture before clearing it.");
    await writeQueue;
    if (captureId) await chrome.storage.local.remove(prefix+captureId);
    rows=[]; current.clear(); start=null; end=null; meeting=null; captureId=null; restored=false; storageError=null; lastCheckpoint=null; dirty=false;
    return "Selected local capture cleared.";
  }
  const meetingKey = () => location.href.split(/[?#]/, 1)[0];
  const isMeeting = () => /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}\/?$/i.test(location.pathname);
  function readCaptions() {
    // Restrict capture to the caption region; never collect general page text.
    const region = document.querySelector('[role="region"][aria-label="Captions" i], [role="region"][aria-label="Closed captions" i]');
    if (!region) { if (sawRegion && !lostRegion) { lostRegion = true; dirty=true; } return []; }
    sawRegion = true;
    const candidates = Array.from(region.querySelectorAll(".nMcdL")).filter(el => el.querySelector(".ygicle"));
    return candidates.map(el => {
      const speaker = el.querySelector(".NWpY1d")?.textContent?.trim() || "Unknown speaker";
      const text = el.querySelector(".ygicle")?.innerText?.trim() || "";
      return {element:el, speaker, text};
    }).filter(row => row.text);
  }
  function flush(key) {
    const row = current.get(key);
    if (row) { rows.push(row); current.delete(key); dirty=true; }
  }
  function scan() {
    if (!active) return;
    if (meetingKey() !== meeting) { stop(); return; }
    const seen = new Set();
    for (const {element,speaker,text} of readCaptions()) {
      seen.add(element);
      const previous = current.get(element);
      if (previous && previous.speaker !== speaker) flush(element);
      const row = current.get(element);
      if (!row) {current.set(element,{speaker,text,createdAt:new Date().toISOString()}); dirty=true;}
      else if (row.text !== text) {
        dirty=true;
        // Meet revises live captions in place. A clearly new phrase after a
        // completed block is retained separately; ambiguous edits replace it.
        if (row.text.length > 40 && !text.startsWith(row.text.slice(0,20)) && row.text.length > text.length * 2) {
          flush(element);
          current.set(element,{speaker,text,createdAt:new Date().toISOString()});
        } else row.text = text;
      }
    }
    for (const key of [...current.keys()]) if (!seen.has(key)) flush(key);
    const label = "Caption capture ON · " + (rows.length + current.size) + " entries" + (storageError ? " · SAVE FAILED" : "");
    if (indicator && indicator.textContent !== label) indicator.textContent = label;
  }
  function stop() {
    active = false; observer?.disconnect(); observer = null; clearInterval(timer); timer = null;
    for (const key of [...current.keys()]) flush(key);
    end = new Date().toISOString(); indicator?.remove(); indicator = null;
    clearInterval(checkpointTimer); checkpointTimer=null; dirty=true; return checkpoint(true);
  }
  function startCapture() {
    if (!isMeeting()) throw Error("Join a Google Meet call first.");
    if (active) return "Capture already active.";
    if (captureId) throw Error("Download and clear the previous capture before starting a new capture.");
    captureId=crypto.randomUUID(); restored=false; storageError=null; dirty=true;
    meeting = meetingKey(); start = new Date().toISOString(); end = null; sawRegion = false; lostRegion = false; active = true;
    indicator = document.createElement("div");
    indicator.setAttribute("role","status"); indicator.style.cssText = "position:fixed;left:12px;top:12px;z-index:2147483647;background:#742424;color:white;padding:8px 12px;border-radius:6px;font:14px sans-serif;pointer-events:none";
    document.body.append(indicator);
    observer = new MutationObserver(scan); observer.observe(document.body,{subtree:true,childList:true,characterData:true});
    timer = setInterval(scan,500); checkpointTimer=setInterval(()=>void checkpoint(),1000); scan(); void checkpoint(true);
    return "Capture started. Captions checkpoint locally about once per second. Stop and download when finished.";
  }
  chrome.runtime.onMessage.addListener((request,sender,respond) => {
    if (!["meet-capture-start","meet-capture-stop","meet-capture-clear","meet-capture-list","meet-capture-restore"].includes(request?.type)) return false;
    if (sender.id !== chrome.runtime.id || sender.tab) return false;
    (async()=>{
      try {
        let message;
        if (request.type === "meet-capture-list") { respond({ok:true,captures:await savedCaptures()}); return; }
        if (request.type === "meet-capture-start") {message=startCapture(); await writeQueue;}
        else if (request.type === "meet-capture-stop") {if(active){scan(); await stop();} message=rows.length+" caption entries captured.";}
        else if (request.type === "meet-capture-restore") message=await restoreCapture(request.id);
        else message=await clearCapture();
        respond({ok:true,message:message+(storageError?" "+storageError:""),storageError});
      } catch(e) { respond({ok:false,error:e.message}); }
    })();
    return true;
  });
  register({
    name:"Google Meet", assistantLabel:"Unknown speaker",
    title:()=>"Google Meet Captions",
    inspect:()=>({turns:rows.length+current.size,loaded:rows.length+current.size,capturing:active,storageError,lastCheckpoint}),
    collect:async()=>{
      if (meeting !== meetingKey()) throw Error("No capture for this meeting.");
      scan();
      if(active) await checkpoint(true);
      const entries=[...rows,...current.values()];
      if (!entries.length) throw Error("No captions captured. Enable captions and verify that the capture counter increases.");
      const warnings=["Live caption capture only; speech before capture, disabled captions, recognition errors, missed DOM updates and interruptions between checkpoints cannot be recovered.", "Capture started: "+start+"; "+(active?"still active; snapshot only":"stopped: "+end)];
      if (restored) warnings.push("Recovered an interrupted capture from local storage. Capture was not resumed automatically; there may be an unrecorded gap.");
      if(storageError) warnings.push(storageError);
      if (lostRegion) warnings.push("The caption region disappeared during capture; coverage may contain gaps.");
      const messages=entries.map((r,i)=>({index:i+1,role:"speaker",speaker:r.speaker,markdown:r.text,text:r.text,createdAt:r.createdAt,attachments:[]}));
      const result=buildResult(messages,messages.length,messages.length,warnings,"meet-captions");
      result.capture={startedAt:start,endedAt:end,active,captionRegionSeen:sawRegion,restored,lastCheckpoint,storageError};
      return result;
    }
  });
})();
