import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { criteriaFromFacts, rankFromFacts, rankOf, rankFactsOf } from '../progress/counters';
import { EMPTY_LEARN } from '../learn/progress';
import { addFriend, ensureProfile, fetchCounters, fetchFriends, friendError, runOp } from './cloud';
import { MemoryStorage } from './games';
import { INVITE_KEY, PendingOps, clearInvite, pendingInvite, readInviteFromUrl } from './pending';

/** Faux client : enregistre les appels rpc et renvoie la réponse prévue. */
function fake(reply: Record<string, unknown>, error: unknown = null) {
  const rpc = vi.fn(async (name: string) => ({ data: reply[name] ?? null, error }));
  return { sb: { rpc } as unknown as SupabaseClient, rpc };
}

describe('signalements de progression', () => {
  it('chaque opération appelle la bonne fonction avec les bons noms de paramètres', async () => {
    const { sb, rpc } = fake({});
    await runOp(sb, { t: 'lesson', ref: '1.2', stars: 3 });
    await runOp(sb, { t: 'exam', chapter: 2, score: 8, passed: true });
    await runOp(sb, { t: 'mission', mission: 'review' });
    expect(rpc).toHaveBeenNthCalledWith(1, 'record_lesson', expect.objectContaining({ p_ref: '1.2', p_stars: 3 }));
    expect(rpc).toHaveBeenNthCalledWith(2, 'record_exam', expect.objectContaining({ p_chapter: 2, p_score: 8, p_passed: true }));
    expect(rpc).toHaveBeenNthCalledWith(3, 'complete_mission', expect.objectContaining({ p_mission: 'review' }));
  });

  it('une erreur du serveur remonte', async () => {
    const { sb } = fake({}, { message: 'Non connecté', code: 'P0001' });
    await expect(runOp(sb, { t: 'mission', mission: 'learn' })).rejects.toBeTruthy();
  });
});

describe('compteurs et amis du serveur', () => {
  it('traduit la réponse de my_counters', async () => {
    const { sb } = fake({
      my_counters: { fleurs: 5, week_flowers: 3, streak: 2, lessons: 4, stars: 9, exams: [1, 2], rank_index: 1, wins: { facile: 2, moyen_last3: 1, difficile_last3: 0, difficile_last4: 0 } },
    });
    const c = await fetchCounters(sb);
    expect(c).toEqual({ fleurs: 5, weekFlowers: 3, streak: 2, lessons: 4, stars: 9, exams: [1, 2], rankIndex: 1, wins: { facile: 2, moyenLast3: 1, difficileLast3: 0, difficileLast4: 0 } });
  });

  it('classement, profil et ajout d’ami', async () => {
    const { sb } = fake({
      friends_week: [{ name: 'Axel', flowers: 4, me: true }, { name: 'Léa', flowers: 6, me: false }],
      ensure_profile: { display_name: 'Axel', invite_code: 'abc123def0' },
      add_friend: 'Léa',
    });
    expect(await fetchFriends(sb)).toEqual([{ name: 'Axel', flowers: 4, me: true }, { name: 'Léa', flowers: 6, me: false }]);
    expect(await ensureProfile(sb, 'Axel')).toEqual({ displayName: 'Axel', code: 'abc123def0' });
    expect(await addFriend(sb, 'abc123def0')).toBe('Léa');
  });

  it('messages d’erreur d’ami en français', () => {
    expect(friendError({ message: 'Code inconnu' })).toContain('ne correspond à personne');
    expect(friendError({ message: 'C’est ton propre code' })).toContain('propre code');
  });
});

describe('file d’attente et invitation', () => {
  it('garde les opérations et se vide', () => {
    const q = new PendingOps(new MemoryStorage());
    q.add({ t: 'lesson', ref: '1.1', stars: 2 });
    q.add({ t: 'mission', mission: 'review' });
    expect(q.all()).toHaveLength(2);
    q.clear();
    expect(q.all()).toEqual([]);
  });

  it('lit le code du lien ?ami= et refuse les codes bizarres', () => {
    const st = new MemoryStorage();
    expect(readInviteFromUrl(st, 'https://x.github.io/?ami=ABC123def0')).toBe('abc123def0');
    expect(pendingInvite(st)).toBe('abc123def0');
    expect(st.getItem(INVITE_KEY)).toBe('abc123def0');
    clearInvite(st);
    expect(pendingInvite(st)).toBeNull();
    expect(readInviteFromUrl(st, 'https://x.github.io/?ami=<script>')).toBeNull();
    expect(readInviteFromUrl(st, 'https://x.github.io/')).toBeNull();
  });
});

describe('rang calculé à partir de faits (même règle côté serveur)', () => {
  it('sans partie ni épreuve : Apprenti avec ses critères', () => {
    const facts = rankFactsOf([], EMPTY_LEARN);
    expect(rankFromFacts(facts).index).toBe(0);
    expect(rankOf([], EMPTY_LEARN).index).toBe(0);
  });

  it('les paliers suivent épreuves et victoires', () => {
    const base = { exams: [] as number[], winsFacile: 0, moyenLast3: 0, difficileLast3: 0, difficileLast4: 0 };
    expect(rankFromFacts({ ...base, exams: [1], winsFacile: 1 }).index).toBe(1);
    expect(rankFromFacts({ ...base, exams: [1, 3], winsFacile: 1, moyenLast3: 2 }).index).toBe(2);
    expect(rankFromFacts({ ...base, exams: [1, 3, 5], winsFacile: 1, moyenLast3: 2, difficileLast3: 2 }).index).toBe(3);
    expect(rankFromFacts({ ...base, exams: [1, 3, 5, 6, 7], winsFacile: 1, moyenLast3: 2, difficileLast3: 3, difficileLast4: 3 }).index).toBe(4);
    expect(criteriaFromFacts(4, base)).toEqual([]);
  });
});
