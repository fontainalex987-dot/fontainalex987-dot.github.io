import type { User } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SupabaseRemote, frenchAuthError, supabase } from '../storage/cloud';
import type { GameStore } from '../storage/games';
import { syncGames, type SyncResult } from '../storage/sync';

export type CloudStatus = 'signed-out' | 'syncing' | 'synced' | 'offline' | 'error';

export interface CloudState {
  email: string | null;
  status: CloudStatus;
  lastSync: Date | null;
  error?: string;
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
export function useCloud(store: GameStore, onPulled: (result: SyncResult) => void): Cloud {
  const [user, setUser] = useState<User | null>(null);
  const [state, setState] = useState<CloudState>({ email: null, status: 'signed-out', lastSync: null });
  const userRef = useRef<User | null>(null);
  const running = useRef(false);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onPulledRef = useRef(onPulled);
  onPulledRef.current = onPulled;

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
      const result = await syncGames(store, new SupabaseRemote(supabase(), u.id));
      if (userRef.current?.id !== u.id) return; // déconnecté entre-temps
      setState((s) => ({ ...s, status: 'synced', lastSync: new Date(), error: undefined }));
      if (result.pulled.length || result.dropped.length) onPulledRef.current(result);
    } catch (err) {
      setState((s) => ({ ...s, status: 'error', error: frenchAuthError(err) }));
    } finally {
      running.current = false;
      if (again.current) {
        again.current = false;
        void syncNow();
      }
    }
  }, [store]);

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
      setState({ email: null, status: 'signed-out', lastSync: null });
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
