// Several problems of one group of fields become one coherent message, as the design asks for:
// "Geben Sie ein gültiges Datum an" and "Geben Sie eine gültige Startzeit an" and "Geben Sie eine
// gültige Endzeit an" become "Geben Sie ein gültiges Datum, eine gültige Startzeit und Endzeit an".
// Other messages stay sentences of their own, in their order; the request to give something stands
// where the first one of them stood. Like every error message, the result ends without a period.

const ASK = /^Geben Sie (.+) an$/;

// "eine gültige Startzeit" and "eine gültige Endzeit" share "eine gültige", which the second one
// then leaves out: "eine gültige Startzeit und Endzeit".
function sharedPrefix(phrase: string): string {
  const words = phrase.split(" ");
  return words.length > 2 ? words.slice(0, -1).join(" ") : "";
}

function joinPhrases(phrases: string[]): string {
  const shortened = phrases.map((phrase, index) => {
    const prefix = sharedPrefix(phrase);
    const previous = phrases[index - 1];
    return prefix && previous && sharedPrefix(previous) === prefix
      ? phrase.slice(prefix.length + 1)
      : phrase;
  });
  if (shortened.length <= 1) return shortened.join("");
  return `${shortened.slice(0, -1).join(", ")} und ${shortened.at(-1)}`;
}

export function combineMessages(
  messages: ReadonlyArray<string | undefined | null | false>,
): string | undefined {
  const unique = [...new Set(messages.filter((message): message is string => Boolean(message)))];
  if (unique.length === 0) return undefined;

  const asks: string[] = [];
  const sentences: Array<string | typeof ASK> = [];
  for (const message of unique) {
    const ask = ASK.exec(message)?.[1];
    if (ask === undefined) {
      sentences.push(message);
    } else {
      if (asks.length === 0) sentences.push(ASK);
      asks.push(ask);
    }
  }
  return sentences
    .map((sentence) => (sentence === ASK ? `Geben Sie ${joinPhrases(asks)} an` : sentence))
    .join(". ");
}
