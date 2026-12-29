import { useRouter } from "@tanstack/react-router";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { undoRemove } from "../server/undo";

type Notice = { text: string; token?: string };
const Context = createContext<(text: string, token: string | null) => void>(() => {});

/** Says something was removed, with a button that puts it back. `token` comes from the delete function; null when there was nothing to remove. */
export const useUndo = () => useContext(Context);

const SHOWN_MS = 10_000;

export function UndoProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [held, setHeld] = useState(false);
  const [busy, setBusy] = useState(false);
  const show = useCallback((text: string, token: string | null) => {
    if (token) setNotice({ text, token });
  }, []);
  // stays while it's pointed at or focused, so nobody has to race it
  useEffect(() => {
    if (!notice || held || busy) return;
    const t = setTimeout(() => setNotice(null), SHOWN_MS);
    return () => clearTimeout(t);
  }, [notice, held, busy]);

  async function undo(token: string) {
    setBusy(true);
    try {
      const done = await undoRemove({ data: { token } });
      await router.invalidate();
      setNotice({ text: done ? "Put back" : "That's already back, or it's too late to undo. If it's missing, you can add it again" });
    } catch (e) {
      // it's still kept, so they can try again
      setNotice({ text: e instanceof Error ? e.message : String(e), token });
    } finally {
      setBusy(false);
      setHeld(false);
    }
  }

  return (
    <Context value={show}>
      {children}
      <div className="toast-area" role="status">
        {notice && (
          <div className="toast" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
            <span>{notice.text}</span>
            {notice.token && <button type="button" className="small" disabled={busy} onClick={() => undo(notice.token!)}>Undo</button>}
          </div>
        )}
      </div>
    </Context>
  );
}
