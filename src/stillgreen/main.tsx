import "./style.css";
import { lazy, StrictMode, Suspense, useState } from "react";
import { createRoot } from "react-dom/client";

const Quick = lazy(() => import("./quick/Quick").then(({ Quick }) => ({ default: Quick })));
const App = lazy(() => import("./ui/App").then(({ App }) => ({ default: App })));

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
  return (
    <Suspense fallback={<div className="sg-preload" role="status"><strong>Still Green</strong><span>Loading the incident…</span></div>}>
      {quick ? <Quick onFull={() => swap(false)} /> : <App onQuick={() => swap(true)} />}
    </Suspense>
  );
}

createRoot(document.getElementById("app")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
