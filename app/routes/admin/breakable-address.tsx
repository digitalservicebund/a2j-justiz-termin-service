import { Fragment } from "react";

// An e-mail address or a domain that may wrap after its "@" and its dots when the column is narrow,
// instead of anywhere in a word.
export function breakableAddress(address: string) {
  return address.split(/(?<=[@.])/).map((part, index) => (
    // The parts of one address never change order, so their position is a stable key.
    <Fragment key={`${index}-${part}`}>
      {index > 0 && <wbr />}
      {part}
    </Fragment>
  ));
}
