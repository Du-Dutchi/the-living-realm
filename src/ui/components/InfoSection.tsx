import { useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export function InfoSection({ title, children, details, className = 'section' }: {
  title: string;
  children: ReactNode;
  details: ReactNode;
  className?: string;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const info = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const open = () => {
    setMenu(null);
    setShowDetails(true);
    dialog.current?.showModal();
  };

  return (
    <section className={className} aria-label={title} onContextMenu={(event) => {
      if ((event.target as HTMLElement).closest('dialog')) return;
      event.preventDefault();
      const bounds = event.currentTarget.getBoundingClientRect();
      setMenu({
        x: Math.max(4, Math.min(event.clientX || bounds.left, window.innerWidth - 108)),
        y: Math.max(4, Math.min(event.clientY || bounds.top, window.innerHeight - 48)),
      });
    }}>
      <div className="info-section__summary">
        {children}
        <button ref={info} type="button" className="btn btn--small btn--quiet info-section__button"
          aria-label={`Info about ${title}`} aria-haspopup="dialog" onClick={open}>ⓘ</button>
      </div>
      {menu && createPortal(
        <div className="info-menu" onClick={() => setMenu(null)} onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setMenu(null);
        }}>
          <div className="panel info-menu__popup" style={{ left: menu.x, top: menu.y }}>
            <button autoFocus type="button" className="btn" aria-haspopup="dialog"
              onKeyDown={(event) => {
                if (event.key !== 'Escape') return;
                event.preventDefault();
                event.stopPropagation();
                setMenu(null);
                info.current?.focus();
              }}
              onClick={open}>Info</button>
          </div>
        </div>,
        document.body,
      )}
      <dialog ref={dialog} className="panel section-info" aria-labelledby={titleId}
        onClose={() => {
          setShowDetails(false);
          info.current?.focus();
        }}>
        <header className="section-info__head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="btn btn--small" onClick={() => dialog.current?.close()}>Close</button>
        </header>
        {showDetails && details}
      </dialog>
    </section>
  );
}
