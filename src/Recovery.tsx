import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { History, ShieldAlert } from "lucide-react";
import { snapshot, type Project, type Tab } from "./model.ts";
import "./recovery.css";

type Entry = { id: string; name?: string; date: number; fallback: boolean };
export type RecoveryAPI = {
  recoveries(): Promise<Entry[]>;
  recover(id: string): Promise<string>;
  checkpoint(id: string, text: string): Promise<void>;
  forget(id: string): Promise<void>;
};

const native = window.desktop;
export function useRecovery(tabs: Tab[]) {
  const [visible, show] = useState(false);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [unavailable, setUnavailable] = useState(false);
  const [pending, setPending] = useState(0);
  const [failed, setFailed] = useState(new Set<string>());
  const tracked = useRef(new Map<string, Project>());
  const latest = useRef(new Map<string, symbol>());
  function scan() {
    native.recoveries().then(
      (list) => {
        setEntries(list);
        setUnavailable(false);
      },
      () => setUnavailable(true),
    );
  }
  useEffect(scan, []);

  async function sync(id: string, doc?: Project) {
    const token = Symbol();
    latest.current.set(id, token);
    setPending((n) => n + 1);
    let ok = false;
    try {
      if (doc) await native.checkpoint(id, snapshot(doc));
      else await native.forget(id);
      ok = true;
    } catch {
      // Keep the last good copy and offer a retry for the latest revision.
    } finally {
      if (latest.current.get(id) === token) {
        latest.current.delete(id);
        setFailed((prev) => {
          const next = new Set(prev);
          if (ok) next.delete(id);
          else next.add(id);
          return next;
        });
      }
      setPending((n) => n - 1);
    }
  }
  useLayoutEffect(() => {
    const next = new Map<string, Project>();
    for (const { doc, saved, recoveryId: id } of tabs) {
      if (doc === saved) continue;
      next.set(id, doc);
      if (tracked.current.get(id) !== doc) void sync(id, doc);
    }
    for (const id of tracked.current.keys()) if (!next.has(id)) void sync(id);
    tracked.current = next;
  }, [tabs]);
  function retry() {
    if (unavailable) scan();
    for (const id of failed) void sync(id, tracked.current.get(id));
  }
  function dismiss(id: string) {
    setEntries((list) => list.filter((item) => item.id !== id));
  }
  return {
    visible,
    show,
    entries,
    unavailable,
    retry,
    dismiss,
    failed: failed.size > 0,
    pending,
    dirty: tabs.some((t) => t.doc !== t.saved),
  };
}
type Recovery = ReturnType<typeof useRecovery>;
export function RecoveryStatus({
  state,
  disabled,
}: {
  state: Recovery;
  disabled: boolean;
}) {
  return (
    <>
      {state.failed || state.unavailable ? (
        <button
          className="recoveryIssue"
          title="Local recovery could not be updated. Save your work manually and check free disk space and folder permissions."
          onClick={state.retry}
        >
          <ShieldAlert />
          Recovery failed · Retry
        </button>
      ) : state.pending ? (
        "Updating recovery…"
      ) : state.dirty ? (
        "Recovery ready"
      ) : null}
      {state.entries.length > 0 && (
        <button
          className="on recoveryButton"
          disabled={disabled}
          onClick={() => state.show(true)}
        >
          <History />
          Recover projects ({state.entries.length})
        </button>
      )}
    </>
  );
}
export function RecoveryDialog({
  state,
  restore,
}: {
  state: Recovery;
  restore: (id: string, text: string) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  useLayoutEffect(() => {
    dialog.current!.showModal();
  }, []);
  async function act(id: string, discard: boolean) {
    setError("");
    setWorking(true);
    try {
      if (discard) await native.forget(id);
      else await restore(id, await native.recover(id));
      state.dismiss(id);
      if (!discard || state.entries.length === 1) state.show(false);
    } catch (err) {
      setError(
        (err instanceof Error ? err.message : "Recovery failed.") +
          " The copy remains listed.",
      );
    } finally {
      setWorking(false);
      setConfirm("");
    }
  }
  return (
    <dialog
      ref={dialog}
      className="recoveryDialog"
      aria-labelledby="recoveryTitle"
      onCancel={(e) => {
        e.preventDefault();
        if (!working) state.show(false);
      }}
    >
      <h2 id="recoveryTitle">Recover projects</h2>
      <p>
        Open a copy in a new tab. Save it under a new name to keep the original
        file intact. Only applied edits are included.
      </p>
      {state.unavailable ? (
        <button onClick={state.retry}>
          Could not read local copies · Retry
        </button>
      ) : (
        !state.entries.length && <p>No interrupted projects found.</p>
      )}
      {state.entries.map(({ id, name, date, fallback }) => (
        <div key={id} className="recoveryRow">
          <div>
            <strong>{name ?? "Damaged project"}</strong>
            <small>{new Date(date).toLocaleString()}</small>
            {fallback && (
              <small>Latest copy damaged. Earlier copy available.</small>
            )}
            {!name && <small>No intact copy found.</small>}
          </div>
          {confirm === id ? (
            <>
              <button disabled={working} onClick={() => setConfirm("")}>
                Cancel
              </button>
              <button
                className="recoveryIssue"
                disabled={working}
                onClick={() => act(id, true)}
              >
                Delete copies
              </button>
            </>
          ) : (
            <>
              <button disabled={working} onClick={() => setConfirm(id)}>
                Discard
              </button>
              <button
                className="on"
                disabled={working || !name}
                onClick={() => act(id, false)}
              >
                Open copy
              </button>
            </>
          )}
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
      <div className="recoveryActions">
        {working && "Working…"}
        <button disabled={working} onClick={() => state.show(false)}>
          Close
        </button>
      </div>
    </dialog>
  );
}
