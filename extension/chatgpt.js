// AI navigation: ChatGPT-specific capture adapter. Inspect selectors and
// selected-branch metadata handling before DOM virtualization recovery;
// verify export completeness and warning paths in tests/export.test.js.
(() => {
  "use strict";

  const { sleep, blocksToMarkdown, toIsoTimestamp, sendProgress, isCancelled, checkCancelled, fetchLocal, walkBranch, buildResult, visibleExtras, referenceExtras, appendExtras, mergeRecoveredVisuals, register } = globalThis.ChatExport;

  const TURN_SELECTOR = "#thread section[data-turn-id][data-turn]";
  const MESSAGE_SELECTOR = "[data-message-author-role]";
  const SCROLL_SELECTOR = "[data-scroll-root]";
  const WAIT_PER_TURN_MS = 2500;
  const CONVERSATION_ID_PATTERN = /\/c\/([a-f0-9-]{36})(?:[/?#]|$)/i;
  const EXPORTABLE_METADATA_CONTENT_TYPES = new Set(["text", "multimodal_text", "code"]);

  // Internal processing records do not belong to the visible conversation.
  const INTERNAL_METADATA_TYPES = new Set(["thoughts", "reasoning_recap", "analysis", "tool_call", "tool_result"]);

  function extractMessage(turn, message = turn.querySelector(MESSAGE_SELECTOR)) {
    if (!message) return null;
    const role = message.dataset.messageAuthorRole || turn.dataset.turn || "unknown";
    const markdownRoot = message.querySelector(".markdown") ||
      message.querySelector('[data-testid="collapsible-user-message-content"]') || message;
    const attachments = Array.from(message.querySelectorAll("img[alt]"))
      .map((image) => image.getAttribute("alt"))
      .filter(Boolean);
    const text = markdownRoot.innerText ?? markdownRoot.textContent ?? "";
    // Plain user prompts can contain meaningful indentation, blank lines and code.
    const plainUser = role === "user" && !markdownRoot.querySelector("a, pre, code, img, table, ul, ol, blockquote, strong, em, b, i, h1, h2, h3, h4, h5, h6");
    let markdown = plainUser ? text : blocksToMarkdown(markdownRoot);
    for (const name of attachments) {
      const label = `[Image: ${name}]`;
      if (!markdown.includes(label)) markdown = markdown ? `${label}\n\n${markdown}` : label;
    }
    const extras = visibleExtras(markdownRoot);
    if (!markdown && !attachments.length && !extras.svgs.length && !extras.links.length) return null;
    const result = {
      index: Number((turn.dataset.testid || turn.getAttribute("data-testid") || "").match(/(\d+)$/)?.[1]) || 0,
      turnId: turn.dataset.turnId,
      messageId: message.dataset.messageId || null,
      role,
      model: message.dataset.messageModelSlug || null,
      markdown,
      text,
      attachments
    };
    appendExtras(result, extras);
    return result;
  }

  function inspect() {
    const turns = Array.from(document.querySelectorAll(TURN_SELECTOR));
    return { turns: turns.length, loaded: turns.filter((turn) => turn.querySelector(MESSAGE_SELECTOR)).length };
  }

  async function waitForMessage(turn) {
    const started = Date.now();
    while (!isCancelled() && Date.now() - started < WAIT_PER_TURN_MS) {
      const result = extractMessage(turn);
      if (result) return result;
      await sleep(80);
    }
    return null;
  }

  async function collectAll(loadAll) {
    const turns = Array.from(document.querySelectorAll(TURN_SELECTOR));
    if (!turns.length) throw new Error("No ChatGPT conversation was found on this page.");
    const scrollRoot = document.querySelector(SCROLL_SELECTOR);
    const originalTop = scrollRoot?.scrollTop || 0;
    const messages = new Map();
    const positions = new Map(turns.map((turn, index) => [turn, index + 1]));

    // During scrolling, inspect only mounted message nodes, not every empty shell.
    const captureMounted = () => {
      const mounted = document.querySelectorAll(`${TURN_SELECTOR} ${MESSAGE_SELECTOR}`);
      for (const node of mounted) {
        const turn = node.closest(TURN_SELECTOR);
        if (!positions.has(turn) || messages.has(turn.dataset.turnId)) continue;
        const message = extractMessage(turn);
        if (message) messages.set(message.turnId, { ...message, index: positions.get(turn) });
      }
    };

    const captureLoaded = (refresh = false) => {
      for (const [index, turn] of turns.entries()) {
        if (!refresh && messages.has(turn.dataset.turnId)) continue;
        const message = extractMessage(turn);
        if (message) messages.set(message.turnId, { ...message, index: index + 1 });
      }
    };
    captureLoaded();

    try {
      if (loadAll) {
        for (let index = 0; index < turns.length; index += 1) {
          checkCancelled();
          const turn = turns[index];
          if (!messages.has(turn.dataset.turnId)) {
            turn.scrollIntoView({ block: "center", behavior: "instant" });
            const message = await waitForMessage(turn);
            if (message) messages.set(message.turnId, { ...message, index: index + 1 });
            captureMounted();
          }
          sendProgress("Loading", messages.size, turns.length);
        }
        checkCancelled();
        captureLoaded(true);
      }
    } finally {
      if (scrollRoot) scrollRoot.scrollTo({ top: originalTop, behavior: "instant" });
    }

    const finalTurns = Array.from(document.querySelectorAll(TURN_SELECTOR));
    const initialIds = turns.map(turn => turn.dataset.turnId);
    const finalIds = finalTurns.map(turn => turn.dataset.turnId);
    const warnings = [];
    if (initialIds.length !== finalIds.length || initialIds.some((id, index) => id !== finalIds[index])) warnings.push("The displayed turn list changed during export. Retry when the conversation is stable.");
    return buildResult(Array.from(messages.values()).sort((a, b) => a.index - b.index), initialIds.length, new Set([...initialIds, ...finalIds]).size, warnings, "dom");
  }

  function conversationIdFromUrl() {
    return location.pathname.match(CONVERSATION_ID_PATTERN)?.[1] || null;
  }

  async function fetchConversationMetadata(conversationId) {
    const path = `/backend-api/conversation/${encodeURIComponent(conversationId)}`;
    let response = await fetchLocal(path);
    if (response.ok) {
      return response.json();
    }
    if (![401, 403, 404].includes(response.status)) {
      throw new Error(`Conversation metadata request failed (${response.status}).`);
    }

    // Some ChatGPT deployments require the same short-lived bearer token used
    // by the web app. Unauthenticated requests may deliberately return 404.
    // Keep the token only in this function and never log or export it.
    const sessionResponse = await fetchLocal("/api/auth/session");
    if (!sessionResponse.ok) throw new Error("ChatGPT session metadata was unavailable.");
    const session = await sessionResponse.json();
    if (!session.accessToken) throw new Error("ChatGPT session did not provide an access token.");
    response = await fetchLocal(path, {
      headers: { Authorization: `Bearer ${session.accessToken}` }
    });
    if (!response.ok) throw new Error(`Conversation metadata request failed (${response.status}).`);
    return response.json();
  }

  function messageContent(message) {
    const content = message?.content || {};
    const attachments = new Set();
    const warnings = [];
    const parts = [];
    for (const file of Array.isArray(message?.metadata?.attachments) ? message.metadata.attachments : []) {
      const name = file?.name || file?.file_name;
      if (typeof name === "string" && name) attachments.add(name);
      else warnings.push("An unnamed attachment was not embedded.");
    }
    if (typeof content.text === "string") parts.push(content.text);
    else if (Array.isArray(content.parts)) {
      for (const part of content.parts) {
        if (typeof part === "string") parts.push(part);
        else if (typeof part?.text === "string") parts.push(part.text);
        else if (typeof part?.content === "string") parts.push(part.content);
        else if (typeof part?.name === "string") attachments.add(part.name);
        else {
          parts.push("[Non-text content not embedded]");
          warnings.push("A non-text content part could not be reconstructed.");
        }
      }
    } else warnings.push("Unrecognized message content structure.");
    if (attachments.size) warnings.push("Attachment contents are not embedded; labels only.");
    const text = [...Array.from(attachments, (name) => "[Attachment: " + name + "]"), ...parts].join("\n\n");
    return { text, attachments: [...attachments], warnings };
  }
  function isVisibleMetadataMessage(message) {
    const role = message?.author?.role;
    if (role !== "user" && role !== "assistant") return false;
    const metadata = message.metadata || {};
    if (role === "assistant" && INTERNAL_METADATA_TYPES.has(message.content?.content_type)) return false;
    return !metadata.is_visually_hidden_from_conversation && !metadata.is_hidden &&
      !metadata.hidden && !metadata.is_redacted &&
      !(role === "assistant" && (message.channel === "analysis" || (message.recipient && message.recipient !== "all")));
  }
  function selectedMetadataNodes(metadata) {
    const mapping = metadata?.mapping || {};
    return walkBranch(metadata?.current_node, id => Object.hasOwn(mapping, id) ? mapping[id] : null, node => node.parent);
  }

  function applyTimestampsFromMetadata(result, metadata) {
    const byId = new Map();
    for (const [nodeId, node] of Object.entries(metadata?.mapping || {})) {
      const message = node?.message;
      const timestamp = toIsoTimestamp(message?.create_time);
      if (!timestamp) continue;
      byId.set(nodeId, timestamp);
      if (node?.id) byId.set(node.id, timestamp);
      if (message?.id) byId.set(message.id, timestamp);
    }

    let found = 0;
    for (const message of result.messages) {
      message.createdAt = byId.get(message.messageId) || byId.get(message.turnId) || null;
      if (message.createdAt) found += 1;
    }
    result.timestampStatus = found ? "available" : "unavailable";
  }

  async function collectFromMetadata(includeTimestamps, readMetadata) {
    const conversationId = conversationIdFromUrl();
    if (!conversationId) throw new Error("No conversation ID was found in the current URL.");

    const metadata = await readMetadata(conversationId);
    const messages = [];
    const warnings = new Set();
    const missingEntries = [];
    let expected = 0;
    const selected = selectedMetadataNodes(metadata);
    for (const [nodeId, node] of selected) {
      checkCancelled();
      const raw = node?.message;
      if (!isVisibleMetadataMessage(raw)) continue;
      expected++;
      if (!EXPORTABLE_METADATA_CONTENT_TYPES.has(raw?.content?.content_type)) {
        missingEntries.push({index: expected, turnId: nodeId, messageId: raw.id || node?.id || null, role: raw.author.role, reason: "unconfirmed transcript record; unsupported metadata type (" + String(raw?.content?.content_type || "unknown").replace(/[^a-zA-Z0-9_-]/g,"").slice(0,64) + ")"});
        continue;
      }
      const entry = messageContent(raw);
      entry.warnings.forEach((warning) => warnings.add(warning));
      if (!entry.text.trim()) {
        missingEntries.push({index: expected, turnId: nodeId, messageId: raw.id || node?.id || null, role: raw.author.role, reason: "no exportable metadata text"});
        continue;
      }
      const exported = {
        index: expected,
        turnId: nodeId,
        messageId: raw.id || node?.id || null,
        role: raw.author.role,
        model: raw.metadata?.model_slug || raw.metadata?.model || null,
        markdown: entry.text,
        text: entry.text,
        attachments: entry.attachments
      };
      appendExtras(exported, referenceExtras(raw.metadata));
      messages.push(exported);
    }
    if (!messages.length && !missingEntries.length) throw new Error("Conversation metadata did not contain visible messages.");
    const selectedIds = new Set(selected.flatMap(([id, node]) => [id, node?.message?.id, node?.id]).filter(Boolean));
    const exportedIds = new Set(messages.flatMap((message) => [message.turnId, message.messageId]).filter(Boolean));
    const visible = Array.from(document.querySelectorAll(TURN_SELECTOR));
    const byMessageId = new Map(messages.filter(m => m.messageId).map(m => [m.messageId,m]));
    let unmatchedVisible = 0;
    for (const turn of visible) {
      const node = turn.querySelector(MESSAGE_SELECTOR);
      const id = node?.dataset.messageId;
      if (id && !selectedIds.has(id)) throw new Error("Metadata branch does not match the displayed conversation.");
      if (id && !exportedIds.has(id)) unmatchedVisible++;
      const target = byMessageId.get(id);
      if (target && node?.querySelector) {
        const root = node.querySelector(".markdown") || node.querySelector('[data-testid="collapsible-user-message-content"]') || node;
        appendExtras(target, visibleExtras(root));
      }
    }
    if (visible.length > expected) warnings.add("The page advertises more turn shells than the selected metadata path.");
    if (unmatchedVisible) warnings.add("One or more mounted messages are absent from the exported path.");
    const result = buildResult(messages, expected, Math.max(visible.length, messages.length + unmatchedVisible), warnings);
    result.missingEntries = missingEntries;
    result.expectedMetadata = expected;
    if (includeTimestamps) applyTimestampsFromMetadata(result, metadata);
    return result;
  }

  // Recover only selected, explicitly visible metadata identities. Never guess by order.
  async function recoverMissing(result) {
    const candidates = new Map(result.missingEntries.filter(x => x.messageId).map(x => [x.messageId, x]));
    const recovered = new Map();
    const scan = () => {
      for (const turn of document.querySelectorAll(TURN_SELECTOR)) {
        for (const node of turn.querySelectorAll(MESSAGE_SELECTOR)) {
          const entry = candidates.get(node.dataset.messageId);
          if (!entry) continue;
          const message = extractMessage(turn, node);
          if (!message || entry.role !== message.role) continue;
          const old = recovered.get(entry.messageId);
          if (!old || message.markdown.length >= old.markdown.length) {
            recovered.set(entry.messageId, {...message, index: entry.index, turnId: entry.turnId});
          }
        }
      }
    };
    const root = document.querySelector(SCROLL_SELECTOR);
    const scroll = root && typeof root.scrollTo === "function" ? root : document.scrollingElement;
    const top = scroll?.scrollTop || 0;
    try {
      scan();
      // Force the actual scroll viewport to its top before freezing any shell
      // inventory. Re-sample until the top and discovered shells stabilize.
      if (scroll && scroll.clientHeight > 0 && recovered.size < candidates.size) {
        let stable=0, last="";
        for(let i=0;i<12 && stable<3;i++) {
          checkCancelled();scroll.scrollTo({top:0,behavior:"instant"});
          await sleep(400);checkCancelled();scan();
          const signature=scroll.scrollHeight+":"+Array.from(document.querySelectorAll(TURN_SELECTOR),t=>t.dataset.turnId).join(",");
          stable=signature===last && scroll.scrollTop<=2 ? stable+1 : 0;
          last=signature;
        }
        // Overlap viewport samples so virtualized rows that only mount briefly
        // have a chance to be matched by their exact selected message ID.
        for(let steps=0;steps<2500 && recovered.size<candidates.size;steps++) {
          checkCancelled();
          const position=scroll.scrollTop, bottom=Math.max(0,scroll.scrollHeight-scroll.clientHeight);
          if(position>=bottom-2) {await sleep(450);scan();if(scroll.scrollTop>=Math.max(0,scroll.scrollHeight-scroll.clientHeight)-2)break;}
          scroll.scrollTo({top:Math.min(Math.max(0,scroll.scrollHeight-scroll.clientHeight),scroll.scrollTop+Math.max(1,Math.floor(scroll.clientHeight*.65))),behavior:"instant"});
          await sleep(300);checkCancelled();scan();
          sendProgress("Recovering missing messages",recovered.size,candidates.size);
          if(scroll.scrollTop===position)break;
        }
      }
      for (let pass = 0; pass < 2 && recovered.size < candidates.size; pass++) {
        const ids = Array.from(document.querySelectorAll(TURN_SELECTOR), t => t.dataset.turnId);
        for (const id of pass ? ids.reverse() : ids) {
          checkCancelled();
          const turn = Array.from(document.querySelectorAll(TURN_SELECTOR)).find(t => t.dataset.turnId === id);
          if (!turn) continue;
          turn.scrollIntoView({block: "center", behavior: "instant"});
          const before = recovered.size;
          for (let attempt=0;attempt<10;attempt++) {
            checkCancelled(); await sleep(150); scan();
            if(recovered.size>before || recovered.size===candidates.size) break;
          }
          sendProgress("Recovering missing messages", recovered.size, candidates.size);
          if (recovered.size === candidates.size) break;
        }
      }
    } finally {
      if (scroll) scroll.scrollTo({top, behavior: "instant"});
    }
    for (const entry of result.missingEntries) {
      const found = recovered.get(entry.messageId);
      if (found) result.messages.push(found);
    }
    result.messages.sort((a, b) => a.index - b.index);
    result.missingEntries = result.missingEntries.filter(x => !recovered.has(x.messageId));
    result.missing = Math.max(result.missingEntries.length, result.total - result.messages.length);
    if (recovered.size) result.warnings.push("Recovered " + recovered.size + " missing message(s) from rendered content; fidelity is not independently verified.");
    if (result.missingEntries.length) result.warnings.push("Some selected visible messages remain unrecoverable. See missing-message inventory.");
  }

  async function addTimestamps(result, readMetadata) {
    for (const message of result.messages) message.createdAt = null;
    const conversationId = conversationIdFromUrl();
    if (!conversationId) return;

    try {
      const metadata = await readMetadata(conversationId);
      applyTimestampsFromMetadata(result, metadata);
    } catch (_error) {
      checkCancelled();
      // Timestamp enrichment is optional; the DOM export remains valid.
    }
  }

  function titleFromPage() {
    const raw = document.title.replace(/\s*[-|]\s*ChatGPT\s*$/i, "").trim();
    return raw && raw !== "ChatGPT" ? raw : "ChatGPT Conversation";
  }

  async function collect({ loadAll, includeTimestamps, recoverVisuals }) {
    let result;
    // Keep successful metadata only within this export; a failed request can still
    // be retried once during optional timestamp enrichment as before.
    let cachedMetadata;
    let cachedId;
    const readMetadata = async (id) => {
      if (cachedId === id) return cachedMetadata;
      const metadata = await fetchConversationMetadata(id);
      cachedId = id;
      cachedMetadata = metadata;
      return metadata;
    };
    if (loadAll) {
      sendProgress("Reading metadata", 0, 1);
      try {
        result = await collectFromMetadata(includeTimestamps, readMetadata);
      } catch (error) {
        checkCancelled();
        sendProgress("Metadata unavailable; loading page turns", 0, inspect().turns);
        result = await collectAll(true);
        result.warnings = [...(result.warnings || []), "Metadata verification unavailable; DOM fallback used."];
      }
    } else {
      result = await collectAll(false);
    }

    checkCancelled();
    if (loadAll && result.source === "metadata" && result.missingEntries?.length) {
      try {
        await recoverMissing(result);
        if (includeTimestamps && cachedMetadata) applyTimestampsFromMetadata(result, cachedMetadata);
      } catch (_error) {
        checkCancelled();
        result.warnings.push("Missing-message recovery could not finish.");
      }
    }
    if (loadAll && recoverVisuals && result.source === "metadata") {
      try {
        sendProgress("Recovering older rendered visuals", 0, inspect().turns);
        mergeRecoveredVisuals(result, await collectAll(true));
      }
      catch (_error) { checkCancelled(); result.warnings.push("The optional rendered visual scan could not finish."); }
    }
    if (includeTimestamps && result.source !== "metadata" && result.timestampStatus !== "available") {
      sendProgress("Adding dates", result.messages.length, result.total);
      await addTimestamps(result, readMetadata);
    }
    checkCancelled();
    return result;
  }

  register({
    name: "ChatGPT",
    assistantLabel: "ChatGPT",
    title: titleFromPage,
    inspect,
    collect
  });
})();
