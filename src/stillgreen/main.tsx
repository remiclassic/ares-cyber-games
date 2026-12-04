import "./style.css";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { Quick } from "./quick/Quick";
import { App } from "./ui/App";

// Two ways to play: the full incident, or quick rounds of a minute each (?quick).
function Root() {
  const [quick, setQuick] = useState(() => new URLSearchParams(window.location.search).has("quick"));
  const swap = (next: boolean) => {
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("quick", "1");
    else url.searchParams.delete("quick");
    window.history.replaceState(null, "", url);
    setQuick(next);
  };
  return quick ? <Quick onFull={() => swap(false)} /> : <App onQuick={() => swap(true)} />;
}

createRoot(document.getElementById("app")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
