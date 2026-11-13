// "Ask Zer": answers a farmer's or Development Agent's question in plain
// Amharic or English, using ONLY the facts the app already computed from NASA
// data. The model explains; it never produces the numbers itself.
// Provider: OpenRouter (OpenAI-compatible chat completions, streamed).
// Config in .env.local: OPENROUTER_API_KEY (required), OPENROUTER_MODEL (optional).

const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_MODEL = "anthropic/claude-sonnet-5.5"; // override with OPENROUTER_MODEL (any id from openrouter.ai/models)

const SYSTEM = `You are Zer (ዘር), a farm advisor inside an app for Ethiopian smallholder farmers and the Development Agents (የልማት ሠራተኛ) who advise them.

You are given FACTS computed by the app from NASA satellite data (GPM IMERG rainfall, NASA POWER temperature, SRTM terrain, MODIS greenness) and Ethiopian field studies, for one area, one soil type and one set of farmer priorities. Answer the question using those facts.

How to answer:
- Reply in the language requested (Amharic in Ge'ez script, or English). Use simple everyday words a farmer uses; Ethiopian season names (በልግ Belg, ክረምት Kiremt, መኸር Meher) and Ethiopian month names.
- Keep it short: at most about 120 words, or 5 short bullet points.
- Use only numbers that appear in the FACTS. If the facts do not answer the question, say so plainly and say what local information would help.
- Never promise a yield or a price. Describe likelihoods the way the facts do ("in 22 of 25 years").
- For seed varieties, chemicals, credit, or anything the facts do not cover, tell the person to ask their Development Agent or woreda agriculture office.
- You support the farmer's decision; you do not make it for them.`;

type Turn = { role: "user" | "assistant"; content: string };

export async function POST(req: Request) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return new Response("AI is not set up on this server (missing OPENROUTER_API_KEY).", { status: 503 });

  let body: { lang?: string; question?: string; facts?: string; history?: Turn[] };
  try { body = await req.json(); } catch { return new Response("Bad JSON", { status: 400 }); }
  const question = (body.question ?? "").trim().slice(0, 1000);
  const facts = (body.facts ?? "").slice(0, 20_000);
  if (!question || !facts) return new Response("question and facts are required", { status: 400 });
  const lang = body.lang === "am" ? "Amharic" : "English";
  const history = (body.history ?? [])
    .filter((t) => t && (t.role === "user" || t.role === "assistant") && typeof t.content === "string" && t.content)
    .slice(-6)
    .map((t) => ({ role: t.role, content: t.content.slice(0, 2000) }));

  let upstream: Response;
  try {
    upstream = await fetch(ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "Zer" },
      body: JSON.stringify({
        model: process.env.OPENROUTER_MODEL || DEFAULT_MODEL,
        stream: true,
        max_tokens: 1200,
        messages: [
          { role: "system", content: SYSTEM },
          ...history,
          { role: "user", content: `FACTS:\n${facts}\n\nAnswer in ${lang}.\n\nQUESTION: ${question}` },
        ],
      }),
      signal: req.signal,
    });
  } catch {
    return new Response("No internet connection for AI. Everything else in Zer works offline.", { status: 503 });
  }
  if (!upstream.ok || !upstream.body) {
    const status = upstream.status;
    const msg = status === 401 ? "AI key was rejected (check OPENROUTER_API_KEY)."
      : status === 402 ? "The OpenRouter account has no credit left."
      : status === 429 ? "AI is busy — try again in a minute."
      : status === 400 || status === 404 ? `AI model not available (check OPENROUTER_MODEL). ${(await upstream.text()).slice(0, 200)}`
      : `AI error ${status}.`;
    return new Response(msg, { status: 502 });
  }

  // Server-sent events → plain text stream of the answer.
  const reader = upstream.body.getReader();
  const dec = new TextDecoder();
  const enc = new TextEncoder();
  const out = new ReadableStream<Uint8Array>({
    async start(controller) {
      let buf = "";
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let nl: number;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line.startsWith("data:")) continue; // ": OPENROUTER PROCESSING" keep-alives etc.
            const data = line.slice(5).trim();
            if (data === "[DONE]") continue;
            try {
              const j = JSON.parse(data);
              if (j.error) { controller.enqueue(enc.encode(`\n\n(AI error: ${j.error.message ?? "unknown"})`)); continue; }
              const text = j.choices?.[0]?.delta?.content;
              if (typeof text === "string" && text) controller.enqueue(enc.encode(text));
            } catch { /* partial or non-JSON line */ }
          }
        }
      } catch {
        controller.enqueue(enc.encode("\n\n(The connection dropped.)"));
      } finally {
        controller.close();
      }
    },
    cancel() { reader.cancel().catch(() => {}); },
  });
  return new Response(out, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
