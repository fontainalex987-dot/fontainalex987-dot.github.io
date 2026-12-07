import { describe, expect, it } from 'vitest';
import { DEFAULT_AUDIO, HIJAZ, captureRatio, comboText, hz, sfx, applyAudioSettings, currentAudioSettings } from '../src/audio/sfx';
import { DEFAULT_PREFS, PREFS_KEY, PrefsStore } from '../src/storage/prefs';
import { MemoryStorage } from '../src/storage/games';

describe('sons : règles du prototype validé', () => {
  it('chaque prise d’une rafle monte d’un ton (rapport 2^(2/12))', () => {
    expect(captureRatio(1)).toBe(1);
    expect(captureRatio(2)).toBeCloseTo(1.1225, 3);
    expect(captureRatio(3)).toBeCloseTo(1.2599, 3);
  });

  it('compteur de rafle : rien pour une prise simple, « Double prise ×2 », « Rafle de N pions ! »', () => {
    expect(comboText(1)).toBeNull();
    expect(comboText(2)).toBe('Double prise ×2');
    expect(comboText(3)).toBe('Rafle de 3 pions !');
    expect(comboText(5)).toBe('Rafle de 5 pions !');
  });

  it('musique en gamme hijaz, notes calculées par demi-tons', () => {
    expect(HIJAZ[0]).toBe(0);
    expect(HIJAZ).toContain(1); // seconde augmentée caractéristique : 1 puis 4
    expect(hz(12, 146.83)).toBeCloseTo(293.66, 1);
  });

  it('sans navigateur audio, aucun son ne fait échouer le jeu ; la musique est désactivée par défaut', () => {
    expect(DEFAULT_AUDIO.music).toBe(false);
    expect(() => {
      sfx.move();
      sfx.capture(2);
      sfx.crown();
      sfx.tap();
    }).not.toThrow();
    applyAudioSettings({ ...DEFAULT_AUDIO, sound: false });
    expect(currentAudioSettings().sound).toBe(false);
    expect(() => sfx.capture(3)).not.toThrow();
  });
});

describe('réglages sonores', () => {
  it('valeurs par défaut : sons et vibration activés, musique désactivée', () => {
    const store = new PrefsStore(new MemoryStorage());
    expect(store.get()).toEqual(DEFAULT_PREFS);
    expect(DEFAULT_PREFS).toMatchObject({ sound: true, music: false, vibration: true });
  });

  it('les réglages sont gardés ; un ancien profil (sans les sons) reçoit les valeurs par défaut', () => {
    const storage = new MemoryStorage();
    const store = new PrefsStore(storage);
    store.save({ ...DEFAULT_PREFS, music: true, musicVolume: 30, fxVolume: 55 });
    expect(store.get()).toMatchObject({ music: true, musicVolume: 30, fxVolume: 55 });
    storage.setItem(PREFS_KEY, JSON.stringify({ showNumbers: false }));
    expect(store.get()).toEqual({ ...DEFAULT_PREFS, showNumbers: false });
    storage.setItem(PREFS_KEY, JSON.stringify({ fxVolume: 900 }));
    expect(store.get().fxVolume).toBe(80);
  });
});
