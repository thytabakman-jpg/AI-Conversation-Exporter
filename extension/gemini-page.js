// Gemini page-world bridge: requests conversation data without exposing session tokens.
// This runs in MAIN world so Gemini's session globals remain in the page.
(() => {
  "use strict";
  if (window.__chatExportGeminiBridge) return;
  window.__chatExportGeminiBridge = true;
  const origin = "https://gemini.google.com";
  if (location.origin !== origin) return;
  const channel = "CHAT_EXPORT_GEMINI_V1";
  function parseBatch(text) {
    for (const line of text.replace(/^\)\]\}'/, "").split("\n")) {
      if (!line.trim().startsWith("[")) continue;
      let outer;
      try { outer = JSON.parse(line); } catch (_) { continue; }
      for (const item of Array.isArray(outer) ? outer : []) {
        if (Array.isArray(item) && item[0] === "wrb.fr" && item[1] === "hNvQHb" && typeof item[2] === "string") {
          return JSON.parse(item[2]);
        }
      }
    }
    return null;
  }
  async function retrieve(id) {
    const session = window.WIZ_global_data;
    const at = session?.SNlM0e, bl = session?.cfb2h, fsid = session?.FdrFJe;
    if (typeof at !== "string" || typeof bl !== "string" || !bl.startsWith("boq_")) return null;
    const all = [], seen = new Set();
    let cursor = null;
    for (let page = 0; page < 10; page++) {
      const params = new URLSearchParams({ rpcids:"hNvQHb", "source-path":location.pathname,
        bl, hl:"en", _reqid:String(100000 + page * 100000), rt:"c" });
      if (fsid) params.set("f.sid", String(fsid));
      const payload = [[[ "hNvQHb", JSON.stringify([id,100,cursor,1,[1],[4],null,1]), null, "generic" ]]];
      const body = new URLSearchParams({ "f.req":JSON.stringify(payload), at });
      const response = await fetch("/_/BardChatUi/data/batchexecute?" + params, {
        method:"POST", credentials:"include", redirect:"error",
        headers:{"content-type":"application/x-www-form-urlencoded;charset=UTF-8"},
        body, signal:AbortSignal.timeout(15000)
      });
      if (!response.ok) return null;
      const data = parseBatch(await response.text());
      if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
      for (const turn of data[0]) {
        if (!Array.isArray(turn)) return null;
        const user = turn?.[2]?.[0]?.[0];
        const candidate = turn?.[3]?.[0]?.[0];
        const assistant = Array.isArray(candidate?.[1]) ? candidate[1][0] : candidate?.[1];
        if (typeof user !== "string" || typeof assistant !== "string" || !user.trim() || !assistant.trim()) return null;
        const key = String(turn?.[0] || "") + ":" + user;
        if (seen.has(key)) continue;
        seen.add(key);
        all.push({ user, assistant });
      }
      if (!data[1]) return all.length ? all : null;
      if (data[1] === cursor || page === 9) return null;
      cursor = data[1];
    }
    return null;
  }
  window.addEventListener("message", async event => {
    if (event.source !== window || event.origin !== origin) return;
    const message = event.data;
    if (message?.channel !== channel || message?.direction !== "request" ||
        !/^[a-z0-9]{16}$/i.test(message.id || "") ||
        !/^[a-zA-Z0-9_-]{12,80}$/.test(message.requestId || "")) return;
    let turns = null;
    try { turns = await retrieve("c_" + message.id); } catch (_) {}
    window.postMessage({ channel, direction:"response", requestId:message.requestId, turns }, origin);
  });
})();
