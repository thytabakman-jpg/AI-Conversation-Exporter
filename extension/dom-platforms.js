// Platform selectors are isolated from the shared DOM collector.
// A future structured-data adapter can override collection without changing exports.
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
  if (config) globalThis.ChatExportDomConfig = config;

})();
