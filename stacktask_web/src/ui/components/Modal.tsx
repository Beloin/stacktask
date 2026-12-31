import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export function Modal(props: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') props.onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')?.focus();
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [props.onClose]);
  return createPortal(
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={props.title} onMouseDown={(e) => { if (e.target === e.currentTarget) props.onClose(); }}>
      <div ref={ref} className={`modal-panel ${props.wide ? 'modal-wide' : ''}`}>
        <div className="flex items-center justify-between gap-4 mb-4">
          <h2 className="text-lg font-semibold">{props.title}</h2>
          <button className="btn-secondary text-xs" onClick={props.onClose} aria-label="Close">Close</button>
        </div>
        {props.children}
      </div>
    </div>,
    document.body,
  );
}
