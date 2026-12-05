/**
 * ONE AI Lite - 零依赖轻量服务端 (Node.js >= 18)
 * 职责：
 * 1. 加载本地 .env 配置（确保 API Key 仅存于服务端）
 * 2. 提供前端静态页面服务
 * 3. 提供 /api/models 与 /api/chat 流式转发接口
 */

const http = require("http");
const fs = require("fs");
const path = require("path");

// 1. 轻量加载 .env 文件（不依赖第三方库）
function loadEnvFile() {
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, "utf-8").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex === -1) continue;

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    // 去除首尾可能存在的引号
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadEnvFile();

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, "public");
const MAX_BODY_SIZE = 2 * 1024 * 1024; // 限制单次请求体最大 2MB

// 2. 支持的模型预设（均兼容 OpenAI Chat Completions 协议）
function getProviders() {
  return {
    deepseek: {
      id: "deepseek",
      name: "DeepSeek",
      model: process.env.DEEPSEEK_MODEL || "deepseek-chat",
      baseUrl: process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/v1",
      apiKey: process.env.DEEPSEEK_API_KEY || "",
    },
    qwen: {
      id: "qwen",
      name: "通义千问 Qwen",
      model: process.env.QWEN_MODEL || "qwen-plus",
      baseUrl:
        process.env.QWEN_BASE_URL ||
        "https://dashscope.aliyuncs.com/compatible-mode/v1",
      apiKey: process.env.QWEN_API_KEY || "",
    },
    kimi: {
      id: "kimi",
      name: "Kimi",
      model: process.env.KIMI_MODEL || "moonshot-v1-8k",
      baseUrl: process.env.KIMI_BASE_URL || "https://api.moonshot.cn/v1",
      apiKey: process.env.KIMI_API_KEY || "",
    },
    openai: {
      id: "openai",
      name: "OpenAI",
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      baseUrl: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
      apiKey: process.env.OPENAI_API_KEY || "",
    },
  };
}

// 3. 场景模式对应的系统提示词
const MODE_PROMPTS = {
  chat: "你是 ONE AI，一个清晰、务实、可靠的个人全能 AI 助手。请用简洁自然的中文直接回答用户问题。",
  writing:
    "你是 ONE AI 的深度写作助手。请根据用户目标直接输出结构清晰、表达自然、可直接使用的文案、邮件、报告或大纲，避免冗余套话。",
  summary:
    "你是 ONE AI 的资料分析与总结助手。请提炼用户提供文本或文件中的核心结论、关键数据与待办事项，条理清晰地呈现。",
  study:
    "你是 ONE AI 的学习辅导助手。请用通俗易懂的方式拆解概念、举出贴近实际的例子，并在必要时给出循序渐进的练习建议。",
};

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_SIZE) {
        reject(new Error("请求内容过大，请精简附件或消息长度"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf-8");
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error("无效的 JSON 请求体"));
      }
    });
    req.on("error", reject);
  });
}

// 4. 体验模式：未配置 API Key 时模拟流式回复，方便先预览界面
async function streamDemoResponse(res, userMessage, providerName, mode) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });

  const demoText = [
    `当前处于 **ONE AI Lite 本地体验模式**（尚未在 \`.env\` 中配置 **${providerName}** 的 API Key）。\n\n`,
    `我已收到你在「${mode}」模式下发送的内容：\n> ${userMessage.slice(0, 120)}${userMessage.length > 120 ? "..." : ""}\n\n`,
    `### 接入真实大模型只需 2 步\n`,
    `1. 复制项目根目录的 \`.env.example\` 并重命名为 \`.env\`\n`,
    `2. 填入任意一个 API Key（推荐 \`DEEPSEEK_API_KEY\` 或 \`QWEN_API_KEY\`），然后重启 \`npm start\` 即可启用真实对话！`,
  ].join("");

  const chars = Array.from(demoText);
  for (let i = 0; i < chars.length; i += 3) {
    const piece = chars.slice(i, i + 3).join("");
    res.write(`data: ${JSON.stringify({ delta: piece })}\n\n`);
    await new Promise((r) => setTimeout(r, 15));
  }
  res.write("data: [DONE]\n\n");
  res.end();
}

