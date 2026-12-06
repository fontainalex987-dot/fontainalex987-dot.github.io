import type { User } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SupabaseExerciseRemote,
  SupabaseRemote,
  fetchProgress,
  frenchAuthError,
  supabase,
  type ServerProgress,
} from '../storage/cloud';
import { syncExercises, type ExerciseStore } from '../storage/exercises';
import type { GameStore } from '../storage/games';
import { syncGames, type SyncResult } from '../storage/sync';

export type CloudStatus = 'signed-out' | 'syncing' | 'synced' | 'offline' | 'error';

export interface CloudState {
  email: string | null;
  status: CloudStatus;
  lastSync: Date | null;
  error?: string;
  /** XP calculée par le serveur (dernière valeur connue, gardée pour le mode hors connexion). */
  progress: ServerProgress | null;
}

const PROGRESS_KEY = 'dames.progress.v1';

function cachedProgress(): ServerProgress | null {
  try {
    const raw = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? 'null') as ServerProgress | null;
    return raw && typeof raw.xp === 'number' && Array.isArray(raw.days) ? raw : null;
  } catch {
    return null;
  }
}

function cacheProgress(p: ServerProgress | null) {
  try {
    if (p) localStorage.setItem(PROGRESS_KEY, JSON.stringify(p));
    else localStorage.removeItem(PROGRESS_KEY);
  } catch {
    /* stockage indisponible : tant pis pour le cache */
  }
}

export interface Cloud {
  state: CloudState;
  /** Demande une synchronisation bientôt (regroupe les demandes rapprochées). */
  requestSync: () => void;
  syncNow: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<string | null>;
  /** Crée le compte. needsConfirmation : un e-mail de confirmation a été envoyé. */
  signUp: (email: string, password: string) => Promise<{ error: string | null; needsConfirmation: boolean }>;
  signOut: () => Promise<void>;
}

const DEBOUNCE_MS = 1500;
const PERIOD_MS = 60_000;

/** Connexion au compte et synchronisation automatique des parties. */
export function useCloud(
  store: GameStore,
  exercises: ExerciseStore,
  onPulled: (result: SyncResult) => void,
  /** Appelé quand des résultats d'exercices sont arrivés d'un autre appareil. */
  onExercises?: () => void,
): Cloud {
  const [user, setUser] = useState<User | null>(null);
  const [state, setState] = useState<CloudState>(() => ({
    email: null,
    status: 'signed-out',
    lastSync: null,
    progress: cachedProgress(),
  }));
  const userRef = useRef<User | null>(null);
  const running = useRef(false);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onPulledRef = useRef(onPulled);
  onPulledRef.current = onPulled;
  const onExercisesRef = useRef(onExercises);
  onExercisesRef.current = onExercises;

  const syncNow = useCallback(async () => {
    const u = userRef.current;
    if (!u) return;
    if (running.current) {
      again.current = true;
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setState((s) => ({ ...s, status: 'offline' }));
      return;
    }
    running.current = true;
    setState((s) => ({ ...s, status: 'syncing', error: undefined }));
    try {
      const sb = supabase();
      const result = await syncGames(store, new SupabaseRemote(sb, u.id));
      const ex = await syncExercises(exercises, new SupabaseExerciseRemote(sb, u.id));
      // L'XP est recalculée par le serveur après l'envoi des parties et des exercices.
      const progress = await fetchProgress(sb);
      if (userRef.current?.id !== u.id) return; // déconnecté entre-temps
      cacheProgress(progress);
      setState((s) => ({ ...s, status: 'synced', lastSync: new Date(), error: undefined, progress }));
      if (result.pulled.length || result.dropped.length) onPulledRef.current(result);
      if (ex.pulled) onExercisesRef.current?.();
    } catch (err) {
      setState((s) => ({ ...s, status: 'error', error: frenchAuthError(err) }));
    } finally {
      running.current = false;
      if (again.current) {
        again.current = false;
        void syncNow();
      }
    }
  }, [store, exercises]);

  const requestSync = useCallback(() => {
    if (!userRef.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void syncNow(), DEBOUNCE_MS);
  }, [syncNow]);

  // Session enregistrée + changements de connexion.
  useEffect(() => {
    const sb = supabase();
    let alive = true;
    void sb.auth.getSession().then(({ data }) => {
      if (alive) setUser(data.session?.user ?? null);
    });
    const { data } = sb.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);

  // Connexion : on synchronise tout de suite.
  useEffect(() => {
    const previous = userRef.current;
    userRef.current = user;
    if (!user) {
      // Au démarrage, la session n'est pas encore lue : on garde l'XP en cache jusqu'à une vraie déconnexion.
      setState((s) => ({ email: null, status: 'signed-out', lastSync: null, progress: previous ? null : s.progress }));
      if (previous) cacheProgress(null);
      return;
    }
    setState((s) => ({ ...s, email: user.email ?? null }));
    if (previous?.id !== user.id) void syncNow();
  }, [user, syncNow]);

  // Retour de connexion, retour sur l'appli, et vérification régulière.
  useEffect(() => {
    if (!user) return;
    const onOnline = () => void syncNow();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void syncNow();
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') void syncNow();
    }, PERIOD_MS);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(interval);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [user, syncNow]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
    return error ? frenchAuthError(error) : null;
  }, []);

  const signUp = useCallback(async (email: string, password: string) => {
    const { data, error } = await supabase().auth.signUp({
      email: email.trim(),
      password,
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) return { error: frenchAuthError(error), needsConfirmation: false };
    return { error: null, needsConfirmation: !data.session };
  }, []);

  const signOut = useCallback(async () => {
    await supabase().auth.signOut();
  }, []);

  return { state, requestSync, syncNow, signIn, signUp, signOut };
}
