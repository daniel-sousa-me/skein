import { spoken, type Terms, type WorkStep } from "@skein/core";
import { useEffect, useRef, useState } from "react";

/** What to say on arriving at a move. Within a run of equal stitches a number is enough to keep up with the hook. */
export function sayAt(step: WorkStep, done: number, terms: Terms): string {
  if (done === 0) return spoken(step.text, terms);
  const move = step.moves[done];
  if (!move) return terms === "pt" ? "Completo" : "Done";
  // The next stitch of an increase or a fan goes into the same place, and a number would be taken for the next one.
  if (move.within && move.within.at > 1) return step.moves[done - 1].text === move.text ? (terms === "pt" ? "outra vez" : "again") : spoken(move.text, terms);
  return move.run && move.run.at > 1 ? String(move.run.at) : spoken(move.text, terms);
}

/** Reads the work aloud while `on`. Only voices on this device are used, as others send the text to a server. */
export function useSpeech(on: boolean, step: WorkStep, done: number, terms: Terms): boolean {
  const lang = terms === "pt" ? "pt" : "en", [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const last = useRef("");
  useEffect(() => {
    const synth = window.speechSynthesis;
    if (!synth) return;
    const read = () => setVoices(synth.getVoices().filter((v) => v.localService));
    read();
    synth.addEventListener("voiceschanged", read);
    return () => { synth.removeEventListener("voiceschanged", read); synth.cancel(); };
  }, []);
  const mine = voices.filter((v) => v.lang.toLowerCase().startsWith(lang));
  const voice = mine.find((v) => v.lang.replace("_", "-") === (lang === "pt" ? "pt-PT" : terms === "uk" ? "en-GB" : "en-US")) ?? mine[0];
  useEffect(() => {
    const at = `${step.id} ${done}`;
    if (!on || !voice) { last.current = ""; window.speechSynthesis?.cancel(); return; }
    if (last.current === at) return;
    last.current = at;
    const u = new SpeechSynthesisUtterance(sayAt(step, done, terms));
    u.voice = voice; u.lang = voice.lang;
    // Whoever is faster than the voice hears the newest stitch, and not a queue of old ones.
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  }, [on, voice, step, done, terms]);
  return voice !== undefined;
}
