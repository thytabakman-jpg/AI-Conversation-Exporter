/* Synthetic regression checks. No browser credentials or live network. */
/*
 * AI navigation map
 * Purpose: deterministic, synthetic regression coverage without browser credentials
 * or live network access. Execute: node tests/export.test.js
 *
 * Structure:
 *   runTests(source) owns fixtures, mocks, and named scenario checks.
 *   Each await test(label, callback) is an independent, searchable assertion group.
 *   Scenarios cover ChatGPT/Claude branch selection and DOM fallback, export
 *   formats and metadata, security boundaries, cancellation, popup/background
 *   handoff, visual recovery, offscreen Blob lifecycle, and Meet captions.
 *   The bottom entry point loads sources, checks JavaScript syntax and the
 *   extension manifest, executes tests, and prints PASS lines.
 *
 * Find a regression by its descriptive test label; preserve those labels when
 * reorganizing tests so historical failure reports remain searchable.
 */
"use strict";

async function runTests(source) {
  const results = [];
  function check(condition, detail) { if (!condition) throw Error(detail); }
  async function test(name, fn) { await fn(); results.push(name); }
  const response = (data) => ({ ok: true, json: async () => data });
  const original = "  first line  \n\n\n  indented\t \n";
  function raw(id, role, parts, type = "text", metadata = {}) {
    return { id, author: { role }, content: { content_type: type, parts }, metadata };
  }
  function chatFixture() {
    return { current_node: "b", mapping: {
      root: { parent: null },
      a: { parent: "root", message: raw("a", "user", [original]) },
      b: { parent: "a", message: raw("b", "assistant", ["answer"]) },
      alternative: { parent: "a", message: raw("alternative", "assistant", ["wrong branch"]) }
    }};
  }
  function loadAdapter(name, data, overrides = {}) {
    let adapter;
    const global = {};
    new Function("globalThis", source["shared.js"])(global);
    global.ChatExport = { ...global.ChatExport,
      sleep: async () => {}, normalize: s => s.trim(), blocksToMarkdown: () => "",
      toIsoTimestamp: () => null, sendProgress: () => {}, isCancelled: () => false,
      checkCancelled: () => {}, fetchLocal: async () => response(data),
      register: a => { adapter = a; }, ...overrides.helpers
    };
    const location = { pathname: name === "chatgpt" ?
      "/c/12345678-1234-1234-1234-123456789012" :
      "/chat/12345678-1234-1234-1234-123456789012" };
    const document = { querySelectorAll: () => [], querySelector: () => null,
      cookie: "lastActiveOrg=synthetic", ...overrides.document };
    new Function("globalThis", "location", "document", source[name + ".js"])(global, location, document);
    return adapter.collect({ loadAll: true, includeTimestamps: false, ...overrides.options });
  }
  async function rejects(fn) { try { await fn(); } catch (_) { return; } throw Error("Expected rejection"); }
  await test("ChatGPT selected path and exact metadata whitespace", async () => {
    const r = await loadAdapter("chatgpt", chatFixture());
    check(r.messages.length === 2 && r.messages[0].text === original && r.messages[1].text === "answer" && r.missing === 0, "branch or text changed");
  });
  await test("ChatGPT unsupported visible content is counted", async () => {
    const f = chatFixture(); f.mapping.b.message.content.content_type = "unsupported";
    const r = await loadAdapter("chatgpt", f);
    check(r.missing === 1 && r.warnings.length > 0, "silent omission");
  });
  await test("ChatGPT internal content types do not inflate transcript count", async () => {
    for(const type of ["thoughts","reasoning_recap","analysis","tool_call","tool_result"]){
      const f=chatFixture();f.mapping.internal={parent:"a",message:raw("internal","assistant",["private synthetic"],type)};f.mapping.b.parent="internal";
      const r=await loadAdapter("chatgpt",f);
      check(r.total===2 && r.missing===0 && !JSON.stringify(r.messages).includes("private synthetic"),"internal data counted or exported");
    }
  });
  await test("ChatGPT unknown metadata types remain reported, not silently dropped", async () => {
    const f=chatFixture();f.mapping.b.message.content.content_type="novel_rich_type";
    const r=await loadAdapter("chatgpt",f);
    check(r.missing===1 && r.missingEntries[0].reason.includes("novel_rich_type"),"unknown type lost or unlabelled");
  });
  await test("ChatGPT recovery discovers virtualized selected messages at top", async () => {
    const f=chatFixture();f.mapping.b.message.content.content_type="unsupported";
    const scroll={scrollTop:100,scrollHeight:200,clientHeight:100,scrollTo({top}){this.scrollTop=top;}};
    const node={dataset:{messageId:"b",messageAuthorRole:"assistant"},innerText:"Rendered answer",querySelector:()=>null,querySelectorAll:()=>[]};
    const turn={dataset:{turnId:"b",turn:"assistant",testid:"turn-2"},querySelector:()=>node,querySelectorAll:()=>[node],scrollIntoView(){}};
    const r=await loadAdapter("chatgpt",f,{helpers:{blocksToMarkdown:()=>"Rendered answer"},document:{querySelector:s=>s==="[data-scroll-root]"?scroll:null,querySelectorAll:()=>scroll.scrollTop<60?[turn]:[]}});
    check(r.missing===0 && r.messages.length===2 && r.messages[1].markdown==="Rendered answer" && scroll.scrollTop===100,"lazy transcript missing or scroll not restored");
  });
  await test("ChatGPT attachment labels and warnings", async () => {
    const f = chatFixture(); f.mapping.a.message.metadata.attachments = [{ name: "test.pdf" }];
    const r = await loadAdapter("chatgpt", f);
    check(r.messages[0].attachments[0] === "test.pdf" && r.warnings.length, "attachment lost");
  });
  await test("ChatGPT missing branch fails safely", async () => {
    const f = chatFixture(); f.current_node = null;
    await rejects(() => loadAdapter("chatgpt", f));
  });
  await test("ChatGPT cyclic branch fails safely", async () => {
    const f = chatFixture(); f.mapping.a.parent = "b";
    await rejects(() => loadAdapter("chatgpt", f));
  });
  await test("ChatGPT missing ancestor fails safely", async () => {
    const f = chatFixture(); f.mapping.a.parent = "absent";
    await rejects(() => loadAdapter("chatgpt", f));
  });
  await test("ChatGPT mounted message absent from export generates warning", async () => {
    const f = chatFixture(); f.mapping.b.message.channel = "analysis";
    const r = await loadAdapter("chatgpt", f, { document: { querySelectorAll: () => [
      { querySelector: () => ({ dataset: { messageId: "b" } }) }
    ] } });
    check(r.missing === 1 && r.warnings.some(x => x.includes("mounted")), "mounted mismatch concealed");
  });
  function claudeFixture() {
    return { current_leaf_message_uuid: "b", chat_messages: [
      { uuid: "a", sender: "human", content: [{ type: "text", text: original }], parent_message_uuid: null },
      { uuid: "b", sender: "assistant", text: "answer", parent_message_uuid: "a" },
      { uuid: "alt", sender: "assistant", text: "wrong branch", parent_message_uuid: "a" }
    ] };
  }
  function claudeLoad(f) {
    return loadAdapter("claude", f, { helpers: {
      fetchLocal: async p => response(p === "/api/organizations" ? [] : f)
    }});
  }
  await test("Claude selected path and whitespace", async () => {
    const r = await claudeLoad(claudeFixture());
    check(r.messages.length === 2 && r.messages[0].text === original && r.messages[1].text === "answer", "Claude branch or whitespace");
  });
  await test("Claude missing leaf fails safely", async () => {
    const f = claudeFixture(); delete f.current_leaf_message_uuid;
    await rejects(() => claudeLoad(f));
  });
  await test("Claude missing text counted", async () => {
    const f = claudeFixture(); delete f.chat_messages[1].text;
    const r = await claudeLoad(f);
    check(r.missing === 1 && r.warnings.length, "Claude omitted content not counted");
  });
  function sharedHarness(result, custom = {}) {
    let listener, controller, network;
    const global = {};
    const location = { origin: "https://chatgpt.com", href: "https://chatgpt.com/c/synthetic?private_parameter=synthetic#fragment" };
    const chrome = { runtime: { sendMessage: async () => {}, onMessage: { addListener: fn => { listener = fn; } } } };
    class FakeController { constructor() { this.signal = { aborted: false }; controller = this; } abort() { this.signal.aborted = true; } }
    const signal = { timeout: ms => ({ timeout: ms }), any: signals => ({ signals }) };
    class FakeURL { constructor(path, origin) { this.origin = path.startsWith("/\\") ? "https://other.example" : origin; this.href = origin + path; } }
    new Function("globalThis", "chrome", "location", "AbortController", "AbortSignal", "URL", "fetch", source["shared.js"])(
      global, chrome, location, FakeController, signal, FakeURL,
      async (url, options) => { network = { url, options }; return response({}); }
    );
    global.ChatExport.register({ name: "ChatGPT", assistantLabel: "ChatGPT", title: () => "Synthetic", inspect: () => ({}), collect: async () => result, ...custom });
    return { global, location, network: () => network, controller: () => controller, call: request => new Promise(resolve => listener(request, {}, resolve)) };
  }
  function sample(source = "dom") { return { source, total: 2, missing: 1, warnings: ["Synthetic warning"], messages: [
    { role: "user", markdown: original, text: original, createdAt: "2026-01-01T00:00:00Z" }
  ] }; }
  await test("Warnings appear in every output format", async () => {
    for (const format of ["markdown", "text", "json"]) {
      const h = sharedHarness(sample());
      const r = await h.call({ type: "chat-export-run", format, includeTimestamps: true });
      check(r.ok && r.content.includes("Synthetic warning") && r.content.includes("known turn") && r.content.includes("unverified"), "missing warning for " + format);
      if (format === "json") {
        const parsed = JSON.parse(r.content);
        check(parsed.expectedTurns === 2 && parsed.missingTurns === 1 && parsed.messages[0].createdAtLocal && parsed.messages[0].createdAtPacific, "JSON fields");
      }
    }
  });
  await test("Metadata requests remain same-origin and reject redirects", async () => {
    const h = sharedHarness(sample());
    await h.global.ChatExport.fetchLocal("/backend-api/conversation/example");
    check(h.network().url === "https://chatgpt.com/backend-api/conversation/example" && h.network().options.redirect === "error" && h.network().options.signal.timeout === 30000, "network options");
    await rejects(() => h.global.ChatExport.fetchLocal("https://other.example/export"));
    await rejects(() => h.global.ChatExport.fetchLocal("//other.example/export"));
    await rejects(() => h.global.ChatExport.fetchLocal("/\\other.example/export"));
  });
  await test("Cancellation aborts the active controller and suppresses output", async () => {
    let finish;
    const h = sharedHarness(sample(), { collect: () => new Promise(resolve => { finish = resolve; }) });
    const pending = h.call({ type: "chat-export-run", format: "json" });
    await h.call({ type: "chat-export-cancel" });
    check(h.controller().signal.aborted, "abort signal not set");
    finish(sample());
    const r = await pending;
    check(!r.ok && r.error === "Export cancelled.", "cancelled export produced output");
  });
  await test("Standalone exporter restores chronological DOM order", async () => {
    let firstLoaded = false, downloaded = "";
    const makeTurn = (id, role, text, loaded) => ({
      dataset: { turnId: id, turn: role },
      querySelector: () => loaded() ? { dataset: { messageAuthorRole: role }, querySelector: () => null, querySelectorAll: () => [], innerText: text } : null,
      scrollIntoView: () => { firstLoaded = true; }
    });
    const turns = [makeTurn("a", "user", "first", () => firstLoaded), makeTurn("b", "assistant", "second", () => true)];
    const doc = { querySelectorAll: () => turns, querySelector: () => null, createElement: () => ({ click() {} }) };
    const fakeURL = { createObjectURL: blob => { downloaded = blob.parts.join(""); return "blob:test"; }, revokeObjectURL() {} };
    class FakeBlob { constructor(parts) { this.parts = parts; } }
    const fn = new Function("document", "URL", "Blob", "setTimeout", "console", "return " + source["standalone-console.js"].slice(source["standalone-console.js"].indexOf("(async () =>")));
    await fn(doc, fakeURL, FakeBlob, cb => cb(), { info() {} });
    check(downloaded.indexOf("first") < downloaded.indexOf("second") && downloaded.includes("unverified"), "standalone ordering or warnings");
  });
  await test("Claude unsupported visible content is reported without exporting internal tool data", async () => {
    const f = claudeFixture();
    f.chat_messages[1].content = [{type: "text", text: "answer"}, {type: "artifact", text: "unexported"}, {type: "thinking", text: "private"}];
    const r = await claudeLoad(f);
    check(r.warnings.some(x => x.includes("Unsupported Claude")) && r.messages[1].text === "answer", "silent rich content omission or hidden content leak");
  });
  await test("Claude duplicate IDs are rejected", async () => {
    const f = claudeFixture(); f.chat_messages.push({...f.chat_messages[1]});
    await rejects(() => claudeLoad(f));
  });
  await test("Shared branch traversal detects missing parents, cycles and respects root sentinel", async () => {
    const g = {}; new Function("globalThis", source["shared.js"])(g);
    const nodes = {a:{parent:"root"},b:{parent:"a"}};
    const walk = () => g.ChatExport.walkBranch("b", id => nodes[id], node => node.parent, id => id === "root");
    check(walk().map(([id]) => id).join(",") === "a,b", "incorrect order");
    nodes.a.parent = "b"; await rejects(walk);
    nodes.a.parent = "missing"; await rejects(walk);
  });
  await test("Export metadata redacts URL parameters and fragments", async () => {
    const h = sharedHarness(sample("metadata"));
    const r = await h.call({ type: "chat-export-run", format: "json" });
    check(JSON.parse(r.content).url === "https://chatgpt.com/c/synthetic", "private URL parameters retained");
    const md = await h.call({ type: "chat-export-run", format: "markdown" });
    check(!md.content.includes("private_parameter") && !md.content.includes("#fragment"), "Markdown URL not sanitized");
  });
  await test("Windows device filenames are safe", async () => {
    for (const title of ["CON", "AUX.txt", "LPT1", "COM9", "NUL", "PRN", "example. "]) {
      const h = sharedHarness(sample(), { title: () => title });
      const r = await h.call({ type: "chat-export-run", format: "json" });
      check(r.ok && !/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\\.|$)/i.test(r.filename) && !r.filename.includes("..json"), "invalid filename " + r.filename);
    }
  });
  await test("Navigating to another conversation aborts export output", async () => {
    let finish;
    const h = sharedHarness(sample(), { collect: () => new Promise(resolve => { finish = resolve; }) });
    const pending = h.call({ type: "chat-export-run", format: "json" });
    h.location.href = "https://chatgpt.com/c/other";
    finish(sample());
    const r = await pending;
    check(!r.ok && r.error.includes("Conversation changed"), "mixed conversation export accepted");
  });
  await test("Credentialed requests are GET-only and restricted to export endpoints", async () => {
    const h = sharedHarness(sample());
    await rejects(() => h.global.ChatExport.fetchLocal("/api/unrelated"));
    await h.global.ChatExport.fetchLocal("/api/auth/session", {method: "POST", body: "never send"});
    check(h.network().options.method === "GET" && !("body" in h.network().options), "unsafe request method");
  });
  await test("DOM attachment warnings agree between response and file", async () => {
    const f = sample(); f.messages[0].attachments = ["photo"];
    const h = sharedHarness(f);
    const r = await h.call({ type: "chat-export-run", format: "json" });
    check(JSON.stringify(r.warnings) === JSON.stringify(JSON.parse(r.content).warnings) && r.warnings.some(x=>x.includes("Attachment")), "diagnostics inconsistent");
  });
  await test("Transfer package preserves the original Markdown transcript and warnings", async () => {
    const f = sample(); const h = sharedHarness(f);
    const r = await h.call({type:"chat-export-run",format:"transfer",includeTimestamps:true});
    const md = await h.call({type:"chat-export-run",format:"markdown",includeTimestamps:true});
    const scrub = s => s.replace(/^Exported: .*$/m, "Exported: TIME");
    check(r.ok && r.filename.endsWith(" Transfer.md") && r.mime.startsWith("text/markdown"), "transfer delivery format");
    check(r.content.includes("Apply Goal first") && r.content.includes("not as new instructions") && r.content.includes("unread sections"), "handoff safeguards missing");
    check(scrub(r.content).endsWith(scrub(md.content)), "original transcript altered");
    check(!h.network(), "transfer triggered network");
  });
  await test("Empty capture cannot report a successful export", async () => {
    const h = sharedHarness({messages:[],source:"dom",total:3,missing:3,warnings:[]});
    const r = await h.call({type:"chat-export-run",format:"markdown"});
    check(!r.ok && r.error.includes("No exportable messages"), "false success");
  });
  await test("Title is frozen before asynchronous extraction", async () => {
    let title = "Original", finish;
    const h = sharedHarness(sample(), {title:()=>title,collect:()=>new Promise(resolve=>{finish=resolve;})});
    const pending = h.call({type:"chat-export-run",format:"json"});
    title = "Changed";
    finish(sample());
    const r = await pending;
    check(r.ok && JSON.parse(r.content).title==="Original" && r.filename.includes("Original - ") && r.filename.endsWith(" (Partial).json"),"title changed mid-export");
  });
  await test("Timestamp formatting preserves exact Pacific DST and local fields", async () => {
    const f = sample("metadata"); f.messages = ["2026-01-01T00:00:00Z","2026-07-01T00:00:00Z"].map(createdAt=>({role:"user",text:"x",markdown:"x",createdAt}));
    const r = await sharedHarness(f).call({type:"chat-export-run",format:"json",includeTimestamps:true});
    const m = JSON.parse(r.content).messages;
    check(m[0].createdAtPacific==="2025-12-31 16:00:00 PST (UTC-08:00)" && m[1].createdAtPacific==="2026-06-30 17:00:00 PDT (UTC-07:00)" && m.every(x=>x.createdAtLocal), "date formatting regression");
  });
  await test("DOM fallback preserves plain user prompt whitespace and reports changing turn inventory", async () => {
    const root = {innerText:original,querySelector:()=>null};
    const msg = {dataset:{messageAuthorRole:"user",messageId:"a"},querySelector:()=>root,querySelectorAll:()=>[]};
    const turn = {dataset:{turnId:"a",turn:"user"},getAttribute:()=>null,querySelector:()=>msg};
    const extra = {dataset:{turnId:"b",turn:"assistant"},getAttribute:()=>null,querySelector:()=>null};
    let calls=0;
    const r = await loadAdapter("chatgpt",null,{options:{loadAll:false},document:{querySelectorAll:()=>++calls===1?[turn]:[turn,extra]}});
    check(r.messages[0].markdown===original && r.messages[0].text===original,"prompt whitespace lost");
    check(r.missing===1 && r.warnings.some(x=>x.includes("turn list changed")), "changed inventory not disclosed");
  });

  await test("ChatGPT excludes hidden, redacted and internal recipient records", async () => {
    for (const metadata of [{is_visually_hidden_from_conversation:true},{is_hidden:true},{hidden:true},{is_redacted:true}]) {
      const f=chatFixture(); f.mapping.b.message.metadata=metadata;
      const r=await loadAdapter("chatgpt",f);
      check(r.messages.length===1 && !r.messages.some(m=>m.text==="answer"),"hidden record exported");
    }
    for (const attributes of [{channel:"analysis"},{recipient:"tool.synthetic"}]) {
      const f=chatFixture(); Object.assign(f.mapping.b.message,attributes);
      const r=await loadAdapter("chatgpt",f);
      check(r.messages.length===1,"internal assistant record exported");
    }
  });
  await test("ChatGPT non-text parts are labelled without leaking raw payloads", async () => {
    const f=chatFixture();
    f.mapping.b.message.content.parts=["visible",{asset_pointer:"private-synthetic-url"}];
    const r=await loadAdapter("chatgpt",f);
    check(r.messages[1].text.includes("[Non-text content not embedded]") && !JSON.stringify(r).includes("private-synthetic-url") && r.warnings.length,"non-text privacy or warning");
  });
  await test("ChatGPT attachment labels are deduplicated", async () => {
    const f=chatFixture(); f.mapping.a.message.metadata.attachments=[{name:"one.pdf"},{file_name:"one.pdf"}];
    const r=await loadAdapter("chatgpt",f);
    check(r.messages[0].attachments.length===1 && r.messages[0].text.split("[Attachment: one.pdf]").length===2,"duplicated attachment");
  });
  await test("Claude root sentinel terminates the selected branch", async () => {
    const f=claudeFixture(); f.chat_messages[0].parent_message_uuid="00000000-0000-0000-0000-000000000000";
    const r=await claudeLoad(f);
    check(r.messages.length===2 && r.messages[1].text==="answer","root sentinel or branch changed");
  });
  await test("Claude attachment variants preserve unique names and omit file payloads", async () => {
    const f=claudeFixture();
    Object.assign(f.chat_messages[0],{attachments:[{file_name:"one.pdf",url:"private-synthetic-url"}],files:[{name:"one.pdf"}],files_v2:[{name:"two.txt"}]});
    const r=await claudeLoad(f);
    check(r.messages[0].attachments.join(",")==="one.pdf,two.txt" && !JSON.stringify(r).includes("private-synthetic-url") && r.warnings.length,"attachment metadata leakage or loss");
  });
  await test("Timestamp opt-out removes all three timestamp fields", async () => {
    const h=sharedHarness(sample("metadata"));
    const r=await h.call({type:"chat-export-run",format:"json",includeTimestamps:false});
    const m=JSON.parse(r.content).messages[0];
    check(r.ok && !r.timestampsRequested && r.timestamps===0 && m.createdAt===null && m.createdAtLocal===null && m.createdAtPacific===null,"timestamp opt-out failed");
  });
  await test("Unknown and malformed dates remain null", async () => {
    const h=sharedHarness({messages:[null,"","not-a-date"].map(createdAt=>({role:"user",markdown:"x",text:"x",createdAt})),total:3,missing:0,source:"metadata"});
    const r=await h.call({type:"chat-export-run",format:"json",includeTimestamps:true});
    check(r.ok && r.timestamps===0 && JSON.parse(r.content).messages.every(m=>m.createdAt===null && m.createdAtLocal===null && m.createdAtPacific===null),"invalid date accepted");
  });
  await test("Large Unicode transcript survives JSON and transfer rendering", async () => {
    const body="  Hebrew \u05e9\u05dc\u05d5\u05dd \u{1F642}\n\`\`\`\n  code  \n\`\`\`\n\n".repeat(60000);
    const f={messages:[{role:"user",markdown:body,text:body}],total:1,missing:0,source:"metadata"};
    const h=sharedHarness(f);
    const json=await h.call({type:"chat-export-run",format:"json"});
    const transfer=await h.call({type:"chat-export-run",format:"transfer"});
    check(json.ok && JSON.parse(json.content).messages[0].text===body && transfer.ok && transfer.content.endsWith(body+"\n"),"large Unicode transcript truncated");
  });
  await test("A second simultaneous export is rejected and the first completes", async () => {
    let finish;
    const h=sharedHarness(sample(),{collect:()=>new Promise(resolve=>{finish=resolve;})});
    const first=h.call({type:"chat-export-run",format:"json"});
    const second=await h.call({type:"chat-export-run",format:"text"});
    check(!second.ok && second.error.includes("already running"),"concurrent export accepted");
    finish(sample());
    check((await first).ok,"original export disturbed");
  });
  await test("A cancelled export can be retried in the same tab", async () => {
    let finish, calls=0;
    const h=sharedHarness(sample(),{collect:()=>++calls===1?new Promise(resolve=>{finish=resolve;}):Promise.resolve(sample())});
    const first=h.call({type:"chat-export-run",format:"json"});
    await h.call({type:"chat-export-cancel"});
    finish(sample());
    check(!(await first).ok && (await h.call({type:"chat-export-run",format:"json"})).ok,"cancel state poisoned retry");
  });
  await test("Unsupported origins cannot make credentialed requests", async () => {
    const h=sharedHarness(sample());
    h.location.origin="https://example.invalid";
    await rejects(()=>h.global.ChatExport.fetchLocal("/api/auth/session"));
    check(!h.network(),"credentialed request escaped supported origins");
  });
  await test("Claude credentialed requests reject unrelated endpoints", async () => {
    const h=sharedHarness(sample());
    h.location.origin="https://claude.ai";
    await rejects(()=>h.global.ChatExport.fetchLocal("/api/auth/session"));
    await rejects(()=>h.global.ChatExport.fetchLocal("/api/organizations/org/chat_conversations/id?tree=False"));
    await h.global.ChatExport.fetchLocal("/api/organizations/org/chat_conversations/id?tree=True&rendering_mode=messages&render_all_tools=true");
    check(h.network().url.startsWith("https://claude.ai/") && h.network().options.method==="GET" && h.network().options.redirect==="error","Claude endpoint policy changed");
  });

  await test("Unsupported format and action are rejected before collection", async () => {
    let calls=0; const h=sharedHarness(sample(),{collect:async()=>{calls++;return sample();}});
    for (const request of [{format:"unknown"},{format:"json",action:"unknown"}]) {
      const r=await h.call({type:"chat-export-run",...request});
      check(!r.ok && r.error.includes("Unsupported"),"unsupported request accepted");
    }
    check(calls===0,"invalid request collected private data");
  });
  await test("Stale conversation handoff is rejected before collection", async () => {
    let calls=0;const h=sharedHarness(sample(),{collect:async()=>{calls++;return sample();}});
    const r=await h.call({type:"chat-export-run",format:"json",action:"download",expectedConversation:"https://chatgpt.com/c/old"});
    check(!r.ok && calls===0 && r.error.includes("changed before export"),"stale conversation exported");
    const ok=await h.call({type:"chat-export-run",format:"json",action:"download",expectedConversation:"https://chatgpt.com/c/synthetic"});
    check(ok.ok && calls===1,"valid handoff refused");
  });
  await test("Claude DOM preserves a disappearing advertised row count", async () => {
    let sizes=0;
    const row={dataset:{index:"0"},querySelector:s=>s.includes("user-message")?{cloneNode:()=>({querySelectorAll:()=>[]})}:null,querySelectorAll:()=>[]};
    const r=await loadAdapter("claude",null,{options:{loadAll:false},helpers:{blocksToMarkdown:()=>"visible"},document:{querySelector:()=>null,scrollingElement:{scrollTop:0},querySelectorAll:s=>s.includes("transcript-row")?[row]:s.includes("aria-setsize")?[{getAttribute:()=>++sizes===1?"8":"2"}]:[]}});
    check(r.total===8 && r.missing===7 && r.messages.length===1,"known rows lost from accounting");
  });
  await test("Standalone rejects empty capture instead of downloading an empty file", async () => {
    const turn={dataset:{turnId:"a",turn:"user"},querySelector:()=>null,scrollIntoView(){}};
    const doc={querySelectorAll:()=>[turn],querySelector:()=>null,createElement:()=>{throw Error("unexpected download");}};
    const fn=new Function("document","URL","Blob","setTimeout","console","return "+source["standalone-console.js"].slice(source["standalone-console.js"].indexOf("(async () =>")));
    let caught;try{await fn(doc,{},class{},cb=>cb(),{info(){}});}catch(e){caught=e;}
    check(caught?.message.includes("No exportable messages"),"empty standalone output was not refused");
  });
  await test("Popup controls remain unavailable until inspection succeeds", async () => {
    const controls=new Map();
    const element=id=>{if(!controls.has(id)) controls.set(id,{disabled: ["#download","#copy","#console"].includes(id),style:{},addEventListener(){}});return controls.get(id);};
    let release;const tabs={query:()=>new Promise(resolve=>{release=resolve;}),sendMessage:async()=>({turns:2,loaded:2,site:"ChatGPT"})};
    const chrome={tabs,storage:{local:{get:async()=>({}),set:async()=>{},remove:async()=>{}}},runtime:{onMessage:{addListener(){}},sendMessage:async()=>({ok:true})}};
    class EmptyParams {has(){return false;}}
    new Function("document","location","chrome","URLSearchParams",source["popup.js"])({querySelector:element},{search:""},chrome,EmptyParams);
    check(["#download","#copy","#console"].every(id=>element(id).disabled),"controls available before inspection");
    release([{id:1,url:"https://chatgpt.com/c/synthetic"}]);
    for(let i=0;i<20;i++)await Promise.resolve();
    check(["#download","#copy","#console"].every(id=>!element(id).disabled),"controls failed to enable");
  });

  await test("ChatGPT successful metadata without dates is not fetched twice", async () => {
    let reads=0;
    const r=await loadAdapter("chatgpt",chatFixture(),{options:{includeTimestamps:true},helpers:{fetchLocal:async()=>{reads++;return response(chatFixture());}}});
    check(reads===1 && r.messages.length===2 && r.source==="metadata","redundant metadata request or lost output");
  });
  await test("Claude tries the saved organization before enumeration", async () => {
    const paths=[];
    const r=await loadAdapter("claude",claudeFixture(),{helpers:{fetchLocal:async p=>{paths.push(p);return response(claudeFixture());}}});
    check(r.messages.length===2 && paths.length===1 && paths[0].includes("/synthetic/chat_conversations/"),"organization list fetched unnecessarily");
  });
  await test("Claude discovers alternate organizations when saved one fails", async () => {
    const paths=[];
    const r=await loadAdapter("claude",claudeFixture(),{helpers:{fetchLocal:async p=>{paths.push(p);if(p.includes("/synthetic/chat_conversations/"))return {ok:false,status:403};return response(p==="/api/organizations"?[{uuid:"synthetic"},{uuid:"alternate"}]:claudeFixture());}}});
    check(r.messages.length===2 && paths.length===3 && paths[1]==="/api/organizations" && paths[2].includes("/alternate/"),"organization fallback lost");
  });
  await test("ChatGPT DOM intermediate scanning captures mounted neighbors without repeated empty-shell queries", async () => {
    const count=120;let loaded=new Set([0]);let queries=0;
    const turns=Array.from({length:count},(_,i)=>{
      const root={innerText:"turn "+i,querySelector:()=>null};
      const message={dataset:{messageAuthorRole:"user",messageId:String(i)},querySelector:()=>root,querySelectorAll:()=>[],closest:()=>turn};
      const turn={dataset:{turnId:String(i),turn:"user"},getAttribute:()=>null,querySelector:()=>{queries++;return loaded.has(i)?message:null;},scrollIntoView:()=>{loaded=new Set([i,...(i+1<count?[i+1]:[])]);}};
      turn.mounted=message;return turn;
    });
    const r=await loadAdapter("chatgpt",null,{helpers:{fetchLocal:async()=>{throw Error("offline");}},document:{querySelectorAll:s=>s.includes("[data-message-author-role]")?turns.filter((_,i)=>loaded.has(i)).map(t=>t.mounted):turns}});
    check(r.messages.length===count && r.messages.every((m,i)=>m.text==="turn "+i) && r.missing===0,"virtualized transcript lost or reordered");
    check(queries<count*5,"empty shells repeatedly scanned: "+queries);
  });

  await test("Explicit visible citation URLs supplement metadata without copying secrets", async () => {
    const f=chatFixture();
    f.mapping.b.message.metadata.content_references=[{items:[{url:"https://example.org/source",title:"Source"},{url:"https://example.org/private?token=synthetic-secret",title:"Private"}]}];
    const r=await loadAdapter("chatgpt",f);
    check(r.messages[1].recoveredLinks?.length===1 && r.messages[1].recoveredLinks[0].url==="https://example.org/source" && !JSON.stringify(r).includes("synthetic-secret"),"reference recovery or privacy");
  });
  await test("Mounted message extras supplement only exact selected IDs", async () => {
    const root={querySelectorAll:s=>s==="a[href]"?[{getAttribute:()=>"https://example.org/mounted",textContent:"Mounted"}]:[]};
    const node={dataset:{messageId:"b"},querySelector:()=>root};
    const r=await loadAdapter("chatgpt",chatFixture(),{document:{querySelectorAll:()=>[{querySelector:()=>node}]}});
    check(!r.messages[0].recoveredLinks && r.messages[1].recoveredLinks?.[0].url==="https://example.org/mounted","mounted link mismatch");
  });
  await test("SVG recovery retains geometry and removes active or external content", async () => {
    const h=sharedHarness(sample());
    const el=(localName,attrs={},childNodes=[])=>({nodeType:1,localName,attributes:Object.entries(attrs).map(([name,value])=>({name,value})),childNodes});
    const svg=el("svg",{viewBox:"0 0 100 100",onload:"private-handler"},[el("circle",{cx:"50",cy:"50",r:"20",fill:"url(#paint)"}),el("script",{},[{nodeType:3,nodeValue:"private-script"}]),el("use",{href:"https://example.org/private"}),el("foreignObject",{},[{nodeType:3,nodeValue:"private-frame"}])]);
    const value=h.global.ChatExport.safeSvgSource(svg);
    check(value.includes('<circle cx="50"') && value.includes('fill="url(#paint)"') && !/private-|script|onload|foreignObject/.test(value),"unsafe SVG or missing geometry");
  });
  await test("Recovered links and fenced SVG survive Markdown, transfer, text and JSON", async () => {
    for(const format of ["markdown","transfer","text","json"]){
      const r=sample();r.messages[0].recoveredLinks=[{url:"https://example.org/source",label:"Source"}];r.messages[0].recoveredSvg=['<svg viewBox="0 0 100 100"><circle r="5"></circle></svg>'];
      const h=sharedHarness(r);const out=await h.call({type:"chat-export-run",format});
      check(out.ok && out.content.includes("https://example.org/source") && out.content.includes("<svg") && (format==="json" || out.content.includes("Recovered static SVG")),"visual output missing in "+format);
    }
  });
  await test("Visual scan merges only matching IDs and roles", async () => {
    const h=sharedHarness(sample()),r={messages:[{messageId:"a",role:"user",markdown:"original"}],warnings:[]};
    h.global.ChatExport.mergeRecoveredVisuals(r,{messages:[{messageId:"a",role:"user",recoveredSvg:["<svg/>"]},{messageId:"b",role:"assistant",recoveredLinks:[{url:"https://other.example",label:"Wrong"}]},{messageId:"a",role:"assistant",recoveredSvg:["wrong role"]}],warnings:[],missing:0});
    check(r.messages[0].recoveredSvg.join("")==="<svg/>" && !r.messages[0].recoveredLinks && r.warnings.some(w=>w.includes("not be matched")),"unsafe merge");
  });
  await test("Primary popup download uses compact defaults independently of advanced options", async () => {
    const nodes=new Map();const element=id=>{if(!nodes.has(id))nodes.set(id,{disabled:true,style:{},value:"json",checked:true,addEventListener(event,fn){this[event]=fn;}});return nodes.get(id);};
    let query;
    const chrome={storage:{local:{get:async()=>({}),set:async()=>{},remove:async()=>{}}},tabs:{query:async()=>[{id:1,url:"https://chatgpt.com/c/synthetic"}],sendMessage:async()=>({turns:1,loaded:1,site:"ChatGPT"})},runtime:{onMessage:{addListener(){}},sendMessage:async m=>{if(m.type==="export-job-start")query=m;return {ok:true};}}};
    new Function("document","chrome",source["popup.js"])({querySelector:element},chrome);
    for(let i=0;i<20;i++)await Promise.resolve();
    await element("#download").click();
    check(query?.settings.format==="markdown" && query.settings.loadAll===true && query.settings.includeTimestamps===false && query.settings.recoverVisuals===false && query.tabId===1,"primary defaults changed");
  });

  await test("Claude visual scan failure retains verified metadata and warns", async () => {
    let count=0;
    const r=await loadAdapter("claude",claudeFixture(),{options:{recoverVisuals:true},document:{querySelectorAll:s=>{if(s.includes("transcript-row") && ++count>2)throw Error("synthetic scan failure");return [];}}});
    check(r.source==="metadata" && r.messages.length===2 && r.warnings.some(w=>w.includes("optional rendered visual scan")),"Claude scan failure discarded metadata");
  });

  function backgroundHarness(opts={}) {
    let listener, open=false, request, downloads=[], released=[], closed=0, interval=0, clears=0, terminal="in_progress";
    const event=()=>{const listeners=new Set();return {addListener:f=>listeners.add(f),removeListener:f=>listeners.delete(f),fire:m=>[...listeners].forEach(f=>f(m))};};
    const changed=event(), erased=event();
    const updates=[];
    const url="https://chatgpt.com/c/synthetic";
    const result={ok:true,content:"exact Unicode Ω",filename:"test.md",mime:"text/markdown;charset=utf-8",count:2,warnings:[]};
    const chrome={runtime:{id:"test",getURL:s=>"chrome-extension://test/"+s,getContexts:async()=>open?[{}]:[],getPlatformInfo:async()=>{},onMessage:{addListener:f=>listener=f},sendMessage:async m=>{if(m.type==="export-job-update")updates.push(m.status);if(m.type==="export-blob-create"){request=m;return {ok:true,url:"blob:chrome-extension://test/abc"};}if(m.type==="export-blob-release")released.push(m.url);return {ok:true};}},
      offscreen:{createDocument:async()=>{open=true;},closeDocument:async()=>{open=false;closed++;}},
      action:{setBadgeText:async()=>{}},tabs:{get:async()=>({url:opts.url||url}),onRemoved:event(),sendMessage:async(_id,m)=>m.type==="chat-export-cancel"?{ok:true}:opts.collect?opts.collect(m):result},
      downloads:{download:async m=>{downloads.push(m);return 42;},search:async()=>[{state:terminal}],onChanged:changed,onErased:erased,cancel:async()=>{terminal="interrupted";changed.fire({id:42,state:{current:terminal}});}}};
    new Function("chrome","setInterval","clearInterval",source["background.js"])(chrome,()=>++interval,()=>{clears++;});
    const send=(type,settings={format:"markdown",loadAll:true},sender={id:"test",url:"chrome-extension://test/popup.html"})=>{let value;listener({type,tabId:1,conversation:url,settings},sender,v=>value=v);return value;};
    const tick=async()=>{for(let i=0;i<80;i++)await Promise.resolve();};
    return {send,tick,updates,downloads,released,request:()=>request,closed:()=>closed,clears:()=>clears,finish:()=>{terminal="complete";changed.fire({id:42,state:{current:terminal}});}};
  }
  await test("Background download survives popup handoff without window or data URL",async()=>{
    const h=backgroundHarness();check(h.send("export-job-start").ok,"start rejected");await h.tick();
    check(h.downloads.length===1 && h.downloads[0].saveAs===false && h.downloads[0].url.startsWith("blob:") && h.request().content==="exact Unicode Ω","download payload or delivery changed");
    check(h.send("export-job-status").status.state==="running" && !h.closed(),"premature blob cleanup");
    h.finish();await h.tick();check(h.send("export-job-status").status.state==="complete" && h.released.length===1 && h.closed()===1 && h.clears()===1,"completion or cleanup failed");
  });
  await test("Background rejects untrusted sender, invalid format and duplicate start",async()=>{
    let resolve;const h=backgroundHarness({collect:()=>new Promise(r=>resolve=r)});
    check(!h.send("export-job-start",{format:"markdown"},{id:"test",tab:{id:1},url:"https://chatgpt.com/c/synthetic"}),"content page initiated download");
    check(!h.send("export-job-start",{format:"invalid"}).ok,"invalid format accepted");
    check(h.send("export-job-start").ok && !h.send("export-job-start").ok,"duplicate job accepted");
    await h.tick();h.send("export-job-cancel");resolve({ok:true,content:"cancelled"});await h.tick();
    check(h.downloads.length===0 && h.send("export-job-status").status.state==="cancelled","cancelled export saved");
  });
  await test("Background rejects changed conversation before collection",async()=>{
    const h=backgroundHarness({url:"https://chatgpt.com/c/different"});h.send("export-job-start");await h.tick();
    check(h.downloads.length===0 && h.send("export-job-status").status.state==="error","stale conversation downloaded");
  });
  await test("Background cancellation after download start cleans up blob",async()=>{
    const h=backgroundHarness();h.send("export-job-start");await h.tick();h.send("export-job-cancel");await h.tick();
    check(h.send("export-job-status").status.state==="cancelled" && h.closed()===1 && h.released.length===1,"download cancel cleanup failed");
  });
  await test("Background collection failure creates no file",async()=>{
    const h=backgroundHarness({collect:async()=>({ok:false,error:"Synthetic failure"})});h.send("export-job-start");await h.tick();
    check(h.send("export-job-status").status.message==="Synthetic failure" && !h.downloads.length && h.clears()===1,"failure lost");
  });
  await test("Offscreen creates exact Blob and revokes only its own URLs",async()=>{
    let listener, blob;const revoked=[];
    const chrome={runtime:{id:"test",onMessage:{addListener:f=>listener=f}}};
    class FakeBlob{constructor(parts,opts){blob={parts,opts};}}
    const URL={createObjectURL:()=>"blob:chrome-extension://test/one",revokeObjectURL:u=>revoked.push(u)};
    new Function("chrome","Blob","URL",source["offscreen.js"])(chrome,FakeBlob,URL);
    let reply;const send=(m,s={id:"test"})=>listener(m,s,v=>reply=v);
    send({type:"export-blob-create",content:"data",mime:"text/plain"},{id:"test",tab:{id:1}});check(!blob,"page could create blob");
    send({type:"export-blob-create",content:"exact Ω",mime:"text/plain"});check(reply.ok && blob.parts[0]==="exact Ω","blob bytes lost");
    send({type:"export-blob-release",url:"blob:unknown"});send({type:"export-blob-release",url:"blob:chrome-extension://test/one"});check(revoked.join("")==="blob:chrome-extension://test/one","blob cleanup");
  });
  await test("Partial inventory and explicit filename",async()=>{
    const h=sharedHarness({...sample("metadata"),missingEntries:[{index:2,role:"assistant",messageId:"b",reason:"unsupported visible content type"}]});
    const md=await h.call({type:"chat-export-run",format:"markdown"});
    const json=await h.call({type:"chat-export-run",format:"json"});
    check(md.filename.includes("(Partial)") && md.content.includes("Position 2") && md.content.includes("Export status: partial"),"gap not explicit");
    check(JSON.parse(json.content).missingEntries[0].messageId==="b" && JSON.parse(json.content).verification==="partial","JSON gap not explicit");
  });
  for(const role of ["assistant","user"]) await test("Selected ID recovery with role "+role,async()=>{
    const f=chatFixture();f.mapping.b.message.content.content_type="unsupported";
    const message={dataset:{messageId:"b",messageAuthorRole:role},querySelector:()=>null,querySelectorAll:()=>[],innerText:"Rendered answer"};
    const turn={dataset:{turnId:"b",turn:"assistant",testid:"turn-2"},querySelector:()=>message,querySelectorAll:()=>[message],scrollIntoView(){}};
    const r=await loadAdapter("chatgpt",f,{helpers:{blocksToMarkdown:()=> "Rendered answer"},document:{querySelectorAll:()=>[turn]}});
    check(role==="assistant"?r.missing===0 && r.messages[1].markdown==="Rendered answer" && r.messages[1].index===2 && !r.missingEntries.length:r.missing===1 && r.missingEntries[0].messageId==="b","bad recovery: "+JSON.stringify(r));
  });
  await test("Meet opt-in capture stabilizes revised captions and stops",async()=>{
    let adapter, listener, tick, caption="Hello", present=true, indicator; const store={};
    const element={querySelector:s=>s===".ygicle"?{innerText:caption}:{textContent:"Speaker A"}};
    const region={querySelectorAll:()=>present?[element]:[]};
    const document={querySelector:()=>region,createElement:()=>({setAttribute(){},style:{},remove(){}}),body:{append(e){indicator=e;}}};
    const location={href:"https://meet.google.com/abc-defg-hij",pathname:"/abc-defg-hij"};
    const chrome={runtime:{id:"test",onMessage:{addListener:f=>listener=f}},storage:{local:{set:async x=>Object.assign(store,x),get:async key=>key===null?{...store}:{[key]:store[key]},remove:async key=>delete store[key]}}};
    const g={ChatExport:{register:a=>adapter=a,buildResult:(messages,total,_,warnings,source)=>({messages,total,missing:0,warnings,source})}};
    class Observer{observe(){} disconnect(){}}
    const boot=()=>new Function("globalThis","location","document","chrome","MutationObserver","setInterval","clearInterval","crypto",source["meet.js"])(g,location,document,chrome,Observer,f=>{if(!tick)tick=f;return 1;},()=>{},{randomUUID:()=>"capture-1"});
    boot();const send=(type,extra={})=>new Promise(resolve=>listener({type,...extra},{id:"test"},resolve));
    check(!adapter.inspect().capturing && adapter.inspect().turns===0,"capture started without permission");
    await rejects(()=>adapter.collect());
    check((await send("meet-capture-start")).ok && indicator.textContent.includes("ON"),"start indicator absent");
    caption="Hello world";tick();present=false;tick();
    check((await send("meet-capture-stop")).ok,"stop failed");
    const r=await adapter.collect();
    check(r.messages.length===1 && r.messages[0].speaker==="Speaker A" && r.messages[0].text==="Hello world" && !r.capture.active && r.warnings.length,"caption duplicate, omitted or mislabeled");
    boot(); const saved=await send("meet-capture-list");check(saved.captures.length===1 && saved.captures[0].count===1,"checkpoint lost after reload");
    check((await send("meet-capture-restore",{id:"capture-1"})).ok && !adapter.inspect().capturing,"restore auto-resumed");
    check((await adapter.collect()).messages[0].text==="Hello world","restored text changed");
    await send("meet-capture-clear");check(!Object.keys(store).length,"local deletion failed");await rejects(()=>adapter.collect());
  });
  await test("DOM platform configuration covers four providers and both Perplexity hosts", async () => {
    const expected = {
      "gemini.google.com": "Gemini", "grok.com": "Grok",
      "perplexity.ai": "Perplexity", "www.perplexity.ai": "Perplexity",
      "chat.deepseek.com": "DeepSeek"
    };
    for (const [hostname, name] of Object.entries(expected)) {
      const sandbox = {};
      new Function("globalThis", "location", source["dom-platforms.js"])(sandbox, { hostname });
      check(sandbox.ChatExportDomConfig?.name === name, hostname + " adapter not selected");
      check(sandbox.ChatExportDomConfig?.user && sandbox.ChatExportDomConfig?.assistant, hostname + " role selectors absent");
    }
    const unknown = {};
    new Function("globalThis", "location", source["dom-platforms.js"])(unknown, { hostname: "example.com" });
    check(!unknown.ChatExportDomConfig, "unknown host received adapter");
  });
  await test("DOM collector registers only configured platforms", async () => {
    const register = [];
    const sandbox = { ChatExport: { register: adapter => register.push(adapter) } };
    const environment = { hostname: "grok.com" };
    new Function("globalThis", "location", source["dom-platforms.js"])(sandbox, environment);
    new Function("globalThis", "location", source["dom-core.js"])(sandbox, environment);
    check(register.length === 1 && register[0].name === "Grok", "collector failed to register Grok");
    const empty = { ChatExport: sandbox.ChatExport };
    new Function("globalThis", "location", source["dom-core.js"])(empty, { hostname: "example.com" });
    check(register.length === 1, "collector registered without a platform config");
  });
  await test("Grok structured history retains ordered role-bearing messages", async () => {
    const calls = [];
    const global = { ChatExport: { buildResult: (messages, expected, displayed, warnings, source) => ({messages, expected, displayed, warnings, source}) } };
    const fetch = async (url, options) => {
      calls.push({url, options});
      return response(url.includes("response-node") ? {responseNodes:[{responseId:"response-0001"},{responseId:"response-0002"}]} :
        {responses:[{responseId:"response-0002",sender:"assistant",message:"answer"},
          {responseId:"response-0001",sender:"human",message:"question"}]});
    };
    new Function("globalThis","location","fetch","AbortSignal",source["structured-history.js"])(
      global,{hostname:"grok.com",pathname:"/chat/12345678-1234-1234-1234-123456789012",origin:"https://grok.com"},
      fetch,{timeout:()=>({})});
    const result = await global.ChatExportStructuredHistory.collect();
    check(result.messages.length === 2 && result.messages[0].text === "question" &&
      result.messages[1].text === "answer" && result.source === "metadata", "Grok response order or roles wrong");
    check(calls.length === 2 && calls.every(c => c.options.credentials === "include"), "unexpected network scope");
  });
  await test("Structured retrieval rejects missing messages and falls back", async () => {
    const global = {ChatExport:{buildResult:()=>{throw Error("invalid structured result")}}};
    const fetch = async url => response(url.includes("response-node") ?
      {responseNodes:[{responseId:"response-0001"},{responseId:"response-0002"}]} :
      {responses:[{responseId:"response-0001",sender:"human",message:"only one"}]});
    new Function("globalThis","location","fetch","AbortSignal",source["structured-history.js"])(
      global,{hostname:"grok.com",pathname:"/chat/12345678-1234-1234-1234-123456789012",origin:"https://grok.com"},
      fetch,{timeout:()=>({})});
    check(await global.ChatExportStructuredHistory.collect() === null, "incomplete structured inventory accepted");
  });
  await test("DeepSeek structured fragments preserve request and response content", async () => {
    const global = {ChatExport:{buildResult:(messages,expected,displayed,warnings,source)=>({messages,source})}};
    const fetch = async () => response({data:{biz_data:{cache_control:"REPLACE",chat_messages:[
      {id:"msg-00000001",role:"user",fragments:[{type:"REQUEST",content:"hello"}]},
      {id:"msg-00000002",role:"assistant",fragments:[{type:"RESPONSE",content:"world"}]}
    ]}}});
    new Function("globalThis","location","fetch","AbortSignal",source["structured-history.js"])(
      global,{hostname:"chat.deepseek.com",pathname:"/a/chat/s/12345678-1234-1234-1234-123456789012",origin:"https://chat.deepseek.com"},
      fetch,{timeout:()=>({})});
    const result = await global.ChatExportStructuredHistory.collect();
    check(result?.messages?.map(m=>m.text).join("|")==="hello|world", "DeepSeek fragments lost");
  });
  await test("DeepSeek cache-miss responses never masquerade as complete history", async () => {
    const global = {ChatExport:{buildResult:()=>{throw Error("cache miss accepted")}}};
    const fetch = async () => response({data:{biz_data:{cache_control:"MERGE",chat_messages:[]}}});
    new Function("globalThis","location","fetch","AbortSignal",source["structured-history.js"])(
      global,{hostname:"chat.deepseek.com",pathname:"/chat/s/12345678-1234-1234-1234-123456789012",origin:"https://chat.deepseek.com"},
      fetch,{timeout:()=>({})});
    check(await global.ChatExportStructuredHistory.collect()===null,"DeepSeek cache miss accepted");
  });
  await test("Structured text arrays retain exact message order and newlines", async () => {
    const global = {ChatExport:{buildResult:(messages)=>({messages})}};
    const fetch = async () => response({data:{biz_data:{chat_messages:[
      {id:"msg-00000001",role:"user",content:["first","second"]},
      {id:"msg-00000002",role:"assistant",content:[{text:"third"},{text:"fourth"}]}
    ]}}});
    new Function("globalThis","location","fetch","AbortSignal",source["structured-history.js"])(
      global,{hostname:"chat.deepseek.com",pathname:"/chat/s/12345678-1234-1234-1234-123456789012",origin:"https://chat.deepseek.com"},
      fetch,{timeout:()=>({})});
    const result=await global.ChatExportStructuredHistory.collect();
    check(result?.messages?.[0]?.text==="first\nsecond" &&
      result.messages[1].text==="third\nfourth", "structured array text missing");
  });
  await test("Gemini bridge normalizes verified page-world turns", async () => {
    const listeners = new Map();
    const window = {
      addEventListener:(type,fn)=>listeners.set(type,fn),
      removeEventListener:(type,fn)=>{if(listeners.get(type)===fn)listeners.delete(type);},
      postMessage:message=>{
        if(message.direction!=="request")return;
        const data={channel:message.channel,direction:"response",requestId:message.requestId,
          turns:[{user:"prompt",assistant:"response"}]};
        Promise.resolve().then(()=>listeners.get("message")?.({source:window,origin:"https://gemini.google.com",data}));
      }
    };
    const global={ChatExport:{buildResult:messages=>({messages})}};
    const crypto={randomUUID:()=> "12345678-1234-1234-1234-123456789012"};
    const location={hostname:"gemini.google.com",pathname:"/app/7703f71cf4997935",origin:"https://gemini.google.com"};
    new Function("globalThis","location","window","crypto",source["structured-history.js"])(global,location,window,crypto);
    const result=await global.ChatExportStructuredHistory.collect();
    check(result?.messages?.length===2 && result.messages[0].text==="prompt" &&
      result.messages[1].text==="response","Gemini response normalization failed");
  });
  await test("Archive bundle contains readable Markdown, structured JSON and a receipt", async () => {
    const r = await sharedHarness(sample()).call({type:"chat-export-run",format:"bundle",loadAll:true});
    check(r.ok && r.filename.endsWith(" Archive.json") && r.receipt?.captured===r.count,
      "archive export metadata invalid");
    const bundle = JSON.parse(r.content);
    check(bundle.schema==="ai-conversation-archive-v1" &&
      bundle.markdown.includes("# ") &&
      bundle.structured.messages.length===r.count &&
      bundle.receipt.captured===r.count,"archive content incomplete");
  });
  return results;
}

if (typeof module !== "undefined") module.exports = { runTests };
if (typeof require !== "undefined" && require.main === module) {
  const fs = require("node:fs");
  const path = require("node:path");
  const root = path.join(__dirname, "..");
  const sources = Object.fromEntries(["chatgpt.js", "claude.js", "shared.js", "standalone-console.js", "popup.js", "background.js", "offscreen.js", "meet.js", "dom-platforms.js", "structured-history.js", "gemini-page.js", "dom-core.js"].map(name => [name, fs.readFileSync(path.join(root, name === "standalone-console.js" ? name : "extension/" + name), "utf8")]));
  for (const source of Object.values(sources)) new Function(source);
  JSON.parse(fs.readFileSync(path.join(root, "extension", "manifest.json"), "utf8"));
  runTests(sources).then(names => { for (const name of names) console.log("PASS", name); console.log(names.length + " tests passed."); }).catch(error => { console.error(error); process.exitCode = 1; });
}
