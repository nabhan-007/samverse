import { useEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

const STORAGE_KEY = "samverse_scroll_positions";

const readStored = () => {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
};

export default function ScrollRestoration() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const positionsRef = useRef(readStored());
  const keyRef = useRef(location.key);
  const pathnameRef = useRef(location.pathname);
  const restoringRef = useRef(false);

  useEffect(() => {
    keyRef.current = location.key;
    let scheduled = false;
    const onScroll = () => {
      if (restoringRef.current) return;
      const saved = positionsRef.current[keyRef.current] || 0;
      const maxScroll = document.documentElement.scrollHeight - document.documentElement.clientHeight;
      // A shrinking page during navigation clamps scrollY; do not overwrite the real position with the clamp.
      if (window.scrollY < saved && maxScroll < saved) return;
      positionsRef.current[keyRef.current] = window.scrollY;
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        try {
          sessionStorage.setItem(STORAGE_KEY, JSON.stringify(positionsRef.current));
        } catch {
          /* storage is optional */
        }
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [location.key]);

  useEffect(() => {
    const previousPathname = pathnameRef.current;
    pathnameRef.current = location.pathname;

    if (navigationType === "POP") {
      const y = positionsRef.current[location.key] || 0;
      if (!y) return undefined;
      restoringRef.current = true;
      const startedAt = Date.now();
      const restore = () => {
        if (keyRef.current !== location.key || window.scrollY >= y - 2 || Date.now() - startedAt > 4000) {
          restoringRef.current = false;
          return false;
        }
        window.scrollTo(0, y);
        return true;
      };
      restore();
      const id = window.setInterval(() => {
        if (!restore()) window.clearInterval(id);
      }, 100);
      return () => {
        window.clearInterval(id);
        restoringRef.current = false;
      };
    }

    if (location.pathname !== previousPathname) window.scrollTo(0, 0);
    return undefined;
  }, [location, navigationType]);

  return null;
}
