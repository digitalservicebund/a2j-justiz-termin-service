import type { FormatOptionLabelMeta } from "react-select";

import type { AutoSuggestOption } from "./types";

const escapeRegExp = (text: string) => text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

function splitHighlightWord(text: string | undefined, matchWord: string): string[] {
  if (!text) return [];
  if (matchWord === "") return [text];
  return text.split(new RegExp(`(${escapeRegExp(matchWord)})`, "gi"));
}

// Every part is an element, never a bare text node next to elements: browser translation replaces
// text nodes, which makes React fail when it updates them. The key holds the text, so changed text
// mounts a new element.
const renderHighlightText = (wordParts: string[], matchWord: string) =>
  wordParts
    .filter((wordPart) => wordPart !== "")
    .map((wordPart, index) =>
      wordPart.toLowerCase() === matchWord.toLowerCase() ? (
        // oxlint-disable-next-line react/no-array-index-key
        <strong key={`${wordPart}-${index}`}>{wordPart}</strong>
      ) : (
        // oxlint-disable-next-line react/no-array-index-key
        <span key={`${wordPart}-${index}`}>{wordPart}</span>
      ),
    );

// An entry of the list with the typed text in bold, and its second line under it. The chosen
// entry in the field shows its label only.
export function AutoSuggestFormatOptionLabel(
  { label, subDescription }: AutoSuggestOption,
  { context, inputValue }: FormatOptionLabelMeta<AutoSuggestOption>,
) {
  if (context === "value") return <span>{label}</span>;
  const word = inputValue.trim();
  return (
    <div className="kern-body auto-suggest__option">
      {renderHighlightText(splitHighlightWord(label, word), word)}
      {subDescription && (
        <div className="auto-suggest__sub-description">
          {renderHighlightText(splitHighlightWord(subDescription, word), word)}
        </div>
      )}
    </div>
  );
}
