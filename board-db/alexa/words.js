// What was said, sorted into words to show, a question to answer, or "put that on the board".
const ASKS = /^(who|whose|what|when|where|which|why|how|is|are|am|was|were|do|does|did|can|could|will|would|should|has|have)('s|'re|'d|'ll|s)?\b/i;
// The question intents are matched on their first words, which Alexa leaves out of the slot.
const FIRST = { WhatIntent: "what", WhatsIntent: "what is", WhoIntent: "who", WhosIntent: "who is", WhenIntent: "when", WhereIntent: "where", WhichIntent: "which", WhyIntent: "why", HowIntent: "how", IsIntent: "is", AreIntent: "are", DoesIntent: "does", DidIntent: "did", CanIntent: "can", WillIntent: "will" };
// Intents that need no slot, as the sentence they stand for.
const MEANS = { BoardResumeIntent: "resume", BoardStatusIntent: "status", BoardReadIntent: "read the board", BoardWeatherIntent: "show the weather", BoardTriviaIntent: "show trivia", BoardNewsIntent: "show the news",
  BoardFactIntent: "show a fact", BoardSayingIntent: "show a saying", BoardNextIntent: "next", BoardEmailIntent: "play the email", BoardEmailStopIntent: "stop the email", BoardPageIntent: "next page",
  BoardBordersOnIntent: "turn on the borders", BoardBordersOffIntent: "turn off the borders", "AMAZON.HelpIntent": "help" };
// The sentence to check for a command. "Tell Family Board to say resume" is a message, but "resume" said after "What should the board say?" is a command.
export function heard(intent, first) {
  const name = intent?.name, slot = (n) => intent?.slots?.[n]?.value?.trim();
  if (MEANS[name]) return MEANS[name];
  if (name === "BoardPauseIntent") return slot("length") ? `pause for ${slot("length")}` : slot("time") ? `pause until ${slot("time")}` : "pause";
  if (name === "BoardAddIntent") return slot("length") ? `add ${slot("length")}` : null;
  if (name === "FeedOnIntent" || name === "FeedOffIntent") return slot("feed") ? `turn ${name === "FeedOnIntent" ? "on" : "off"} ${slot("feed")}` : null;
  if (FIRST[name]) return slot("words") ? `${FIRST[name]} ${slot("words")}` : null;
  if (name === "AnyIntent") return slot("anything");
  if (name === "SayIntent" && !first) return slot("words");
  return null;
}
export function sort(name, value) {
  const text = (value ?? "").trim();
  if (name === "ThatIntent") return { kind: "that" };
  if (!text) return null;
  if (FIRST[name]) return { kind: "ask", text: `${FIRST[name]} ${text}` };
  if (name === "AnswerIntent") return { kind: "ask", text };
  if (/^(that|this|it|the answer)( (up )?on the (board|display))?$/i.test(text)) return { kind: "that" };
  if (name === "AnyIntent" && ASKS.test(text)) return { kind: "ask", text };
  // Said after "What should the board say?", a question gets an answer too.
  if (name === "SayIntent" && /^(who|what|when|where|why|how)('s|s)?\b/i.test(text)) return { kind: "ask", text };
  return { kind: "say", text: text.replace(/ (up )?on the ((?:vesta|family) ?)?(board|display)$/i, "") };
}
