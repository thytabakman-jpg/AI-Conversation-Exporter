// Local DOM adapters for Gemini, Grok, Perplexity and DeepSeek.
// These sites do not expose a shared public conversation export API. Read only
// visible page content; do not fetch private endpoints or persist transcripts.
(() => {
  "use strict";

  const host = location.hostname;
  const configs = {
    "gemini.google.com": {
      name: "Gemini", assistantLabel: "Gemini",
      user: "user-query, [data-message-author-role='user'], [data-testid*='user-message']",
      assistant: "model-response, [data-message-author-role='assistant'], [data-testid*='assistant-message']"
    },
    "grok.com": {
      name: "Grok", assistantLabel: "Grok",
      user: "[data-message-author-role='user'], [data-testid*='user-message'], [data-testid*='message-user'], [class*='message-bubble'][class*='user']",
      assistant: "[data-message-author-role='assistant'], [data-testid*='assistant-message'], [data-testid*='message-assistant'], [class*='message-bubble'][class*='assistant']"
    },
    "www.perplexity.ai": {
      name: "Perplexity", assistantLabel: "Perplexity",
      user: "[data-message-author-role='user'], [data-testid*='thread-question'], [data-testid*='user-query'], [data-testid*='user-message']",
      assistant: "[data-message-author-role='assistant'], [data-testid*='answer'], [data-testid*='assistant-message']"
    },
    "perplexity.ai": {
      name: "Perplexity", assistantLabel: "Perplexity",
      user: "[data-message-author-role='user'], [data-testid*='thread-question'], [data-testid*='user-query'], [data-testid*='user-message']",
      assistant: "[data-message-author-role='assistant'], [data-testid*='answer'], [data-testid*='assistant-message']"
    },
    "chat.deepseek.com": {
      name: "DeepSeek", assistantLabel: "DeepSeek",
      user: "[data-message-author-role='user'], [data-testid*='user-message'], [class*='message'][class*='user']",
      assistant: "[data-message-author-role='assistant'], [data-testid*='assistant-message'], .ds-markdown, [class*='message'][class*='assistant']"
    }
  };
  const config = configs[host];
  if (!config) return;

  const { sleep, blocksToMarkdown, sendProgress, buildResult, visibleExtras, appendExtras, register } = globalThis.ChatExport;
  const contentNoise = "button, [role='button'], svg, [aria-hidden='true'], [class*='copy'], [class*='actions'], [class*='toolbar'], [data-testid*='action']";

  const thinkingSelector = "[data-testid*='thinking' i], [data-testid*='reasoning' i], [aria-label*='thinking' i], [aria-label*='reasoning' i], [class*='thinking' i], [class*='reasoning' i]";
  function visibleThinking(node) {
    let root = node;
    for (let p = node.parentElement, n = 0; p && n < 5; p = p.parentElement, n++) {
      const marker = [p.getAttribute("data-testid"), p.getAttribute("data-message-author-role"), typeof p.className === "string" ? p.className : ""].join(" ");
      if (/(message|response|answer)/i.test(marker)) root = p;
    }
    const blocks = [...root.querySelectorAll(thinkingSelector)].filter(el => {
      const style = getComputedStyle(el);
      return style.display !== "none" && style.visibility !== "hidden" && el.getClientRects().length > 0;
    });
    const leaves = blocks.filter(el => !blocks.some(other => other !== el && other.contains(el)));
    return [...new Set(leaves.map(el => {
      const copy = el.cloneNode(true);
      copy.querySelectorAll("button, [role='button'], svg, [aria-hidden='true']").forEach(x => x.remove());
      return blocksToMarkdown(copy) || (copy.innerText || "").trim();
    }).filter(Boolean))].join("\n\n");
  }

  function nodesFor(selector) {
    const all = [...document.querySelectorAll(selector)];
    // A message wrapper and its inner markdown can match the same selector.
    // Keep the outermost matching wrapper so a single response is not exported twice.
    return all.filter((node, index) => !all.some((other, otherIndex) =>
      index !== otherIndex && other.contains(node)));
  }
  function extractRows() {
    const entries = [];
    for (const [role, selector] of [["user", config.user], ["assistant", config.assistant]]) {
      for (const node of nodesFor(selector)) {
        if (!node.isConnected || node.closest("nav, header, footer, form, [contenteditable='true']")) continue;
        const thinking = role === "assistant" ? visibleThinking(node) : "";
        const clone = node.cloneNode(true);
        clone.querySelectorAll(thinkingSelector).forEach(el => el.remove());
        clone.querySelectorAll(contentNoise).forEach(el => el.remove());
        const text = (clone.innerText || clone.textContent || "").trim();
        if (!text) continue;
        const content = clone.querySelector(".ds-markdown, .markdown, [class*='markdown'], [class*='message-content'], [data-testid*='content']") || clone;
        const markdown = blocksToMarkdown(content) || (content.innerText || content.textContent || "").trim();
        if (!markdown) continue;
        const id = node.getAttribute("data-message-id") || node.getAttribute("data-id") ||
          node.id || null;
        const time = node.querySelector("time[datetime]")?.getAttribute("datetime") ||
          node.getAttribute("data-created-at") || null;
        entries.push({ node, role, id, text, markdown, thinking, createdAt: time, attachments: [...clone.querySelectorAll("img[alt]")].map(img => img.alt).filter(Boolean) });
      }
    }
    entries.sort((a, b) => {
      const relation = a.node.compareDocumentPosition(b.node);
      return relation & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : relation & Node.DOCUMENT_POSITION_PRECEDING ? 1 : 0;
    });
    // Give repeated identical messages separate occurrence keys while avoiding
    // re-adding the same mounted rows on each scroll pass.
    const occurrences = new Map();
    return entries.map((entry, index) => {
      const base = entry.role + "\u0000" + entry.text;
      const occurrence = (occurrences.get(base) || 0) + 1;
      occurrences.set(base, occurrence);
      const key = entry.id ? entry.role + ":" + entry.id : base + "\u0000" + occurrence;
      return { ...entry, key, index: index + 1 };
    });
  }
  function getScroller() {
    const candidates = [document.scrollingElement, ...document.querySelectorAll("main, [data-scroll-root], [data-scroll-container], [class*='scroll']")].filter(Boolean);
    return candidates.filter(el => el.scrollHeight > el.clientHeight + 100)
      .sort((a, b) => b.scrollHeight - a.scrollHeight)[0] || document.scrollingElement;
  }
  function scrollTopOf(el) { return el === document.scrollingElement ? window.scrollY : el.scrollTop; }
  function setScroll(el, value) {
    if (el === document.scrollingElement) window.scrollTo(0, value);
    else el.scrollTop = value;
  }
  function title() {
    const raw = document.querySelector("main h1")?.innerText || document.title || config.name + " conversation";
    return raw.replace(/\s*[|·-]\s*(Gemini|Grok|Perplexity|DeepSeek).*$/i, "").trim() || config.name + " conversation";
  }
  function inspect() {
    const rows = extractRows();
    return { turns: rows.length, loaded: rows.length };
  }
  async function collect({ loadAll }) {
    const first = extractRows();
    if (!first.length) throw new Error("No " + config.name + " conversation messages were recognized. Check that a conversation is open and reload the tab.");
    const messages = new Map();
    const capture = () => {
      for (const row of extractRows()) {
        if (messages.has(row.key)) continue;
        const message = { index: row.index, turnId: row.id, messageId: row.id, role: row.role, model: null, markdown: row.markdown, text: row.text, attachments: row.attachments };
        if (row.createdAt) message.createdAt = row.createdAt;
        if (row.thinking) message.thinking = row.thinking;
        appendExtras(message, visibleExtras(row.node));
        messages.set(row.key, message);
      }
    };
    const scroller = getScroller();
    const originalTop = scrollTopOf(scroller);
    if (loadAll && scroller) {
      setScroll(scroller, 0);
      await sleep(450);
      capture();
      let previousCount = messages.size;
      let stable = 0;
      const step = Math.max(250, Math.floor(scroller.clientHeight * 0.7));
      for (let n = 0; n < 600 && stable < 5; n++) {
        const before = scrollTopOf(scroller);
        setScroll(scroller, Math.min(scroller.scrollHeight, before + step));
        await sleep(180);
        capture();
        if (messages.size === previousCount && scrollTopOf(scroller) === before) stable++;
        else stable = 0;
        previousCount = messages.size;
        if (n % 8 === 0) sendProgress("Reading rendered conversation", messages.size, Math.max(messages.size, first.length));
        if (scrollTopOf(scroller) + scroller.clientHeight >= scroller.scrollHeight - 2 && messages.size === previousCount) stable++;
      }
      setScroll(scroller, originalTop);
    } else {
      capture();
    }
    // A virtualized conversation can mount later messages before earlier ones.
    // DOM scrolling alone cannot establish server order; do not imply certainty.
    const ordered = [...messages.values()];
    ordered.forEach((message, i) => { message.index = i + 1; });
    const warnings = [
      config.name + " export reads rendered page content. The site does not provide a verified full-history export through this extension.",
      "The page may omit unloaded, collapsed, or rich interactive content; review the transcript before relying on it."
    ];
    if (!loadAll) warnings.push("Only messages rendered when export began were collected.");
    else if (messages.size >= 600) warnings.push("The rendered-message scan may have reached its safety limit; completeness is unverified.");
    return buildResult(ordered, ordered.length, ordered.length, warnings, "dom");
  }

  register({ name: config.name, assistantLabel: config.assistantLabel, title, inspect, collect });
})();
