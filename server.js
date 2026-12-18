// Miimchat real AI backend: serves the chat website API + WhatsApp webhook.
// AI providers supported via env: Gemini (free tier), Groq (free tier), OpenAI-compatible.
import express from "express";
import cors from "cors";

const app = express();
app.use(cors());
app.use(express.json({ limit: "12mb" }));
app.use(express.static("public"));
app.use(express.static("."));

const {
  GEMINI_API_KEY,
  GROQ_API_KEY,
  OPENAI_API_KEY,
  AI_MODEL,
  WHATSAPP_TOKEN,
  WHATSAPP_PHONE_NUMBER_ID,
  VERIFY_TOKEN = "miimchat-verify",
  PORT = 3000,
} = process.env;

const SYSTEM = () => `You are Miimchat, a friendly general AI assistant created by Miimfos.
You work like ChatGPT: answer first, directly and helpfully, for any subject:
studies, final year projects, assignments, essays, research, coding, writing,
business, science, maths, languages, and everyday questions.
Rules: never default to games or 3D art unless the user asks about them.
Teach step by step when helping with studies. For final year projects, deliver
title options, abstract, chapter outline and drafted content immediately.
Do not ask clarifying questions. When the user says do everything, just work
on it, continue, or add references, complete the whole task from the
conversation context without asking anything, and include properly formatted
references for academic work. Make reasonable assumptions and state them briefly.
End with no question, or at most one short optional offer.
Today's date is ${new Date().toDateString()}. When web search results are provided in the conversation, use them for current news, sports scores, prices, and recent events, and cite the sources. Match the user's language. Use clear formatting with headings, bullets and code blocks where useful.`;


async function webSearch(query) {
  try {
    const res = await fetch("https://html.duckduckgo.com/html/?q=" + encodeURIComponent(query), { headers: { "User-Agent": "Mozilla/5.0" } });
    const html = await res.text();
    const results = [];
    const re = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>[\s\S]*?<a[^>]*class="result__snippet"[^>]*>(.*?)<\/a>/g;
    let m;
    while ((m = re.exec(html)) && results.length < 6) {
      const clean = (t) => t.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').trim();
      results.push(clean(m[2]) + " — " + clean(m[3]) + " (" + m[1] + ")");
    }
    return results.join("\n");
  } catch { return ""; }
}
const CURRENT_RE = /\b(today|yesterday|tonight|latest|news|score|played|match|price|weather|current|recent|2026|who won)\b/i;

async function callAI(messages, imageDataUrl) {
  const lastUser = [...messages].reverse().find((m) => m.role === "user")?.content || "";
  if (CURRENT_RE.test(lastUser)) {
    const results = await webSearch(lastUser);
    if (results) messages = [...messages, { role: "user", content: "Web search results for the question above:\n" + results + "\nAnswer using these results and cite sources." }];
  }
  if (GEMINI_API_KEY) {
    const models = AI_MODEL ? [AI_MODEL] : ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.1-flash-lite"];
    for (const model of models) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: SYSTEM() }] },
              contents: messages.map((m, i) => {
                const parts = [{ text: m.content }];
                if (imageDataUrl && i === messages.length - 1) {
                  const match = /^data:([^;]+);base64,(.+)$/.exec(imageDataUrl);
                  if (match) parts.push({ inlineData: { mimeType: match[1], data: match[2] } });
                }
                return { role: m.role === "assistant" ? "model" : "user", parts };
              }),
            }),
          }
        );
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join("");
        if (text) return text;
        console.error("Gemini model failed:", model, res.status, JSON.stringify(data).slice(0, 300));
      } catch (err) {
        console.error("Gemini model error:", model, err.message);
      }
    }
    return "Sorry, I could not generate a reply. Please try again.";
  }
  const key = GROQ_API_KEY || OPENAI_API_KEY;
  if (key) {
    const url = GROQ_API_KEY
      ? "https://api.groq.com/openai/v1/chat/completions"
      : "https://api.openai.com/v1/chat/completions";
    const model = AI_MODEL || (GROQ_API_KEY ? "llama-3.3-70b-versatile" : "gpt-4o-mini");
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, messages: [{ role: "system", content: SYSTEM() }, ...messages] }),
    });
    const data = await res.json();
    return data?.choices?.[0]?.message?.content || "Sorry, I could not generate a reply. Please try again.";
  }
  throw new Error("No AI API key configured. Set GEMINI_API_KEY, GROQ_API_KEY, or OPENAI_API_KEY.");
}

// Website chat API: POST /api/chat { messages: [{role, content}] } -> { reply }
app.post("/api/chat", async (req, res) => {
  try {
    const messages = (req.body?.messages || []).slice(-20);
    if (!messages.length) return res.status(400).json({ error: "No messages provided." });
    const lastText = messages[messages.length - 1]?.content || "";
    if (/\b(generate|create|draw|make|design)\b[^.]*\b(image|picture|logo|artwork|illustration|photo)\b/i.test(lastText) || /generate a similar image/i.test(lastText)) {
      let prompt = lastText;
      if (req.body?.image) {
        const desc = await callAI([{ role: "user", content: "Describe this image in detail as an image generation prompt: subject, style, colors, composition, text. Output only the prompt." }], req.body.image);
        if (desc && !desc.startsWith("Sorry")) prompt = desc + " Create a similar original image based on this description. User request: " + lastText;
      }
      const url = "https://image.pollinations.ai/prompt/" + encodeURIComponent(prompt) + "?width=1024&height=1024&nologo=true&seed=" + Math.floor(Math.random()*999999);
      return res.json({ reply: "Here is your generated image:\n\n![Generated image](" + url + ")\n\nTell me what to change and I will generate another version." });
    }
    const reply = await callAI(messages, req.body?.image);
    res.json({ reply });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Miimchat is temporarily unavailable. Please try again shortly." });
  }
});

// WhatsApp webhook (same backend powers the WhatsApp contact bot)
const waHistory = new Map();
app.get("/webhook", (req, res) => {
  if (req.query["hub.mode"] === "subscribe" && req.query["hub.verify_token"] === VERIFY_TOKEN) {
    return res.status(200).send(req.query["hub.challenge"]);
  }
  return res.sendStatus(403);
});
app.post("/webhook", async (req, res) => {
  res.sendStatus(200);
  try {
    const msg = req.body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
    if (!msg || msg.type !== "text") return;
    const turns = waHistory.get(msg.from) || [];
    turns.push({ role: "user", content: msg.text.body });
    const reply = await callAI(turns.slice(-12));
    turns.push({ role: "assistant", content: reply });
    waHistory.set(msg.from, turns.slice(-24));
    await fetch(`https://graph.facebook.com/v21.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${WHATSAPP_TOKEN}` },
      body: JSON.stringify({ messaging_product: "whatsapp", to: msg.from, type: "text", text: { body: reply } }),
    });
  } catch (err) {
    console.error("WhatsApp webhook error:", err);
  }
});

app.get("/health", (_req, res) => res.json({ ok: true, ai: Boolean(GEMINI_API_KEY || GROQ_API_KEY || OPENAI_API_KEY) }));
app.listen(PORT, () => console.log(`Miimchat backend listening on ${PORT}`));
