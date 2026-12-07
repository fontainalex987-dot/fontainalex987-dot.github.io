// Convertit le CSS de la maquette V3 (docs/prototypes/maquette-complete.html) en src/ui/v3.css.
// Les classes et identifiants sont préfixés « v3- », les variables en « --v3- » : aucun conflit avec les styles de l'appli.
// Le plateau, ses pièces et le menu du prototype ne sont pas repris (l'appli utilise son vrai plateau, src/ui/Board.tsx).
// Usage : node scripts/make-v3-css.cjs <maquette.html> <sortie.css>
const fs = require('fs');
const html = fs.readFileSync(process.argv[2], 'utf8');
const style = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>'));

// 1. Découpe en règles de premier niveau.
function parse(css) {
  const rules = [];
  let i = 0;
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open < 0) break;
    const prelude = css.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    while (j < css.length && depth > 0) {
      if (css[j] === '{') depth++;
      else if (css[j] === '}') depth--;
      j++;
    }
    rules.push({ prelude, body: css.slice(open + 1, j - 1) });
    i = j;
  }
  return rules;
}

const SKIP = /^(html$|body$|html,body|\*|button|body\.phone|body:not|\.board|\.cl\b|\.cd\b|\.num|\.nonums|\.p\b|\.p\.|\.mk|svg\.arr|\.flower|\.ringfx|\.combo|#fx|\.bhost|#proto|#pmenu|\.fbody \.bhost|body\.phone #root|#root\.m \.fbody \.bhost|\.hero \.bhost|#root\.m \.hero \.bhost|\.mini \.bhost|#root\.m \.mini \.bhost|\.onbplay \.bhost|#root\.m \.onbplay \.bhost|\.onb \.gate)/;
const VARS = ['gold2', 'gold', 'ink', 'mute', 'dim', 'ok', 'warn', 'bad', 'ruby', 'line'];
const KEYFRAMES = ['hint', 'pul', 'pop', 'fade', 'bob', 'rip', 'flow', 'blink', 'breathe'];
const IDS = ['side', 'tabs', 'view', 'focus', 'mapwrap', 'scene', 'mchips', 'msticky'];

function selector(sel) {
  return sel
    .replace(/#root\.m/g, '.v3.m')
    .replace(/#root/g, '.v3')
    .replace(new RegExp('#(' + IDS.join('|') + ')\\b', 'g'), '.v3-$1')
    .replace(/\.(?=[a-zA-Z_])([a-zA-Z0-9_-]+)/g, (m, name) => (name === 'v3' || name === 'm' ? m : '.v3-' + name))
    .replace(/\.v3-v3/g, '.v3');
}
function declarations(body) {
  let out = body;
  for (const v of VARS) out = out.split('var(--' + v + ')').join('var(--v3-' + v + ')');
  for (const k of KEYFRAMES) out = out.replace(new RegExp('animation:' + k + '\\b', 'g'), 'animation:v3-' + k);
  return out;
}

const out = [];
for (const r of parse(style)) {
  const p = r.prelude;
  if (p.startsWith('@keyframes')) {
    const name = p.replace('@keyframes', '').trim();
    out.push('@keyframes v3-' + name + '{' + r.body + '}');
    continue;
  }
  if (p.startsWith('@media')) {
    if (p.includes('prefers-reduced-motion')) out.push(p + '{.v3 *,.v3 *::before,.v3 *::after{animation:none!important;transition:none!important}}');
    continue;
  }
  if (p === ':root') {
    out.push('.v3{' + r.body.replace(/--(\w+):/g, '--v3-$1:') + '}');
    continue;
  }
  const sels = p.split(',').map((s) => s.trim()).filter((s) => !SKIP.test(s));
  if (!sels.length) continue;
  out.push(sels.map(selector).join(',') + '{' + declarations(r.body) + '}');
}
fs.writeFileSync(process.argv[3], '/* Généré par scripts/make-v3-css.cjs depuis la maquette V3 : ne pas modifier à la main. */\n' + out.join('\n') + '\n');
console.log(out.length + ' règles');
