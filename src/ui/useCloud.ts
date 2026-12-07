import type { User } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SupabaseExerciseRemote,
  SupabaseRemote,
  addFriend,
  ensureProfile,
  fetchCounters,
  fetchFriends,
  fetchProgress,
  friendError,
  frenchAuthError,
  runOp,
  supabase,
  type FriendRow,
  type InviteInfo,
  type ProgressOp,
  type ServerCounters,
  type ServerProgress,
} from '../storage/cloud';
import { PendingOps, clearInvite, pendingInvite } from '../storage/pending';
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
  /** Fleurs, Étoiles, Rang calculés par le serveur (dernière valeur connue). */
  counters: ServerCounters | null;
  /** Classement de la semaine entre amis (toi compris). */
  friends: FriendRow[];
  /** Ton prénom affiché aux amis et ton code d'invitation. */
  invite: InviteInfo | null;
  /** Message sur l'ajout d'un ami (par lien ou par code). */
  notice: string | null;
}

export interface CloudExtras {
  /** Prénom affiché aux amis. */
  name: string | null;
  /** Leçons et épreuves déjà faites sur cet appareil, envoyées une fois au serveur après la connexion. */
  backfill: () => ProgressOp[];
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

const COUNTERS_KEY = 'dames.v3.counters';
function cachedCounters(): ServerCounters | null {
  try {
    const raw = JSON.parse(localStorage.getItem(COUNTERS_KEY) ?? 'null') as ServerCounters | null;
    return raw && typeof raw.fleurs === 'number' && Array.isArray(raw.exams) ? raw : null;
  } catch {
    return null;
  }
}
function cacheCounters(c: ServerCounters | null) {
  try {
    if (c) localStorage.setItem(COUNTERS_KEY, JSON.stringify(c));
    else localStorage.removeItem(COUNTERS_KEY);
  } catch {
    /* tant pis pour le cache */
  }
}
const backfillKey = (uid: string) => `dames.v3.backfilled.${uid}`;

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
  /** Signale au serveur une leçon, une épreuve ou une mission faite (mis en attente hors connexion). */
  report: (op: ProgressOp) => void;
  /** Ajoute un ami avec son code ; renvoie un message à afficher. */
  addFriendByCode: (code: string) => Promise<{ ok: boolean; message: string }>;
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
  extras?: CloudExtras,
): Cloud {
  const [user, setUser] = useState<User | null>(null);
  const [state, setState] = useState<CloudState>(() => ({
    email: null,
    status: 'signed-out',
    lastSync: null,
    progress: cachedProgress(),
    counters: cachedCounters(),
    friends: [],
    invite: null,
    notice: null,
  }));
  const pending = useRef(new PendingOps(localStorage));
  const extrasRef = useRef(extras);
  extrasRef.current = extras;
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
      // Signalements en attente (leçons, épreuves, missions) ; la première fois, on y ajoute ce qui est déjà fait ici.
      if (!localStorage.getItem(backfillKey(u.id))) {
        for (const op of extrasRef.current?.backfill() ?? []) pending.current.add(op);
        localStorage.setItem(backfillKey(u.id), '1');
      }
      const queue = pending.current.all();
      let sent = 0;
      for (const op of queue) {
        try {
          await runOp(sb, op);
          sent++;
        } catch (e) {
          // Sans code d'erreur du serveur = pas de réseau : on réessaiera. Sinon le serveur a refusé : inutile de renvoyer.
          if (!(e as { code?: string })?.code) break;
          sent++;
        }
      }
      if (sent) {
        pending.current.clear();
        for (const op of queue.slice(sent)) pending.current.add(op);
      }
      const invite = await ensureProfile(sb, extrasRef.current?.name?.trim() || null);
      // Invitation reçue par lien : on l'applique une fois connecté.
      let notice: string | null = null;
      const code = pendingInvite(localStorage);
      if (code) {
        try {
          notice = `${await addFriend(sb, code)} est maintenant ton ami.`;
        } catch (err) {
          notice = friendError(err);
        }
        clearInvite(localStorage);
      }
      // L'XP, les Fleurs, les Étoiles et le Rang sont recalculés par le serveur.
      const progress = await fetchProgress(sb);
      const counters = await fetchCounters(sb);
      const friends = await fetchFriends(sb);
      if (userRef.current?.id !== u.id) return; // déconnecté entre-temps
      cacheProgress(progress);
      cacheCounters(counters);
      setState((s) => ({ ...s, status: 'synced', lastSync: new Date(), error: undefined, progress, counters, friends, invite, notice: notice ?? s.notice }));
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
      setState((s) => ({
        email: null,
        status: 'signed-out',
        lastSync: null,
        progress: previous ? null : s.progress,
        counters: previous ? null : s.counters,
        friends: [],
        invite: null,
        notice: null,
      }));
      if (previous) {
        cacheProgress(null);
        cacheCounters(null);
      }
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

  const report = useCallback(
    (op: ProgressOp) => {
      pending.current.add(op);
      requestSync();
    },
    [requestSync],
  );

  const addFriendByCode = useCallback(async (code: string) => {
    try {
      const sb = supabase();
      const name = await addFriend(sb, code.trim().toLowerCase());
      const friends = await fetchFriends(sb);
      setState((s) => ({ ...s, friends }));
      return { ok: true, message: `${name} est maintenant ton ami.` };
    } catch (err) {
      return { ok: false, message: friendError(err) };
    }
  }, []);

  return { state, requestSync, syncNow, signIn, signUp, signOut, report, addFriendByCode };
}
