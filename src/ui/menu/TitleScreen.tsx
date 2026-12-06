import { useEffect } from 'react';
import titleArt from './title-art.png';

export function TitleScreen({ onContinue }: { onContinue: () => void }) {
  useEffect(() => {
    const handleKey = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.key === 'Tab'
        || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      onContinue();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onContinue]);

  return (
    <main className="title-screen" aria-label="Title screen">
      <img className="title-screen__art" src={titleArt} alt="Beware The Red Ones" width={1024} height={1536} fetchPriority="high" />
      <div className="title-screen__controls">
        <p>Your fight for survival</p>
        <button type="button" className="btn title-screen__continue" onClick={onContinue}>
          Press any key to continue
        </button>
      </div>
    </main>
  );
}
