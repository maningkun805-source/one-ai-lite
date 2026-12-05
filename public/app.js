/**
 * ONE AI Lite 前端逻辑
 * 包含：多会话本地存储、模型切换、流式 SSE 渲染、本地文本文件读取、Markdown 导出
 */

const STORAGE_KEY = "one_ai_lite_sessions_v1";
const THEME_KEY = "one_ai_lite_theme";

const state = {
  sessions: [],
  currentSessionId: null,
  providers: [],
  selectedProvider: "deepseek",
  mode: "chat",
  attachment: null, // { name, content }
  abortController: null,
};

// DOM 引用
const els = {
  sidebar: document.getElementById("sidebar"),
  openSidebarBtn: document.getElementById("openSidebarBtn"),
  closeSidebarBtn: document.getElementById("closeSidebarBtn"),
  newChatBtn: document.getElementById("newChatBtn"),
  sessionList: document.getElementById("sessionList"),
  exportBtn: document.getElementById("exportBtn"),
  themeToggleBtn: document.getElementById("themeToggleBtn"),
  modelSelect: document.getElementById("modelSelect"),
  statusBadge: document.getElementById("statusBadge"),
  modeTabs: document.getElementById("modeTabs"),
  chatViewport: document.getElementById("chatViewport"),
  welcomeCard: document.getElementById("welcomeCard"),
  messages: document.getElementById("messages"),
  attachmentBar: document.getElementById("attachmentBar"),
  attachmentName: document.getElementById("attachmentName"),
  removeFileBtn: document.getElementById("removeFileBtn"),
  fileInput: document.getElementById("fileInput"),
  chatForm: document.getElementById("chatForm"),
  promptInput: document.getElementById("promptInput"),
  sendBtn: document.getElementById("sendBtn"),
  stopBtn: document.getElementById("stopBtn"),
};

// 安全转义 HTML，防止 XSS
function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// 轻量 Markdown 渲染器
function renderMarkdown(text) {
  let html = escapeHtml(text || "");

  // 代码块 ```...```
  html = html.replace(/```([\w-]*)\n([\s\S]*?)```/g, (_, _lang, code) => {
    return `<pre><code>${code}</code></pre>`;
  });

  // 行内代码 `...`
  html = html.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  // 标题
  html = html.replace(/^### (.+)$/gm, "<h3>$1</h3>");
  html = html.replace(/^## (.+)$/gm, "<h2>$1</h2>");
  html = html.replace(/^# (.+)$/gm, "<h1>$1</h1>");
  // 引用
  html = html.replace(/^&gt; (.+)$/gm, "<blockquote>$1</blockquote>");
  // 粗体
  html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  // 换行
  html = html.replace(/\n/g, "<br>");
  return html;
}

function loadSessions() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    state.sessions = Array.isArray(saved) ? saved : [];
  } catch {
    state.sessions = [];
  }
  if (state.sessions.length === 0) {
    createNewSession();
  } else {
    state.currentSessionId = state.sessions[0].id;
  }
}

function saveSessions() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.sessions));
}

function getCurrentSession() {
  return state.sessions.find((s) => s.id === state.currentSessionId);
}

