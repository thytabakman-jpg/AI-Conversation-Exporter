(() => {
  "use strict";

  const { sleep, blocksToMarkdown, sendProgress, checkCancelled, fetchLocal, walkBranch, buildResult, visibleExtras, appendExtras, mergeRecoveredVisuals, register } = globalThis.ChatExport;

  const ROW_SELECTOR = '[data-testid="transcript-row"][data-index]';
  const USER_SELECTOR = '[data-testid="user-message"]';
  const ASSISTANT_SELECTOR = '[data-testid="assistant-message"]';
  const ASSISTANT_TEXT_SELECTOR = ".standard-markdown";
  const SCROLL_SELECTOR = "[data-autoscroll-container]";
  const CONVERSATION_ATTRIBUTE = "data-chat-input-conversation";
  const CONVERSATION_ID_PATTERN = /\/chat\/([a-f0-9-]{36})(?:[/?#]|$)/i;
  // Message action bars, copy buttons, icons and screen-reader-only labels.
  const NOISE_SELECTOR = "button, svg, [aria-hidden='true'], .sr-only";
  const SETTLE_POLL_MS = 120;
  const SETTLE_MAX_MS = 3000;
  const SCROLL_STEP = 0.7;
  const MAX_TOP_ATTEMPTS = 20;

  // ---- Metadata (conversation API) ----

  function conversationId() {
    return location.pathname.match(CONVERSATION_ID_PATTERN)?.[1] ||
      document.querySelector(`[${CONVERSATION_ATTRIBUTE}]`)?.getAttribute(CONVERSATION_ATTRIBUTE) ||
      null;
  }

  async function getJson(path) {
    const response = await fetchLocal(path, {
      headers: { Accept: "application/json" }
    });
    if (!response.ok) throw new Error(`Claude request failed (${response.status}).`);
    return response.json();
  }

  async function* organizationIds() {
    const seen = new Set();
    const lastActive = document.cookie.match(/(?:^|;\s*)lastActiveOrg=([^;]+)/)?.[1];
    if (lastActive) {
      let id;
      try { id = decodeURIComponent(lastActive); } catch (_error) { /* Try the organization list instead. */ }
      if (id) {
        seen.add(id);
        yield id;
      }
    }
    try {
      const organizations = await getJson("/api/organizations");
      for (const organization of Array.isArray(organizations) ? organizations : []) {
        if (organization?.uuid && !seen.has(organization.uuid)) {
          seen.add(organization.uuid);
          yield organization.uuid;
        }
      }
    } catch (_error) {
      checkCancelled();
      // The saved organization may already have been attempted.
    }
  }

  async function fetchConversation(id) {
    let lastError;
    // Try the saved organization first; enumerate others only when needed.
    for await (const organization of organizationIds()) {
      try {
        return await getJson(
          `/api/organizations/${encodeURIComponent(organization)}/chat_conversations/` +
          `${encodeURIComponent(id)}?tree=True&rendering_mode=messages&render_all_tools=true`
        );
      } catch (error) {
        checkCancelled();
        lastError = error;
      }
    }
    throw lastError || new Error("No Claude organization was found for this session.");
  }

  // Follow the branch the user is viewing: walk parents from the current leaf.
  function selectedBranch(conversation) {
    const messages = Array.isArray(conversation?.chat_messages) ? conversation.chat_messages : [];
    const byId = new Map();
    for (const message of messages) {
      if (!message?.uuid || byId.has(message.uuid)) throw new Error("Claude conversation has missing or duplicate message IDs.");
      byId.set(message.uuid, message);
    }
    return walkBranch(conversation?.current_leaf_message_uuid, id => byId.get(id),
      message => message.parent_message_uuid, id => id == null || id === "" || id === "00000000-0000-0000-0000-000000000000")
      .map(([, message]) => message);
  }

  // Only visible text blocks; thinking, tool calls and tool results are skipped.
  function messageText(message, warnings) {
    const blocks = Array.isArray(message?.content) ? message.content : [];
    const intentionallyExcluded = new Set(["thinking", "redacted_thinking", "tool_use", "tool_result"]);
    for (const block of blocks) {
      if (block?.type !== "text" && !intentionallyExcluded.has(block?.type)) warnings.add("Unsupported Claude content was not embedded.");
      if (block?.type === "text" && typeof block.text !== "string") warnings.add("A Claude text block could not be reconstructed.");
    }
    const texts = blocks
      .filter((block) => block?.type === "text" && typeof block.text === "string")
      .map((block) => block.text);
    if (texts.length) return texts.join("\n\n");
    return typeof message?.text === "string" ? message.text : "";
  }

  function attachmentNames(message) {
    const files = [...(message?.attachments || []), ...(message?.files || []), ...(message?.files_v2 || [])];
    return [...new Set(files.map((file) => file?.file_name || file?.name).filter(Boolean))];
  }

  async function collectFromMetadata() {
    const id = conversationId();
    if (!id) throw new Error("No Claude conversation ID was found on this page.");
    const conversation = await fetchConversation(id);
    const messages = [];
    const warnings = new Set();
    let expected = 0;

    for (const raw of selectedBranch(conversation)) {
      const role = raw?.sender === "human" ? "user" : raw?.sender === "assistant" ? "assistant" : null;
      checkCancelled();
      if (!role) continue;
      expected++;
      const attachments = attachmentNames(raw);
      const body = messageText(raw, warnings);
      const markdown = [...attachments.map((name) => `[Attachment: ${name}]`), body].filter(Boolean).join("\n\n");
      if (attachments.length) warnings.add("Attachment contents are not embedded; labels only.");
      if (!markdown.trim()) { warnings.add("A message contained no exportable visible text."); continue; }

      messages.push({
        index: messages.length + 1,
        turnId: raw.uuid,
        messageId: raw.uuid,
        role,
        model: role === "assistant" ? raw.model || conversation.model || null : null,
        markdown,
        text: markdown,
        attachments,
        createdAt: raw.created_at || null
      });
    }

    if (!messages.length) throw new Error("Claude conversation data did not contain exportable messages.");
    const displayed = totalRows();
    if (displayed > expected) warnings.add("The page advertises more rows than the selected metadata path.");
    const byId = new Map(messages.map(m => [m.messageId,m]));
    for (const row of renderedRows()) {
      const id = row.querySelector("[data-turn-key]")?.getAttribute("data-turn-key");
      const target = byId.get(id);
      if (!target) continue;
      for (const root of messageRoots(row)) appendExtras(target, visibleExtras(root));
    }
    return buildResult(messages, expected, displayed, warnings);
  }

  // ---- DOM (virtualized transcript) ----

  function scrollRoot() {
    const container = document.querySelector(SCROLL_SELECTOR);
    if (container && container.scrollHeight > container.clientHeight + 4) return container;
    return document.scrollingElement || document.documentElement;
  }

  function renderedRows() {
    return Array.from(document.querySelectorAll(ROW_SELECTOR));
  }

  // Rows outside the viewport are removed and replaced by spacers, so the
  // total comes from the aria-setsize the transcript advertises.
  function totalRows() {
    const sizes = Array.from(document.querySelectorAll("[role='article'][aria-setsize]"), (article) =>
      Number(article.getAttribute("aria-setsize")) || 0
    );
    return Math.max(renderedRows().length, ...sizes);
  }

  function toMarkdown(root) {
    const clone = root.cloneNode(true);
    clone.querySelectorAll(NOISE_SELECTOR).forEach((node) => node.remove());
    return blocksToMarkdown(clone);
  }

  function messageRoots(row) {
    const user = row.querySelector(USER_SELECTOR);
    if (user) return [user];
    const assistant = row.querySelector(ASSISTANT_SELECTOR);
    return Array.from(assistant?.querySelectorAll?.(ASSISTANT_TEXT_SELECTOR) || []);
  }

  function extractRow(row) {
    const user = row.querySelector(USER_SELECTOR);
    const assistant = row.querySelector(ASSISTANT_SELECTOR);
    let role;
    let markdown;
    let attachments = [];

    if (user) {
      role = "user";
      attachments = Array.from(row.querySelectorAll("img[alt]"), (image) => image.getAttribute("alt")).filter(Boolean);
      markdown = [...attachments.map((name) => `[Image: ${name}]`), toMarkdown(user)].filter(Boolean).join("\n\n");
    } else if (assistant) {
      role = "assistant";
      const roots = assistant.querySelectorAll(ASSISTANT_TEXT_SELECTOR);
      markdown = Array.from(roots, toMarkdown).filter(Boolean).join("\n\n");
    } else {
      return null;
    }
    const extras = messageRoots(row).map(visibleExtras);
    if (!markdown && !extras.some(e => e.svgs.length || e.links.length)) return null;

    const turnKey = row.querySelector("[data-turn-key]")?.getAttribute("data-turn-key") || null;
    const result = {
      index: Number(row.dataset.index),
      turnId: turnKey,
      messageId: turnKey,
      role,
      model: null,
      markdown,
      text: markdown,
      attachments,
      // Only rows whose action bar has rendered carry a <time>.
      createdAt: row.querySelector("time[datetime]")?.getAttribute("datetime") || null
    };
    for (const extra of extras) appendExtras(result, extra);
    return result;
  }

  // Wait until the set of mounted rows and the scroll height stop changing.
  async function settle() {
    const started = Date.now();
    let last = "";
    let stable = 0;
    while (Date.now() - started < SETTLE_MAX_MS) {
      checkCancelled();
      await sleep(SETTLE_POLL_MS);
      const root = scrollRoot();
      const signature = `${renderedRows().map((row) => row.dataset.index).join(",")}|${root.scrollHeight}`;
      if (signature === last) {
        stable += 1;
        if (stable >= 2) return;
      } else {
        stable = 0;
        last = signature;
      }
    }
  }

  async function collectFromDom(loadAll) {
    if (!renderedRows().length) throw new Error("No Claude conversation was found on this page.");
    const root = scrollRoot();
    const originalTop = root.scrollTop;
    const captured = new Map();
    let highestTotal = totalRows();
    const warnings = [];

    const capture = () => {
      highestTotal = Math.max(highestTotal, totalRows());
      for (const row of renderedRows()) {
        const message = extractRow(row);
        if (message) captured.set(message.index, message);
      }
    };
    capture();

    try {
      if (loadAll) {
        // Older messages may be fetched (and prepended) on reaching the top, which
        // shifts row indices. Keep returning to the top until nothing new loads,
        // then sweep downward once with stable indices.
        let lastTotal = -1;
        for (let attempt = 0; attempt < MAX_TOP_ATTEMPTS; attempt += 1) {
          checkCancelled();
          root.scrollTop = 0;
          await settle();
          const total = totalRows();
          const firstIndex = Math.min(...renderedRows().map((row) => Number(row.dataset.index)));
          sendProgress("Loading earlier messages", 0, total);
          if (firstIndex === 0 && total === lastTotal) break;
          lastTotal = total;
        }

        captured.clear();
        highestTotal = totalRows();
        const initialTotal = highestTotal;
        let stuck = 0;
        while (true) {
          checkCancelled();
          capture();
          const total = totalRows();
          sendProgress("Loading", captured.size, total);
          if (captured.size >= total) break;
          if (root.scrollTop + root.clientHeight >= root.scrollHeight - 2) break;
          const before = root.scrollTop;
          root.scrollTop = before + root.clientHeight * SCROLL_STEP;
          await settle();
          if (root.scrollTop <= before) {
            stuck += 1;
            if (stuck >= 3) break;
          } else {
            stuck = 0;
          }
        }
        capture();
        if (highestTotal !== initialTotal || totalRows() !== initialTotal) warnings.push("The advertised Claude transcript size changed during export. Retry when the conversation is stable.");
      }
    } finally {
      root.scrollTop = originalTop;
    }

    return buildResult(Array.from(captured.values()).sort((a, b) => a.index - b.index), highestTotal, totalRows(), warnings, "dom");
  }

  function inspect() {
    return { turns: totalRows(), loaded: renderedRows().length };
  }

  function titleFromPage() {
    const raw = document.title.replace(/\s*[-|–—]\s*Claude\s*$/i, "").trim();
    return raw && raw !== "Claude" ? raw : "Claude Conversation";
  }

  async function collect({ loadAll, recoverVisuals }) {
    if (loadAll) {
      sendProgress("Reading conversation", 0, 1);
      try {
        const result = await collectFromMetadata();
        if (recoverVisuals) {
          try {
            sendProgress("Recovering older rendered visuals", 0, totalRows());
            mergeRecoveredVisuals(result, await collectFromDom(true));
          } catch (_error) { checkCancelled(); result.warnings.push("The optional rendered visual scan could not finish."); }
        }
        return result;
      } catch (_error) {
        checkCancelled();
        sendProgress("Metadata unavailable; loading page rows", 0, totalRows());
        const result = await collectFromDom(true);
        result.warnings = [...result.warnings, "Metadata verification unavailable; DOM fallback used."];
        return result;
      }
    }
    return collectFromDom(loadAll);
  }

  register({
    name: "Claude",
    assistantLabel: "Claude",
    title: titleFromPage,
    inspect,
    collect
  });
})();
