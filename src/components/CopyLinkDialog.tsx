import { useEffect, useRef, useState } from 'react';

interface Props {
  url: string;
  onClose: () => void;
}

/**
 * Shown when the browser won't let the app write to the clipboard. The link sits in a selected,
 * read-only field so it can be copied by hand; the Copy button tries the clipboard once more.
 * Replaces window.prompt, which some browsers block or show with the link cut off.
 */
export function CopyLinkDialog({ url, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    inputRef.current?.select();
  }, []);

  const copy = async () => {
    inputRef.current?.select();
    try {
      await navigator.clipboard.writeText(url);
      setStatus('Copied.');
      return;
    } catch {
      // Clipboard API refused again; try the older selection-based copy.
    }
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    setStatus(copied ? 'Copied.' : 'Select the link and copy it with your keyboard or a long press.');
  };

  const close = () => {
    const dialog = dialogRef.current;
    if (dialog && typeof dialog.close === 'function') dialog.close(); // fires onClose
    else onClose();
  };

  return (
    <dialog ref={dialogRef} className="card copy-dialog" aria-labelledby="copy-dialog-title" onClose={onClose}>
      <h2 id="copy-dialog-title">Share your trip</h2>
      <p className="muted small">Your browser didn't let the app copy the link, so here it is to copy yourself.</p>
      <input
        ref={inputRef}
        type="text"
        readOnly
        aria-label="Share link"
        value={url}
        onFocus={(e) => e.currentTarget.select()}
      />
      <p className="small copy-status" role="status" aria-live="polite">
        {status}
      </p>
      <div className="actions">
        <button type="button" className="btn primary small" onClick={copy}>
          Copy
        </button>
        <button type="button" className="btn ghost small" onClick={close}>
          Done
        </button>
      </div>
    </dialog>
  );
}
