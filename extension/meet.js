// Local, opt-in capture of visible Google Meet captions. No audio or network.
(() => {
  "use strict";
  const {register, buildResult} = globalThis.ChatExport;
  let active = false, start = null, end = null, meeting = null, observer = null, timer = null, indicator = null;
  let rows = [], current = new Map(), sawRegion = false, lostRegion = false;
  const meetingKey = () => location.href.split(/[?#]/, 1)[0];
  const isMeeting = () => /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}\/?$/i.test(location.pathname);
  function readCaptions() {
    // Restrict capture to the caption region; never collect general page text.
    const region = document.querySelector('[role="region"][aria-label="Captions" i], [role="region"][aria-label="Closed captions" i]');
    if (!region) { if (sawRegion) lostRegion = true; return []; }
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
    if (row) { rows.push(row); current.delete(key); }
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
      if (!row) current.set(element,{speaker,text,createdAt:new Date().toISOString()});
      else if (row.text !== text) {
        // Meet revises live captions in place. A clearly new phrase after a
        // completed block is retained separately; ambiguous edits replace it.
        if (row.text.length > 40 && !text.startsWith(row.text.slice(0,20)) && row.text.length > text.length * 2) {
          flush(element);
          current.set(element,{speaker,text,createdAt:new Date().toISOString()});
        } else row.text = text;
      }
    }
    for (const key of [...current.keys()]) if (!seen.has(key)) flush(key);
    const label = "Caption capture ON · " + (rows.length + current.size) + " entries";
    if (indicator && indicator.textContent !== label) indicator.textContent = label;
  }
  function stop() {
    active = false; observer?.disconnect(); observer = null; clearInterval(timer); timer = null;
    for (const key of [...current.keys()]) flush(key);
    end = new Date().toISOString(); indicator?.remove(); indicator = null;
  }
  function startCapture() {
    if (!isMeeting()) throw Error("Join a Google Meet call first.");
    if (active) return "Capture already active.";
    if (rows.length && meeting !== meetingKey()) throw Error("Save or clear the previous capture before starting another meeting.");
    if (rows.length) throw Error("Download and clear the previous capture before starting a new capture.");
    meeting = meetingKey(); start = new Date().toISOString(); end = null; sawRegion = false; lostRegion = false; active = true;
    indicator = document.createElement("div");
    indicator.setAttribute("role","status"); indicator.style.cssText = "position:fixed;left:12px;top:12px;z-index:2147483647;background:#742424;color:white;padding:8px 12px;border-radius:6px;font:14px sans-serif;pointer-events:none";
    document.body.append(indicator);
    observer = new MutationObserver(scan); observer.observe(document.body,{subtree:true,childList:true,characterData:true});
    timer = setInterval(scan,500); scan();
    return "Capture started. Turn on Meet captions; stop and download before leaving.";
  }
  chrome.runtime.onMessage.addListener((request,sender,respond) => {
    if (!["meet-capture-start","meet-capture-stop","meet-capture-clear"].includes(request?.type)) return false;
    if (sender.id !== chrome.runtime.id) return false;
    try {
      let message;
      if (request.type === "meet-capture-start") message = startCapture();
      else if (request.type === "meet-capture-stop") {scan(); stop(); message = rows.length + " caption entries captured. Download before leaving.";}
      else {stop(); rows=[]; current.clear(); start=null; end=null; meeting=null; message="Local capture cleared.";}
      respond({ok:true,message});
    } catch(e) { respond({ok:false,error:e.message}); }
    return false;
  });
  register({
    name:"Google Meet", assistantLabel:"Unknown speaker",
    title:()=>"Google Meet Captions",
    inspect:()=>({turns:rows.length+current.size,loaded:rows.length+current.size,capturing:active}),
    collect:async()=>{
      if (meeting !== meetingKey()) throw Error("No capture for this meeting.");
      scan();
      const entries=[...rows,...current.values()];
      if (!entries.length) throw Error("No captions captured. Enable captions and verify that the capture counter increases.");
      const warnings=["Live caption capture only; speech before capture, disabled captions, recognition errors, missed DOM updates and tab reloads cannot be recovered.", "Capture started: "+start+"; "+(active?"still active; snapshot only":"stopped: "+end)];
      if (lostRegion) warnings.push("The caption region disappeared during capture; coverage may contain gaps.");
      const messages=entries.map((r,i)=>({index:i+1,role:"speaker",speaker:r.speaker,markdown:r.text,text:r.text,createdAt:r.createdAt,attachments:[]}));
      const result=buildResult(messages,messages.length,messages.length,warnings,"meet-captions");
      result.capture={startedAt:start,endedAt:end,active,captionRegionSeen:sawRegion};
      return result;
    }
  });
})();
