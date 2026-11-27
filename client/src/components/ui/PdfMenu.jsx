import { useEffect, useRef, useState } from 'react';
import { saveFile } from '../../utils/saveFile.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import './PdfMenu.css';

// The one "PDF ▾" button used everywhere a page offers a PDF: a small menu with Download and Print.
// fetchPdf() returns the PDF as a Blob; the menu saves it (Download) or opens it in a new tab to print (Print).
// onMessage(text) gets a short success line for a toast; onError(text) gets what went wrong.
export default function PdfMenu({ fetchPdf, fileName, label = 'PDF', disabled = false, describedBy, title, onMessage, onError, onStart }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState('');
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => {
      if (event.type === 'keydown' ? event.key === 'Escape' : !ref.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const fail = (err) => onError?.(cleanMessage(err?.message || 'Could not get the PDF.'));

  const download = async () => {
    setBusy('download');
    onStart?.();
    try {
      saveFile(await fetchPdf(), fileName);
      onMessage?.('Downloaded as a PDF.');
    } catch (err) {
      fail(err);
    } finally {
      setBusy('');
    }
  };

  // The tab is opened right away (inside the click), so browsers don't block it, then pointed at the PDF.
  const print = async () => {
    const tab = window.open('', '_blank');
    setBusy('print');
    onStart?.();
    try {
      const blob = await fetchPdf();
      if (tab) {
        const url = URL.createObjectURL(blob);
        tab.location.href = url;
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        onMessage?.('The PDF opened in a new tab. Use its Print button.');
      } else {
        saveFile(blob, fileName);
        onMessage?.('The new tab was blocked, so the PDF was downloaded instead. Open it to print.');
      }
    } catch (err) {
      tab?.close();
      fail(err);
    } finally {
      setBusy('');
    }
  };

  const pick = (fn) => {
    setOpen(false);
    fn();
  };

  return (
    <div className="pdfm" ref={ref}>
      <button
        type="button"
        className="btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-describedby={describedBy}
        title={title}
        disabled={disabled || busy !== ''}
        onClick={() => setOpen((v) => !v)}
      >
        {busy === 'download' ? 'Preparing PDF…' : busy === 'print' ? 'Opening…' : `${label} ▾`}
      </button>
      {open && (
        <div className="pdfm-m" role="menu">
          <button type="button" role="menuitem" onClick={() => pick(download)}>
            Download
          </button>
          <button type="button" role="menuitem" onClick={() => pick(print)}>
            Print
          </button>
        </div>
      )}
    </div>
  );
}
