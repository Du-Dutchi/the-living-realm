import { useMemo, useState } from 'react';
import { useGameSession } from '../../app/GameSession';
import { useGameStore } from '../../state/gameStore';

/**
 * The council's judgement of a proposed settlement: the exact site it would
 * choose, every founding requirement (met or not, with the numbers), the
 * route and its dangers. The player may approve only when all are met.
 */
export function ExpansionDialog() {
  const session = useGameSession();
  const proposal = useGameStore((s) => s.proposal);
  const setProposal = useGameStore((s) => s.setProposal);
  const setDesignating = useGameStore((s) => s.setDesignating);
  // Re-judge a few times a day, not every frame (it searches a route).
  const stamp = useGameStore((s) => Math.floor((s.snapshot?.tick ?? 0) / 50));
  const [message, setMessage] = useState<string | null>(null);
  const evaluation = useMemo(
    () => (proposal ? session.simulation.evaluateExpansion(proposal.x, proposal.y) : null),
    [proposal, stamp, session],
  );
  const designating = useGameStore((s) => s.designating);
  if (designating) {
    return <div className="designate-hint panel small">Click the map roughly where the new settlement should go · the overlay shows good land · Esc to cancel</div>;
  }
  if (!proposal || !evaluation) return null;
  const site = evaluation.site;
  const met = evaluation.requirements.filter((r) => r.met).length;

  const approve = (): void => {
    const result = session.approveExpansion(proposal.x, proposal.y);
    if (result.settlementId === null) {
      setMessage('The council could not send the expedition: a requirement is no longer met.');
      return;
    }
    setMessage(null);
    setProposal(null);
    useGameStore.getState().openPanel('settlements');
  };

  return (
    <div className="expansion-dialog panel" role="dialog" aria-label="Plan a new settlement">
      <header className="expansion-dialog__head">
        <h2>A new settlement</h2>
        <button type="button" className="btn btn--small btn--quiet" onClick={() => setProposal(null)} aria-label="Close">
          ✕
        </button>
      </header>
      <p className="small">
        {site ? (
          <>
            The council would raise the hall at{' '}
            <button type="button" className="link" onClick={() => session.camera.focusTile(site.x, site.y)}>
              {site.x}, {site.y}
            </button>
            {evaluation.suitability !== null && <> (suitability {evaluation.suitability})</>}, settled from {evaluation.fromName || 'the nearest settlement'}.
          </>
        ) : (
          <>No buildable, charted ground near {proposal.x}, {proposal.y}.</>
        )}
      </p>
      <ul className="requirements">
        {evaluation.requirements.map((r) => (
          <li key={r.id} className={r.met ? 'is-good' : 'is-bad'}>
            <span className="requirements__mark" aria-hidden>
              {r.met ? '✓' : '✗'}
            </span>
            <span>
              <strong>{r.label}</strong> <span className="dim small">{r.detail}</span>
            </span>
          </li>
        ))}
      </ul>
      {evaluation.risks.length > 0 && (
        <div className="small">
          <strong>Dangers on the way</strong>
          <ul className="risks">
            {evaluation.risks.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}
      {message && <p className="is-bad small">{message}</p>}
      <footer className="expansion-dialog__foot">
        <span className="dim small">
          {met} of {evaluation.requirements.length} requirements met
          {evaluation.ok ? ` · ${evaluation.colonists} settlers would go` : ''}
        </span>
        <span>
          <button type="button" className="btn btn--small" onClick={() => setDesignating(true)}>
            Choose elsewhere
          </button>{' '}
          <button type="button" className="btn btn--small is-active" disabled={!evaluation.ok} onClick={approve} title={evaluation.ok ? 'Send the expedition' : 'Not every requirement is met'}>
            Send the expedition
          </button>
        </span>
      </footer>
    </div>
  );
}
