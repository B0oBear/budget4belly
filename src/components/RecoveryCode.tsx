import { useState } from "react";

/** A code, with a button to copy it. */
export function CodeToCopy({ code, label }: { code: string; label: string }) {
  const [says, setSays] = useState("");
  return (
    <>
      <p className="code" aria-label={label}><strong>{code}</strong></p>
      <div className="row">
        <button type="button" className="secondary" onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            setSays("Copied.");
          } catch {
            setSays("Your browser didn't let us copy it. Write it down instead.");
          }
        }}>Copy the code</button>
        <span role="status">{says}</span>
      </div>
    </>
  );
}

/** Shows a new recovery code, the only time it can be seen, until they say they've saved it. */
export function RecoveryCode({ code, onDone }: { code: string; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  return (
    <>
      <p>If you forget your password, you'll need this code to set a new one. Write it down or keep it in a password manager. We can't show it again.</p>
      <CodeToCopy code={code} label="Your recovery code" />
      <label className="tick">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        I've saved my recovery code
      </label>
      <button type="button" disabled={!saved} onClick={onDone}>Continue</button>
    </>
  );
}
