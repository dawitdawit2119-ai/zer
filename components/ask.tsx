"use client";
import { useEffect, useRef, useState } from "react";
import type { Place } from "@/lib/contracts";
import type { L } from "@/lib/i18n";
import { useLang } from "./lang";
import { StepHead, Icon } from "./ui";

/** Reads text aloud with the phone's own voice. Amharic needs an am-ET voice on the device. */
export function SpeakButton({ text }: { text: string }) {
  const { lang, t } = useLang();
  const [note, setNote] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => () => { if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel(); }, []);
  const speak = () => {
    if (!("speechSynthesis" in window)) { setNote(t({ en: "This browser cannot read aloud.", am: "ይህ አሳሽ ጮክ ብሎ ማንበብ አይችልም።" })); return; }
    const synth = window.speechSynthesis;
    if (synth.speaking) { synth.cancel(); setSpeaking(false); return; }
    const u = new SpeechSynthesisUtterance(text);
    const want = lang === "am" ? "am" : "en";
    const voice = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith(want));
    if (voice) u.voice = voice;
    u.lang = lang === "am" ? "am-ET" : "en-US";
    u.rate = 0.92;
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    if (lang === "am" && !voice) setNote("ይህ መሣሪያ የአማርኛ ድምፅ የለውም — በስልክዎ ቅንብር የአማርኛ የንግግር ድምፅ ይጫኑ።");
    setSpeaking(true);
    synth.speak(u);
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" onClick={speak} className="btn btn-ghost !min-h-[38px] !px-3.5 small" aria-pressed={speaking}
        aria-label={speaking ? t({ en: "Stop reading", am: "ማንበብ አቁም" }) : t({ en: "Read aloud", am: "ጮክ ብለህ አንብብ" })}>
        <Icon name={speaking ? "stop" : "speaker"} size={16} />{speaking ? t({ en: "Stop", am: "አቁም" }) : t({ en: "Listen", am: "ያዳምጡ" })}
      </button>
      {note && <span className="small muted">{note}</span>}
    </span>
  );
}

type Turn = { role: "user" | "assistant"; content: string };

