import { useEffect, useRef, useState } from "react";
import { type Views, type Sheet, job } from "./sheets.ts";
import type { Item } from "../model.ts";
const empty: Views = { views: {}, size: [0, 0, 0], count: 0 };
export function useProjection(items: Item[], sheet?: Sheet) {
  const cache = useRef(new Map<string, Views>());
  const key =
    sheet && sheet.template !== "Parts list" ? JSON.stringify(job(sheet)) : "";
  const [state, set] = useState<{
    key: string;
    data?: Views;
    progress?: string;
    error?: string;
  }>({ key: "" });
  useEffect(() => {
    cache.current.clear();
  }, [items]);
  useEffect(() => {
    if (!key) return;
    const ready = cache.current.get(key);
    if (ready) {
      set({ key, data: ready });
      return;
    }
    set({ key, progress: "Building solid geometry…" });
    let worker: Worker | undefined;
    const stop = () => {
      worker?.terminate();
      clearTimeout(deadline);
      clearTimeout(start);
    };
    const fail = (error: string) => {
      stop();
      set({ key, error });
    };
    const deadline = setTimeout(
      () => fail("Projection timed out. Try a single part or a simpler view."),
      150000,
    );
    const start = setTimeout(() => {
      worker = new Worker(new URL("./project.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = ({ data }) => {
        if (data.error) return fail(data.error);
        if (data.progress) return set({ key, progress: data.progress });
        stop();
        if (cache.current.size >= 4)
          cache.current.delete(cache.current.keys().next().value!);
        cache.current.set(key, data.result);
        set({ key, data: data.result });
      };
      worker.onerror = () =>
        fail(
          "Projection worker stopped. Choose a simpler view or another part.",
        );
      worker.postMessage({ items, job: JSON.parse(key) });
    }, 160);
    return stop;
  }, [key, items]);
  return !key
    ? { key, data: empty }
    : state.key === key
      ? state
      : { key, progress: "Preparing drawing…" };
}