function createNewSession() {
  const session = {
    id: `s_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: "新对话",
    messages: [],
    updatedAt: Date.now(),
  };
  state.sessions.unshift(session);
  state.currentSessionId = session.id;
  saveSessions();
  renderSessionList();
  renderMessages();
}

function renderSessionList() {
  els.sessionList.innerHTML = "";
  for (const s of state.sessions) {
    const item = document.createElement("div");
    item.className = `session-item ${s.id === state.currentSessionId ? "active" : ""}`;

    const title = document.createElement("span");
    title.className = "session-title";
    title.textContent = s.title;
    title.onclick = () => {
      state.currentSessionId = s.id;
      renderSessionList();
      renderMessages();
      els.sidebar.classList.remove("open");
    };

    const del = document.createElement("button");
    del.className = "session-delete";
    del.textContent = "✕";
    del.title = "删除会话";
    del.onclick = (e) => {
      e.stopPropagation();
      state.sessions = state.sessions.filter((x) => x.id !== s.id);
      if (state.sessions.length === 0) {
        createNewSession();
      } else if (state.currentSessionId === s.id) {
        state.currentSessionId = state.sessions[0].id;
      }
      saveSessions();
      renderSessionList();
      renderMessages();
    };

    item.append(title, del);
    els.sessionList.appendChild(item);
  }
}

function renderMessages() {
  const session = getCurrentSession();
  els.messages.innerHTML = "";

  if (!session || session.messages.length === 0) {
    els.welcomeCard.classList.remove("hidden");
    return;
  }

  els.welcomeCard.classList.add("hidden");
  for (const msg of session.messages) {
    appendMessageNode(msg.role, msg.content);
  }
  els.chatViewport.scrollTop = els.chatViewport.scrollHeight;
}

function appendMessageNode(role, content) {
  const row = document.createElement("div");
  row.className = `msg-row ${role}`;

  const bubble = document.createElement("div");
  bubble.className = "msg-bubble";
  if (role === "assistant") {
    bubble.innerHTML = renderMarkdown(content);
  } else {
    bubble.textContent = content;
  }
  row.appendChild(bubble);

  if (role === "assistant") {
    const actions = document.createElement("div");
    actions.className = "msg-actions";
    const copyBtn = document.createElement("button");
    copyBtn.className = "btn-copy";
    copyBtn.textContent = "复制";
    copyBtn.onclick = async () => {
      await navigator.clipboard.writeText(bubble.dataset.raw || content);
      copyBtn.textContent = "已复制";
      setTimeout(() => (copyBtn.textContent = "复制"), 1500);
    };
    actions.appendChild(copyBtn);
    row.appendChild(actions);
  }

  bubble.dataset.raw = content;
  els.messages.appendChild(row);
  return bubble;
}

// 加载服务端已配置的模型列表
async function loadModels() {
  try {
    const res = await fetch("/api/models");
    const data = await res.json();
    state.providers = data.providers || [];
    state.selectedProvider = data.defaultProvider || "deepseek";

    els.modelSelect.innerHTML = "";
    for (const p of state.providers) {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = `${p.name} (${p.model})`;
      els.modelSelect.appendChild(opt);
    }
    els.modelSelect.value = state.selectedProvider;
    updateStatusBadge();
  } catch {
    els.statusBadge.textContent = "服务连接失败";
  }
}

function updateStatusBadge() {
  const current = state.providers.find((p) => p.id === state.selectedProvider);
  if (!current) return;
  if (current.configured) {
    els.statusBadge.textContent = "已连接真实模型";
    els.statusBadge.classList.add("live");
  } else {
    els.statusBadge.textContent = "体验模式（未配置 Key）";
    els.statusBadge.classList.remove("live");
  }
}

function setGenerating(isGenerating) {
  els.sendBtn.classList.toggle("hidden", isGenerating);
  els.stopBtn.classList.toggle("hidden", !isGenerating);
  els.promptInput.disabled = isGenerating;
}

async function sendMessage(rawText) {
  const text = rawText.trim();
  if (!text && !state.attachment) return;

  const session = getCurrentSession();
  if (!session) return;

  let finalPrompt = text;
  if (state.attachment) {
    finalPrompt = `${text || "请分析以下文件内容："}\n\n[附件：${state.attachment.name}]\n${state.attachment.content}`;
    clearAttachment();
  }

  if (session.messages.length === 0) {
    session.title = (text || "文件分析").slice(0, 18);
    renderSessionList();
  }

  session.messages.push({ role: "user", content: finalPrompt });
  els.welcomeCard.classList.add("hidden");
  appendMessageNode("user", finalPrompt);

  const assistantMsg = { role: "assistant", content: "" };
  session.messages.push(assistantMsg);
  const assistantBubble = appendMessageNode("assistant", "思考中...");
  els.chatViewport.scrollTop = els.chatViewport.scrollHeight;

  els.promptInput.value = "";
  els.promptInput.style.height = "auto";

  state.abortController = new AbortController();
  setGenerating(true);

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: state.abortController.signal,
      body: JSON.stringify({
        provider: state.selectedProvider,
        mode: state.mode,
        messages: session.messages.slice(0, -1),
      }),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `请求失败 (${res.status})`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const parts = buffer.split("\n\n");
      buffer = parts.pop() || "";

      for (const part of parts) {
        const line = part.trim();
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (payload === "[DONE]") break;

        try {
          const parsed = JSON.parse(payload);
          if (parsed.error) throw new Error(parsed.error);
          if (parsed.delta) {
            assistantMsg.content += parsed.delta;
            assistantBubble.dataset.raw = assistantMsg.content;
            assistantBubble.innerHTML = renderMarkdown(assistantMsg.content);
            els.chatViewport.scrollTop = els.chatViewport.scrollHeight;
          }
        } catch (parseErr) {
          if (parseErr.message) throw parseErr;
        }
      }
    }
  } catch (err) {
    if (err.name === "AbortError") {
      assistantMsg.content += "\n\n（已手动停止生成）";
    } else {
      assistantMsg.content = `请求出错：${err.message}`;
    }
    assistantBubble.dataset.raw = assistantMsg.content;
    assistantBubble.innerHTML = renderMarkdown(assistantMsg.content);
  } finally {
    setGenerating(false);
    state.abortController = null;
    session.updatedAt = Date.now();
    saveSessions();
  }
}

function clearAttachment() {
  state.attachment = null;
  els.fileInput.value = "";
  els.attachmentBar.classList.add("hidden");
}

// 绑定事件
els.chatForm.addEventListener("submit", (e) => {
  e.preventDefault();
  sendMessage(els.promptInput.value);
});

els.promptInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage(els.promptInput.value);
  }
});

els.promptInput.addEventListener("input", () => {
  els.promptInput.style.height = "auto";
  els.promptInput.style.height = `${Math.min(els.promptInput.scrollHeight, 160)}px`;
});

els.stopBtn.addEventListener("click", () => {
  state.abortController?.abort();
});

els.newChatBtn.addEventListener("click", createNewSession);

els.modelSelect.addEventListener("change", (e) => {
  state.selectedProvider = e.target.value;
  updateStatusBadge();
});

els.modeTabs.addEventListener("click", (e) => {
  const btn = e.target.closest(".mode-tab");
  if (!btn) return;
  document.querySelectorAll(".mode-tab").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  state.mode = btn.dataset.mode;
});

document.querySelectorAll(".prompt-chip").forEach((chip) => {
  chip.addEventListener("click", () => sendMessage(chip.dataset.prompt));
});

els.fileInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (file.size > 50 * 1024) {
    alert("为了保证响应速度，当前简单版支持 50KB 以内的文本文件。");
    els.fileInput.value = "";
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    state.attachment = { name: file.name, content: String(reader.result || "") };
    els.attachmentName.textContent = `已附加文件：${file.name}`;
    els.attachmentBar.classList.remove("hidden");
  };
  reader.readAsText(file, "utf-8");
});

els.removeFileBtn.addEventListener("click", clearAttachment);

els.exportBtn.addEventListener("click", () => {
  const session = getCurrentSession();
  if (!session || session.messages.length === 0) {
    alert("当前会话还没有可导出的内容。");
    return;
  }
  const md = session.messages
    .map((m) => `## ${m.role === "user" ? "我" : "ONE AI"}\n\n${m.content}`)
    .join("\n\n---\n\n");
  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${session.title || "one-ai-chat"}.md`;
  a.click();
  URL.revokeObjectURL(url);
});

els.themeToggleBtn.addEventListener("click", () => {
  const isDark = document.documentElement.getAttribute("data-theme") === "dark";
  const next = isDark ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem(THEME_KEY, next);
});

els.openSidebarBtn.addEventListener("click", () => els.sidebar.classList.add("open"));
els.closeSidebarBtn.addEventListener("click", () => els.sidebar.classList.remove("open"));

// 初始化
const savedTheme = localStorage.getItem(THEME_KEY);
if (savedTheme) document.documentElement.setAttribute("data-theme", savedTheme);
loadSessions();
renderSessionList();
renderMessages();
loadModels();
