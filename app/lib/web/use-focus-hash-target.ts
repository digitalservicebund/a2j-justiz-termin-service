import { useEffect } from "react";
import { useLocation } from "react-router";

// A page that opens at a section (#zeitfenster) puts the focus on it, not only the view: a screen
// reader or the Tab key then goes on from there instead of from the top of the page. The section
// does not become a Tab stop. Without JavaScript the browser does the same on its own.
export function useFocusHashTarget() {
  // A new object on every navigation, also to the same section again.
  const location = useLocation();
  useEffect(() => {
    const { hash } = location;
    if (!hash) return;
    const target = document.getElementById(decodeURIComponent(hash.slice(1)));
    if (!target) return;
    if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    // The view is already there; moving it again would jump.
    target.focus({ preventScroll: true });
  }, [location]);
}