export function AskStep({ facts, online, place }: { facts: string; online: boolean; place: Place }) {
  const { t, lang } = useLang();
  const [q, setQ] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const eth = place.countryCode === "ET" || place.country === "Ethiopia";
  const suggested: L[] = [
    { en: "Why is Option A better than what I grow now?", am: "አማራጭ ሀ አሁን ከምዘራው ለምን ይሻላል?" },
    eth ? { en: "Belg was late this year. What should I plant?", am: "ዘንድሮ በልግ ዘገየ። ምን ልዝራ?" } : { en: "The rains came late this year. What should I plant?", am: "ዘንድሮ ዝናቡ ዘገየ። ምን ልዝራ?" },
    { en: "What is the biggest risk for my field?", am: "ለማሳዬ ትልቁ አደጋ ምንድነው?" },
    eth ? { en: "What should I ask my Development Agent?", am: "የልማት ሠራተኛዬን ምን ልጠይቅ?" } : { en: "What should I ask my extension officer?", am: "የግብርና ባለሙያዬን ምን ልጠይቅ?" },
  ];

  useEffect(() => { endRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [turns]);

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
      if (!res.ok || !res.body) throw new Error((await res.text()) || `HTTP ${res.status}`);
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
      if ((e as Error).name === "AbortError") { setBusy(false); return; }
      const msg = !online
        ? t({ en: "You are offline. Ask Zer needs internet; everything else works offline.", am: "ከመስመር ውጭ ነዎት። ዘርን መጠየቅ ኢንተርኔት ይፈልጋል፤ የቀረው ሁሉ ያለ ኢንተርኔት ይሠራል።" })
        : (e as Error).message;
      setTurns([...history, { role: "user", content: question }, { role: "assistant", content: `⚠ ${msg}` }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <StepHead title={{ en: "Ask Zer", am: "ዘርን ይጠይቁ" }}
        lede={{ en: `Questions about ${place.name.en}, answered in plain words from the numbers on these pages. The AI explains; it does not decide for you.`, am: `ስለ${place.name.am} ጥያቄዎች፣ በእነዚህ ገጾች ካሉት ቁጥሮች በቀላል ቃላት የሚመለሱ። AI ያብራራል፤ ለእርስዎ አይወስንም።` }} />
      <section className="panel lift mx-auto flex max-w-4xl flex-col gap-5" aria-label={t({ en: "Conversation", am: "ውይይት" })}>
        <div className="space-y-5" aria-live="polite">
          {turns.length === 0 && (
            <div className="py-4">
              <p className="display text-[24px] leading-snug">{t({ en: "What would you like to know?", am: "ምን ማወቅ ይፈልጋሉ?" })}</p>
              <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                {suggested.map((s) => (
                  <li key={s.en}>
                    <button type="button" onClick={() => ask(t(s))} disabled={busy || !online}
                      className="w-full rounded-[14px] border px-4 py-3 text-left transition-colors hover:bg-[var(--card-2)] disabled:opacity-50" style={{ borderColor: "var(--line)" }}>
                      {t(s)}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {turns.map((m, i) => m.role === "user" ? (
            <div key={i} className="flex justify-end">
              <p className="max-w-[85%] whitespace-pre-wrap rounded-[18px] rounded-br-[6px] px-4 py-2.5" style={{ background: "var(--forest)", color: "var(--on-forest)" }}>{m.content}</p>
            </div>
          ) : (
            <div key={i} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
              <span aria-hidden className="mt-1 grid h-8 w-8 place-items-center rounded-full text-[14px]" style={{ background: "var(--gold-soft)", color: "var(--gold-ink)", fontFamily: "var(--font-eth-serif)" }}>ዘ</span>
              <div className="min-w-0">
                <p className="whitespace-pre-wrap text-[16px] leading-relaxed measure">
                  {m.content || (busy && i === turns.length - 1 ? <span className="faint">{t({ en: "Thinking…", am: "በማሰብ ላይ…" })}</span> : "")}
                </p>
                {m.content && !(busy && i === turns.length - 1) && <div className="mt-2"><SpeakButton text={m.content} /></div>}
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>
        <form className="flex gap-2 rule pt-4" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
          <label className="sr-only" htmlFor="zer-q">{t({ en: "Your question", am: "ጥያቄዎ" })}</label>
          <input id="zer-q" value={q} onChange={(e) => setQ(e.target.value)} disabled={busy} className="field flex-1 !rounded-full !px-5"
            placeholder={eth ? t({ en: "e.g. Should I plant teff or chickpea this year?", am: "ለምሳሌ፡ ዘንድሮ ጤፍ ልዝራ ወይስ ሽንብራ?" }) : t({ en: "e.g. Is a legume worth it on my field?", am: "ለምሳሌ፡ በማሳዬ ጥራጥሬ መዝራት ያዋጣል?" })} />
          {busy
            ? <button type="button" onClick={() => abortRef.current?.abort()} className="btn btn-ghost"><Icon name="stop" size={16} />{t({ en: "Stop", am: "አቁም" })}</button>
            : <button type="submit" className="btn btn-primary" disabled={!q.trim()}><Icon name="send" size={16} />{t({ en: "Ask", am: "ጠይቅ" })}</button>}
        </form>
        <p className="small faint">{online
          ? t({ en: "Needs internet. Answers use only Zer's computed facts for this place; check anything important with your extension officer.", am: "ኢንተርኔት ይፈልጋል። መልሶቹ ለዚህ ቦታ ዘር ያሰላቸውን እውነታዎች ብቻ ይጠቀማሉ፤ አስፈላጊ ነገርን ከግብርና ባለሙያዎ ጋር ያረጋግጡ።" })
          : t({ en: "You are offline. Ask Zer needs internet; everything else works offline.", am: "ከመስመር ውጭ ነዎት። ዘርን መጠየቅ ኢንተርኔት ይፈልጋል፤ የቀረው ሁሉ ያለ ኢንተርኔት ይሠራል።" })}</p>
      </section>
    </div>
  );
}
