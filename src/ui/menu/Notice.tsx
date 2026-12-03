import { useEffect } from 'react';
import { useAppStore } from '../../state/appStore';

/** A dismissable message from the menus (a save recovered from its backup, an autosave that failed). */
export function Notice() {
  const notice = useAppStore((s) => s.notice);
  const setNotice = useAppStore((s) => s.setNotice);
  useEffect(() => {
    if (!notice || notice.tone === 'error') return;
    const t = window.setTimeout(() => setNotice(null), 12000);
    return () => window.clearTimeout(t);
  }, [notice, setNotice]);
  if (!notice) return null;
  return (
    <div className={`game-notice panel menu-notice--${notice.tone}`} role="status">
      {notice.text}
      <button type="button" className="btn btn--small btn--quiet" onClick={() => setNotice(null)} aria-label="Dismiss">
        ✕
      </button>
    </div>
  );
}
