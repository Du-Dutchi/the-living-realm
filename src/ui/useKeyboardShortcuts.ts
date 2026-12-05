import { useEffect } from 'react';
import { SIM_SPEEDS } from '../engine';
import type { GameSession } from '../app/GameSession';
import { useGameStore, type PanelId } from '../state/gameStore';

/** Panel hotkeys (WASD and H are taken by the camera). */
const PANEL_KEYS: Readonly<Record<string, PanelId>> = {
  KeyG: 'government',
  KeyO: 'settlement',
  KeyL: 'settlements',
  KeyP: 'population',
  KeyR: 'resources',
  KeyE: 'economy',
  KeyT: 'technology',
  KeyZ: 'hazards',
  KeyM: 'map',
  KeyC: 'chronicle',
};

/**
 * Global hotkeys: Space pause, 1–4 speed, H / Home return to the settlement,
 * Esc close the open panel (then the inspector), F centre on the observed citizen, V the settlement suitability overlay, and panel keys:
 * [ / ] previous / next settlement, N plan a new settlement,
 * G government, O settlement, L settlements, P population, R resources, E economy, T technology, Z hazards, M map, C chronicle,
 * U observation mode (the interface steps aside; U or Esc brings it back),
 * B the build catalog.
 */
export function useKeyboardShortcuts(session: GameSession): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.defaultPrevented || target?.closest('dialog[open]')) return;
      if (e.code === 'Space' && target?.closest('.info-menu, .info-section__button')) return;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const ui = useGameStore.getState();
      if (e.code === 'F3') {
        e.preventDefault();
        ui.toggleDebug();
        return;
      }
      // While the game menu is open, only Esc (close it) works.
      if (ui.gameMenuOpen) {
        if (e.code === 'Escape') ui.setGameMenu(false);
        return;
      }

      if (e.code === 'KeyU' || (e.code === 'Escape' && ui.observing)) {
        ui.setObserving(!ui.observing);
        return;
      }
      // While observing, panel keys stay quiet (the panels are hidden); time and camera keys still work.
      if (ui.observing && (PANEL_KEYS[e.code] || e.code === 'KeyN' || e.code === 'KeyV' || e.code === 'KeyX' || e.code === 'KeyB')) return;

      if (e.code === 'Space') {
        e.preventDefault();
        session.togglePause();
        return;
      }
      if (e.code === 'KeyH' || e.code === 'Home') {
        session.camera.returnHome();
        return;
      }
      if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
        session.cycleSettlement(e.code === 'BracketRight' ? 1 : -1);
        return;
      }
      if (e.code === 'KeyN') {
        const store = useGameStore.getState();
        store.setDesignating(!store.designating);
        return;
      }
      if (e.code === 'KeyB') {
        const store = useGameStore.getState();
        store.setBuildOpen(!store.buildOpen);
        return;
      }
      if (e.code === 'KeyR' && ui.placing) {
        e.preventDefault();
        ui.rotatePlacement();
        return;
      }
      if (e.code === 'KeyI' && ui.buildOpen && !ui.observing) {
        ui.toggleDiagonalGrid();
        return;
      }
      if (e.code === 'KeyV') {
        useGameStore.getState().toggleSuitability();
        return;
      }
      if (e.code === 'KeyX') {
        useGameStore.getState().toggleTrade();
        return;
      }
      const panel = PANEL_KEYS[e.code];
      if (panel) {
        useGameStore.getState().togglePanel(panel);
        return;
      }
      if (e.code === 'Escape') {
        // Close the open panel first, then stop observing a citizen.
        const store = useGameStore.getState();
        if (store.buildingMenu) store.closeBuildingMenu();
        else if (store.techTreeOpen) store.setTechTree(false);
        else if (store.placing) store.setPlacing(null);
        else if (store.pathing) store.setPathing(null);
        else if (store.buildOpen) store.setBuildOpen(false);
        else if (store.selectedBuildingId !== null) store.selectBuilding(null);
        else if (store.designating) store.setDesignating(false);
        else if (store.proposal) store.setProposal(null);
        else if (store.activePanel) store.openPanel(null);
        else if (store.selectedCitizenId !== null) store.selectCitizen(null);
        else if (store.selectedRaids.length > 0) store.selectRaids([]);
        else store.setGameMenu(true);
        return;
      }
      if (e.code === 'KeyF') {
        // Centre the camera on the observed citizen.
        const id = useGameStore.getState().selectedCitizenId;
        const c = session.simulation.state.citizens.find((x) => x.id === id);
        if (c) session.camera.focusTile(Math.floor(c.x), Math.floor(c.y));
        return;
      }
      const digit = /^Digit([1-9])$/.exec(e.code)?.[1];
      const speed = digit ? SIM_SPEEDS[Number(digit) - 1] : undefined;
      if (speed !== undefined) session.setSpeed(speed);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [session]);
}
