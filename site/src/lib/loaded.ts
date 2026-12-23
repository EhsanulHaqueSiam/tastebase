import { useEffect, useState } from "react";

export function useLoaded() {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (document.readyState === "complete") return setLoaded(true);
    const on = () => setLoaded(true);
    addEventListener("load", on, { once: true });
    return () => removeEventListener("load", on);
  }, []);
  return loaded;
}
