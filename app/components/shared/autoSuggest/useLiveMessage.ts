import { useEffect, useRef, useState } from "react";

const DEFAULT_ANNOUNCE_DELAY_MS = 100;

// A message for an ARIA live region. Clearing it first and changing the key makes screen readers
// announce the same message again; the short delay lets them notice the change.
export function useLiveMessage() {
  const [liveMessage, setLiveMessage] = useState("");
  const [liveMessageKey, setLiveMessageKey] = useState(0);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // A message still waiting when the field goes away is dropped.
  useEffect(
    () => () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    },
    [],
  );

  const announceLiveMessage = (message: string, delay = DEFAULT_ANNOUNCE_DELAY_MS) => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setLiveMessage("");
    setLiveMessageKey((key) => key + 1);
    timeoutRef.current = setTimeout(() => {
      setLiveMessage(message);
      timeoutRef.current = null;
    }, delay);
  };

  return { liveMessage, liveMessageKey, announceLiveMessage };
}