// 5. 处理 /api/chat 请求（支持流式代理）
async function handleChat(req, res) {
  let body;
  try {
    body = await readRequestBody(req);
  } catch (err) {
    return sendJson(res, 400, { error: err.message });
  }

  const providers = getProviders();
  const providerId =
    body.provider && providers[body.provider]
      ? body.provider
      : process.env.DEFAULT_PROVIDER || "deepseek";
  const provider = providers[providerId] || providers.deepseek;
  const mode = MODE_PROMPTS[body.mode] ? body.mode : "chat";
  const rawMessages = Array.isArray(body.messages) ? body.messages : [];

  if (rawMessages.length === 0) {
    return sendJson(res, 400, { error: "消息内容不能为空" });
  }

  const lastUserMsg =
    [...rawMessages].reverse().find((m) => m.role === "user")?.content || "";

  // 若该模型未配置 API Key，自动走内置体验模式
  if (!provider.apiKey) {
    return streamDemoResponse(res, lastUserMsg, provider.name, mode);
  }

  const messages = [
    { role: "system", content: MODE_PROMPTS[mode] },
    ...rawMessages
      .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      .slice(-20)
      .map((m) => ({ role: m.role, content: m.content })),
  ];

  const endpoint = `${provider.baseUrl.replace(/\/+$/, "")}/chat/completions`;

  try {
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${provider.apiKey}`,
      },
      body: JSON.stringify({
        model: provider.model,
        messages,
        stream: true,
      }),
    });

    if (!upstream.ok) {
      const errText = await upstream.text();
      return sendJson(res, upstream.status, {
        error: `上游模型接口返回错误 (${upstream.status})：${errText.slice(0, 300)}`,
      });
    }

    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith("data:")) continue;
        const dataStr = trimmed.slice(5).trim();
        if (dataStr === "[DONE]") {
          res.write("data: [DONE]\n\n");
          res.end();
          return;
        }
        try {
          const parsed = JSON.parse(dataStr);
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) {
            res.write(`data: ${JSON.stringify({ delta })}\n\n`);
          }
        } catch {
          // 忽略非标准分片
        }
      }
    }

    res.write("data: [DONE]\n\n");
    res.end();
  } catch (err) {
    if (!res.headersSent) {
      sendJson(res, 502, { error: `连接模型服务失败：${err.message}` });
    } else {
      res.write(`data: ${JSON.stringify({ error: err.message })}\n\n`);
      res.end();
    }
  }
}

// 6. 静态文件服务（防路径穿越）
function serveStatic(req, res, pathname) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const resolved = path.resolve(PUBLIC_DIR, "." + safePath);

  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(resolved, (err, content) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("404 Not Found");
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
    });
    res.end(content);
  });
}

// 7. 启动 HTTP 服务
const server = http.createServer((req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const { pathname } = urlObj;

  if (req.method === "GET" && pathname === "/api/models") {
    const providers = getProviders();
    const list = Object.values(providers).map((p) => ({
      id: p.id,
      name: p.name,
      model: p.model,
      configured: Boolean(p.apiKey),
    }));
    const defaultProvider =
      providers[process.env.DEFAULT_PROVIDER]?.id || "deepseek";
    return sendJson(res, 200, { defaultProvider, providers: list });
  }

  if (req.method === "POST" && pathname === "/api/chat") {
    return handleChat(req, res);
  }

  if (req.method === "GET") {
    return serveStatic(req, res, pathname);
  }

  sendJson(res, 405, { error: "Method Not Allowed" });
});

server.listen(PORT, () => {
  console.log(`ONE AI Lite 已启动: http://localhost:${PORT}`);
});
