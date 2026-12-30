// Opportunistic, same-origin conversation retrieval. Never stores credentials.
// Structured data is used only when the response shape and message inventory validate.
(() => {
  "use strict";
  const host = location.hostname;
  const idFromPath = (pattern) => location.pathname.match(pattern)?.[1] || null;
  const safeId = id => typeof id === "string" && /^[a-zA-Z0-9_-]{8,100}$/.test(id);
  const roleOf = raw => {
    const role = String(raw?.sender || raw?.role || raw?.author?.role || "").toLowerCase();
    return ["human", "user"].includes(role) ? "user" :
      ["assistant", "grok", "ai", "bot", "model"].includes(role) ? "assistant" : null;
  };
  const textOf = raw => {
    const direct = raw?.message ?? raw?.content ?? raw?.text;
    if (typeof direct === "string" && direct.trim()) return direct;
    if (Array.isArray(direct)) {
      const parts = direct.map(p => typeof p === "string" ? p : p?.text ?? p?.content ?? "");
      if (parts.every(p => typeof p === "string") && parts.some(p => p.trim())) return parts.join("\n");
    }
    const fragments = Array.isArray(raw?.fragments) ? raw.fragments : Array.isArray(raw?.outputChunks) ? raw.outputChunks : [];
    return fragments.filter(f => !/thinking|reasoning/i.test(f?.type || f?.channel || ""))
      .map(f => f?.content ?? f?.text?.text ?? f?.text ?? "").filter(x => typeof x === "string").join("\n").trim();
  };
  const normalize = raw => {
    if (!Array.isArray(raw) || !raw.length || raw.length > 20000) return null;
    const messages = [];
    for (const item of raw) {
      const role = roleOf(item), markdown = textOf(item);
      if (!role || !markdown.trim()) return null; // Never silently discard server messages.
      const id = item.responseId || item.messageId || item.id || null;
      const createdAt = item.createTime || item.createdAt || item.created_at || null;
      const message = { index: messages.length + 1, turnId: id, messageId: id, role,
        model: null, markdown, text: markdown, attachments: [] };
      if (createdAt) message.createdAt = createdAt;
      messages.push(message);
    }
    return messages;
  };
  async function request(path, options = {}) {
    if (!path.startsWith("/") || path.startsWith("//")) throw Error("Invalid local path");
    const signal = AbortSignal.timeout(15000);
    const response = await fetch(location.origin + path, {
      credentials: "include", redirect: "error", signal,
      headers: { accept: "application/json", ...(options.body ? { "content-type": "application/json" } : {}) },
      ...options
    });
    if (!response.ok) throw Error("Structured retrieval HTTP " + response.status);
    const data = await response.json();
    if (!data || typeof data !== "object") throw Error("Unexpected structured response");
    return data;
  }
  async function gemini() {
    if (host !== "gemini.google.com") return null;
    const id = idFromPath(/^\/app\/([a-f0-9]{16})\b/i);
    if (!id) return null;
    const requestId = "r" + crypto.randomUUID().replace(/-/g, "");
    const channel = "CHAT_EXPORT_GEMINI_V1";
    const turns = await new Promise(resolve => {
      const timeout = setTimeout(() => { window.removeEventListener("message", receive); resolve(null); }, 18000);
      function receive(event) {
        if (event.source !== window || event.origin !== location.origin ||
            event.data?.channel !== channel || event.data?.direction !== "response" ||
            event.data?.requestId !== requestId) return;
        clearTimeout(timeout);
        window.removeEventListener("message", receive);
        resolve(event.data.turns);
      }
      window.addEventListener("message", receive);
      window.postMessage({channel, direction:"request", requestId, id}, location.origin);
    });
    if (!Array.isArray(turns) || !turns.length || turns.length > 20000) return null;
    const raw = [];
    for (const turn of turns) {
      if (typeof turn?.user !== "string" || typeof turn?.assistant !== "string") return null;
      raw.push({role:"user", content:turn.user}, {role:"assistant", content:turn.assistant});
    }
    return normalize(raw);
  }
  async function grok() {
    if (host !== "grok.com") return null;
    const id = idFromPath(/^\/(?:chat|c)\/([a-zA-Z0-9_-]+)/);
    if (!safeId(id)) return null;
    const nodes = await request("/rest/app-chat/conversations/" + id + "/response-node?includeThreads=true");
    const responseNodes = nodes.responseNodes || [];
    if (!Array.isArray(responseNodes) || responseNodes.some(n => !safeId(n?.responseId))) return null;
    const responseIds = responseNodes.map(n => n.responseId);
    if (new Set(responseIds).size !== responseIds.length) return null;
    if (!responseIds.length || responseIds.length > 20000) return null;
    const data = await request("/rest/app-chat/conversations/" + id + "/load-responses", {
      method: "POST", body: JSON.stringify({ responseIds })
    });
    const raw = data.responses;
    if (!Array.isArray(raw) || raw.length !== responseIds.length) return null;
    const byId = new Map(raw.map(item => [item.responseId, item]));
    if (byId.size !== responseIds.length || responseIds.some(id => !byId.has(id))) return null;
    return normalize(responseIds.map(responseId => byId.get(responseId)));
  }
  async function deepseek() {
    if (host !== "chat.deepseek.com") return null;
    const id = idFromPath(/^\/(?:a\/)?chat\/s\/([a-zA-Z0-9_-]+)/);
    if (!safeId(id)) return null;
    // Cookie-only request. Never read localStorage, cookies, or token-bearing API responses.
    const data = await request("/api/v0/chat/history_messages?chat_session_id=" + encodeURIComponent(id));
    const biz = data?.data?.biz_data || data?.biz_data || data?.data || data;
    if (biz.cache_control === "MERGE") return null;
    return normalize(biz.chat_messages);
  }
  async function perplexity() {
    if (host !== "perplexity.ai" && host !== "www.perplexity.ai") return null;
    const id = idFromPath(/^\/search\/([a-zA-Z0-9_-]+)/);
    if (!safeId(id)) return null;
    // API versions and entry structures vary. Use only verified role-bearing records.
    const params = new URLSearchParams({ with_parent_info: "true",
      with_schematized_response: "true", version: "2.18", source: "default",
      limit: "100", offset: "0", from_first: "true" });
    let cursor = null, messages = [], seen = new Set();
    for (let page = 0; page < 100; page++) {
      if (cursor) params.set("cursor", cursor);
      const data = await request("/rest/thread/" + id + "?" + params.toString());
      const raw = data.messages || data.entries;
      const parsed = normalize(raw);
      if (!parsed) return null;
      for (const item of parsed) {
        if (!item.messageId) return null;
        if (!seen.has(item.messageId)) { seen.add(item.messageId); messages.push(item); }
      }
      if (!data.next_cursor) break;
      if (data.next_cursor === cursor || page === 99) return null;
      cursor = data.next_cursor;
      params.delete("offset"); params.delete("from_first");
    }
    return messages.length ? messages.map((m,i) => ({ ...m, index: i+1 })) : null;
  }
  globalThis.ChatExportStructuredHistory = {
    async collect() {
      try {
        const messages = await (host === "gemini.google.com" ? gemini() :
          host === "grok.com" ? grok() :
          host === "chat.deepseek.com" ? deepseek() :
          host.endsWith("perplexity.ai") ? perplexity() : Promise.resolve(null));
        if (!messages?.length) return null;
        return globalThis.ChatExport.buildResult(messages, messages.length, messages.length,
          ["Structured endpoint returned records, but server-side total and branch completeness remain unverified."], "metadata");
      } catch (_) { return null; } // Existing DOM collector remains available.
    }
  };
})();
