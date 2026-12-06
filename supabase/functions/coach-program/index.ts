// Coach Claude : bilan de la partie et programme de la séance suivante.
// La clé Claude (ANTHROPIC_API_KEY) est un secret de la fonction, jamais envoyée au navigateur.
// Le plafond mensuel (COACH_MONTHLY_CAP_EUR, 5 € par défaut) est appliqué ici, côté serveur.
// Une seule demande par partie : la réponse est gardée dans la table coach_programs, et une
// deuxième demande pour la même partie (autre appareil) la renvoie sans rappeler Claude.
import Anthropic from 'npm:@anthropic-ai/sdk';
import { createClient } from 'npm:@supabase/supabase-js@2';

const MODEL = 'claude-opus-5-5';
/** Tarif Claude Opus 5.5 en dollars par jeton (4 $ / 20 $ par million). */
const PRICE_IN = 4 / 1_000_000;
const PRICE_OUT = 20 / 1_000_000;
/** Conversion approximative pour l'affichage et le plafond (la facture Anthropic est en dollars). */
const EUR_PER_USD = 0.92;
const CAP_EUR = Number(Deno.env.get('COACH_MONTHLY_CAP_EUR') ?? '5') || 5;
const MAX_PAYLOAD_CHARS = 30_000;
/** Une demande « en cours » plus vieille que ça est considérée comme abandonnée. */
const PENDING_TIMEOUT_MS = 3 * 60_000;

const FOCUSES = ['reply', 'combination', 'support', 'gain', 'precision'];

const SCHEMA = {
  type: 'object',
  properties: {
    focus: { type: 'string', enum: FOCUSES },
    message: { type: 'string' },
    why: { type: 'string' },
    method: { type: 'array', items: { type: 'string' } },
  },
  required: ['focus', 'message', 'why', 'method'],
  additionalProperties: false,
};

const SYSTEM = `Tu es le coach de dames internationales (damier 10×10) d'un joueur débutant, dans son appli d'entraînement personnelle.
Après chaque partie, tu reçois en JSON les mesures faites par l'ordinateur de l'appli : la partie qui vient de se terminer, l'objectif qui avait été fixé pour cette partie, le profil du joueur sur ses dernières parties et la liste des points de travail possibles.

Ton travail : faire le bilan de la partie et choisir ce qu'il doit travailler à la prochaine séance.

Règles :
- Appuie-toi UNIQUEMENT sur les faits fournis. Ne calcule pas de coups toi-même et n'invente aucun coup ni aucune suite : l'ordinateur a déjà fait ce travail. Tu peux citer les coups présents dans les données (ex. « au coup 12, 32-28 »).
- « focus » : choisis UN point parmi « choix_possibles » (son « id »). En général le défaut le plus fréquent ou celui qui coûte le plus cher ; tiens compte des tendances (un point déjà en progrès peut laisser la place à un autre) et privilégie un point avec des exercices disponibles quand c'est pertinent.
- « message » : le bilan de la partie en 3 à 5 phrases, en tutoyant le joueur par son prénom. Dis si l'objectif de la partie est atteint (s'il y en avait un), une chose qu'il a bien faite d'après les chiffres, et l'erreur principale avec un exemple tiré des coups à revoir.
- « why » : 1 ou 2 phrases qui expliquent ce choix avec les chiffres du profil.
- « method » : 2 ou 3 conseils concrets et courts pour la prochaine partie, adaptés à ses erreurs.
- Écris en français simple, pour un débutant : phrases courtes, pas de jargon technique, ne parle ni de « moteur », ni d'« évaluation », ni de « profondeur ». Dis « l'ordinateur » pour l'adversaire. Sois encourageant mais honnête.`;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

