"use client";
import { useRef, useState } from "react";
import { type Lang, type L, tr } from "@/lib/i18n";

/** Reads text aloud with the phone's own voice. Amharic needs an am-ET voice on the device. */
export function SpeakButton({ text, lang }: { text: string; lang: Lang }) {
  const [note, setNote] = useState<string | null>(null);
  const speak = () => {
    if (!("speechSynthesis" in window)) { setNote(tr(lang, { en: "This browser cannot read aloud.", am: "ይህ አሳሽ ጮክ ብሎ ማንበብ አይችልም።" })); return; }
    const synth = window.speechSynthesis;
    if (synth.speaking) { synth.cancel(); return; }
    const u = new SpeechSynthesisUtterance(text);
    const want = lang === "am" ? "am" : "en";
    const voice = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith(want));
    if (voice) u.voice = voice;
    u.lang = lang === "am" ? "am-ET" : "en-US";
    u.rate = 0.9;
    if (lang === "am" && !voice) setNote("ይህ መሣሪያ የአማርኛ ድምፅ የለውም — በስልክዎ ቅንብር የአማርኛ የንግግር ድምፅ ይጫኑ።");
    synth.speak(u);
  };
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={speak} className="rounded-full border border-[var(--line)] px-2 py-0.5 text-xs hover:bg-[var(--bare)]"
        aria-label={tr(lang, { en: "Read aloud", am: "ጮክ ብለህ አንብብ" })}>
        🔊 {tr(lang, { en: "Listen", am: "ያዳምጡ" })}
      </button>
      {note && <span className="text-xs text-[var(--muted)]">{note}</span>}
    </span>
  );
}

type Turn = { role: "user" | "assistant"; content: string };

const SUGGESTED: L[] = [
  { en: "Why is Option A better than what I grow now?", am: "አማራጭ ሀ አሁን ከምዘራው ለምን ይሻላል?" },
  { en: "Belg was late this year. What should I plant?", am: "ዘንድሮ በልግ ዘገየ። ምን ልዝራ?" },
  { en: "What should I ask my Development Agent?", am: "የልማት ሠራተኛዬን ምን ልጠይቅ?" },
];

export function AskPanel({ lang, facts, online }: { lang: Lang; facts: string; online: boolean }) {
  const t = (l: L) => tr(lang, l);
  const [q, setQ] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const ask = async (question: string) => {
    if (!question.trim() || busy) return;
    const history = turns;
    setTurns([...history, { role: "user", content: question }, { role: "assistant", content: "" }]);
    setQ("");
    setBusy(true);
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lang, question, facts, history }),
        signal: ac.signal,
      });
      if (!res.ok || !res.body) throw new Error(await res.text() || `HTTP ${res.status}`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let text = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        text += dec.decode(value, { stream: true });
        setTurns([...history, { role: "user", content: question }, { role: "assistant", content: text }]);
      }
    } catch (e) {
      const msg = !online
        ? t({ en: "You are offline. The AI needs internet — everything else in Zer works offline.", am: "ከመስመር ውጭ ነዎት። AI ኢንተርኔት ይፈልጋል — የቀረው የዘር ክፍል ያለ ኢንተርኔት ይሠራል።" })
        : (e as Error).message;
      setTurns([...history, { role: "user", content: question }, { role: "assistant", content: `⚠️ ${msg}` }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 space-y-3">
      <h2 className="font-bold">💬 {t({ en: "Ask Zer", am: "ዘርን ይጠይቁ" })}</h2>
      <p className="text-xs text-[var(--muted)]">
        {t({ en: "Answers use only the numbers on this page (NASA data + Ethiopian studies). AI explains — it does not decide for you. Needs internet.",
          am: "መልሶቹ በዚህ ገጽ ላይ ያሉትን ቁጥሮች ብቻ ይጠቀማሉ (የናሳ መረጃ + የኢትዮጵያ ጥናቶች)። AI ያብራራል — ለእርስዎ አይወስንም። ኢንተርኔት ይፈልጋል።" })}
      </p>
      <div className="space-y-2" aria-live="polite">
        {turns.map((m, i) => (
          <div key={i} className={m.role === "user" ? "text-right" : ""}>
            <div className={`inline-block max-w-[90%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm text-left ${m.role === "user" ? "bg-[var(--accent)] text-white" : "bg-[var(--bare)]"}`}>
              {m.content || (busy && i === turns.length - 1 ? "…" : "")}
            </div>
            {m.role === "assistant" && m.content && !busy && <div className="mt-1"><SpeakButton text={m.content} lang={lang} /></div>}
          </div>
        ))}
      </div>
      {turns.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {SUGGESTED.map((s) => (
            <button key={s.en} type="button" onClick={() => ask(t(s))} disabled={busy}
              className="rounded-full border border-[var(--line)] px-3 py-1 text-xs hover:bg-[var(--bare)]">{t(s)}</button>
          ))}
        </div>
      )}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} disabled={busy}
          placeholder={t({ en: "e.g. Should I plant teff or chickpea this year?", am: "ለምሳሌ፡ ዘንድሮ ጤፍ ልዝራ ወይስ ሽንብራ?" })}
          className="flex-1 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 py-2 text-sm" aria-label={t({ en: "Your question", am: "ጥያቄዎ" })} />
        {busy
          ? <button type="button" onClick={() => abortRef.current?.abort()} className="rounded-xl border border-[var(--line)] px-3 text-sm">{t({ en: "Stop", am: "አቁም" })}</button>
          : <button type="submit" className="rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white">{t({ en: "Ask", am: "ጠይቅ" })}</button>}
      </form>
    </section>
  );
}
