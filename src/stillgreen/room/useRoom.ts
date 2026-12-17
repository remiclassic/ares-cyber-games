import { useEffect, useRef, useState } from "react";
import type { RoomOptions } from "./room";
import type { RoomApi, RoomView } from "./view";

export function useRoom(active: boolean, view: RoomView, station: string | null, options: RoomOptions, onUnavailable: () => void) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const room = useRef<RoomApi | null>(null);
  const current = useRef({ view, station, options, onUnavailable });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    current.current = { view, station, options, onUnavailable };
  }, [view, station, options, onUnavailable]);
  useEffect(() => room.current?.update(view), [view]);
  useEffect(() => room.current?.focus(station), [station]);

  useEffect(() => {
    setReady(false);
    if (!active) return;
    const canvas = canvasRef.current!;
    const labels = labelsRef.current!;
    const load = new AbortController();
    const { signal } = load;
    import("./room")
      .then(async ({ createRoom }) => {
        signal.throwIfAborted();
        const api = await createRoom(canvas, labels, current.current.options, signal, () => {
          if (!signal.aborted) setReady(true);
        });
        if (signal.aborted) return api.dispose();
        room.current = api;
        api.update(current.current.view);
        api.focus(current.current.station, true);
      })
      .catch((error) => {
        if (signal.aborted) return;
        console.warn("Still Green: 3D room unavailable, using the flat view.", error);
        current.current.onUnavailable();
      });
    return () => {
      load.abort();
      room.current?.dispose();
      room.current = null;
    };
  }, [active]);

  return { canvasRef, labelsRef, loading: active && !ready };
}
