import { useEffect, useRef, type ReactNode } from "react";

/** A dialog that's open for as long as it's rendered. `children` gets a function that closes it. */
export function Dialog({ label, onClose, children }: { label: string; onClose: () => void; children: (close: () => void) => ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return <dialog ref={ref} onClose={onClose} aria-label={label}>{children(() => ref.current?.close())}</dialog>;
}
