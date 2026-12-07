import { createContext, useContext } from 'react';
import { DEFAULT_PREFS, type Prefs } from '../storage/prefs';

/** Réglages de l'appareil, lus par le plateau où qu'il soit affiché. */
export const PrefsContext = createContext<Prefs>(DEFAULT_PREFS);

export const usePrefs = (): Prefs => useContext(PrefsContext);
