import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Liste les fichiers de public/ (icônes, manifest) pour les mettre en cache. */
function publicFiles(dir = 'public'): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...publicFiles(full));
    else out.push('/' + relative('public', full).split('\\').join('/'));
  }
  return out;
}

/** Génère /sw.js avec la liste de tous les fichiers construits (mode hors connexion). */
function serviceWorker(): Plugin {
  return {
    name: 'dames-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle).map((f) => '/' + f);
      const files = ['/', ...publicFiles(), ...built.filter((f) => f !== '/index.html')];
      const template = readFileSync('src/pwa/sw-template.js', 'utf8');
      // La version change si un fichier OU le service worker lui-même change.
      const version = createHash('sha256').update(files.join('\n') + template).digest('hex').slice(0, 12);
      const source = template
        .replace('__VERSION__', version)
        .replace('__PRECACHE__', JSON.stringify(files, null, 2));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