function monthStart(): string {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function cleanCoach(raw: unknown, allowed: string[]) {
  const c = raw as { focus?: unknown; message?: unknown; why?: unknown; method?: unknown };
  if (!c || typeof c.message !== 'string' || typeof c.why !== 'string' || !Array.isArray(c.method)) return null;
  const focus = typeof c.focus === 'string' && allowed.includes(c.focus) ? c.focus : allowed[0];
  if (!focus) return null;
  return {
    focus,
    message: c.message.slice(0, 2000),
    why: c.why.slice(0, 800),
    method: c.method.filter((m): m is string => typeof m === 'string').slice(0, 4).map((m) => m.slice(0, 400)),
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ status: 'error', message: 'Méthode non permise.' }, 405);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: userData } = await admin.auth.getUser(token);
  const user = userData?.user;
  if (!user) return json({ status: 'error', message: 'Connecte-toi (Profil) pour utiliser le coach Claude.' }, 401);

  let body: { action?: string; payload?: Record<string, unknown> };
  try {
    body = await req.json();
  } catch {
    return json({ status: 'error', message: 'Demande illisible.' }, 400);
  }

  const { data: rows, error: sumError } = await admin
    .from('coach_programs')
    .select('cost_usd')
    .eq('user_id', user.id)
    .gte('created_at', monthStart());
  if (sumError) return json({ status: 'error', message: sumError.message }, 500);
  const spentEur = round2((rows ?? []).reduce((s, r) => s + Number(r.cost_usd), 0) * EUR_PER_USD);
  const usage = { spentEur, capEur: CAP_EUR };

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) return json({ status: 'not-configured' });
  if (body.action === 'status') return json({ status: 'ready', ...usage });
  if (body.action !== 'program') return json({ status: 'error', message: 'Action inconnue.' }, 400);

  const payload = body.payload;
  const gameId = payload?.gameId;
  if (typeof gameId !== 'string' || gameId.length < 3 || gameId.length > 100) {
    return json({ status: 'error', message: 'Partie manquante.' }, 400);
  }
  const text = JSON.stringify(payload);
  if (text.length > MAX_PAYLOAD_CHARS) return json({ status: 'error', message: 'Données trop longues.' }, 400);

  // Déjà demandé pour cette partie ?
  const { data: existing } = await admin
    .from('coach_programs')
    .select('status, result, created_at, cost_usd')
    .eq('user_id', user.id)
    .eq('game_id', gameId)
    .maybeSingle();
  if (existing?.status === 'done' && existing.result) return json({ status: 'ok', coach: existing.result, cached: true, ...usage });
  if (existing?.status === 'pending' && Date.now() - new Date(existing.created_at).getTime() < PENDING_TIMEOUT_MS) {
    return json({ status: 'pending' });
  }

  if (spentEur >= CAP_EUR) return json({ status: 'cap-reached', ...usage });

  // Réserve la partie (évite deux appels payants si le PC et le téléphone demandent en même temps).
  const previousCost = Number(existing?.cost_usd ?? 0);
  if (existing) {
    const { data: taken } = await admin
      .from('coach_programs')
      .update({ status: 'pending', created_at: new Date().toISOString() })
      .eq('user_id', user.id)
      .eq('game_id', gameId)
      .eq('created_at', existing.created_at)
      .select('game_id');
    if (!taken?.length) return json({ status: 'pending' });
  } else {
    const { error: lockError } = await admin.from('coach_programs').insert({ user_id: user.id, game_id: gameId, status: 'pending' });
    if (lockError) return json({ status: 'pending' });
  }

  const allowed = Array.isArray(payload!.choix_possibles)
    ? (payload!.choix_possibles as { id?: unknown }[]).map((c) => c.id).filter((id): id is string => typeof id === 'string' && FOCUSES.includes(id))
    : [];
  if (!allowed.length) allowed.push('precision');

  let cost = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  try {
    const client = new Anthropic({ apiKey });
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      // Si Claude Opus 5.5 refuse la demande, l'API la relance sur le modèle de secours recommandé.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      system: SYSTEM,
      messages: [{ role: 'user', content: text }],
    } as never);
    const usageTokens = (response as { usage?: { input_tokens?: number; output_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number } }).usage ?? {};
    inputTokens = (usageTokens.input_tokens ?? 0) + (usageTokens.cache_creation_input_tokens ?? 0) + (usageTokens.cache_read_input_tokens ?? 0);
    outputTokens = usageTokens.output_tokens ?? 0;
    cost = inputTokens * PRICE_IN + outputTokens * PRICE_OUT;

    const r = response as { stop_reason?: string; content: { type: string; text?: string }[] };
    if (r.stop_reason === 'refusal') throw new Error('Claude a refusé de répondre.');
    if (r.stop_reason === 'max_tokens') throw new Error('Réponse de Claude incomplète.');
    const block = r.content.find((b) => b.type === 'text');
    const coach = cleanCoach(JSON.parse(block?.text ?? 'null'), allowed);
    if (!coach) throw new Error('Réponse de Claude illisible.');

    await admin
      .from('coach_programs')
      .update({
        status: 'done',
        model: MODEL,
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        cost_usd: previousCost + cost,
        result: coach,
      })
      .eq('user_id', user.id)
      .eq('game_id', gameId);
    const spentNow = round2(spentEur + cost * EUR_PER_USD);
    return json({ status: 'ok', coach, cached: false, spentEur: spentNow, capEur: CAP_EUR });
  } catch (e) {
    // Échec : la partie pourra être redemandée ; ce qui a déjà été facturé reste compté dans le plafond.
    await admin
      .from('coach_programs')
      .update({ status: 'failed', input_tokens: inputTokens, output_tokens: outputTokens, cost_usd: previousCost + cost })
      .eq('user_id', user.id)
      .eq('game_id', gameId);
    const message =
      e instanceof Anthropic.AuthenticationError
        ? 'La clé Claude du serveur est refusée.'
        : e instanceof Anthropic.RateLimitError
          ? 'Claude est surchargé : réessaie plus tard.'
          : e instanceof Anthropic.APIError
            ? `Erreur Claude (${e.status}).`
            : e instanceof Error
              ? e.message
              : String(e);
    return json({ status: 'error', message });
  }
});
