import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { sfx, startMusic } from '../audio/sfx';
import { WHITE, applyMove, coordToSquare, generateMoves, initialPosition, parseFEN, type Move, type Position } from '../engine';
import { MAX_NAME_LENGTH, cleanName, type Experience } from '../storage/profile';
import { Board } from './Board';
import { clickSquare, pendingCaptures, targetSquares, type Selection } from './selection';
import { Hib, Icon, c } from './v3/kit';

/**
 * Initiation du premier lancement (étape 6 bis), d'après docs/prototypes/initiation.html :
 * « Touche pour entrer », ouverture cinématique (hibiscus, titre doré, plateau qui se remplit), puis on joue
 * avant de lire : 1) première prise, 2) rafle, 3) regarder avant de jouer (essai-erreur sans pénalité).
 * Le prénom n'est demandé qu'à la fin, puis une partie Facile coachée démarre. Pas d'e-mail.
 * Tout se joue sur le vrai plateau, avec le moteur de l'appli.
 */
export type InitiationStart = 'play' | 'home';

export interface InitiationProps {
  /** Rejeu depuis Moi : pas de prénom à redemander. */
  replay?: boolean;
  initialName?: string;
  onDone: (name: string, experience: Experience, start: InitiationStart) => void;
  /** Ouvre la fenêtre de connexion (« j'ai déjà un compte »). */
  onAccount?: () => void;
  /** Quitte l'initiation (rejeu). */
  onClose?: () => void;
}

type Phase = 'gate' | 'intro' | 'welcome' | 'lesson' | 'finale';

const sq = (r: number, col: number) => coordToSquare(r, col);
const NO = new Set<number>();

/** Positions de départ des trois leçons (les Blancs montent). Cases : 32 = ligne 6, colonne 3, etc. */
const LESSON_FEN = [
  'W:W32:B18', // 1. un pion doré, un pion noir
  'W:W41:B37,28,9,5', // 2. rafle de deux pions
  'W:W33:B22,10,1', // 3. regarder avant de jouer
];

interface Message {
  title: string;
  text: ReactNode;
  button?: { label: string; ghost?: boolean; action: () => void };
}

/** Une fois le plateau rempli : les pions arrivent des bords vers le centre. */
function filledPosition(step: number): Position {
  const start = initialPosition();
  const board = start.board.slice();
  // step = nombre de rangées posées de chaque côté (0 à 4).
  for (let s = 1; s <= 50; s++) {
    const row = Math.floor((s - 1) / 5);
    const fromEdge = row <= 3 ? row : 9 - row;
    if (fromEdge >= step) board[s] = 0;
  }
  return { board, turn: start.turn };
}

export function Initiation({ replay = false, initialName = '', onDone, onAccount, onClose }: InitiationProps) {
  const [phase, setPhase] = useState<Phase>(replay ? 'welcome' : 'gate');
  const [position, setPosition] = useState<Position>(() => (replay ? initialPosition() : filledPosition(0)));
  const [lastMove, setLastMove] = useState<Move | null>(null);
  const [ply, setPly] = useState(0);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [hint, setHint] = useState<number | null>(null);
  const [locked, setLocked] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [lesson, setLesson] = useState(0);
  const [stage, setStage] = useState<'move' | 'capture'>('move');
  const [name, setName] = useState(initialName);
  const [skipped, setSkipped] = useState(false);
  const [boardVisible, setBoardVisible] = useState(replay);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const later = useCallback((ms: number, fn: () => void) => {
    timers.current.push(setTimeout(fn, ms));
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const legal = useMemo(() => (position.turn === WHITE ? generateMoves(position) : []), [position]);

  const play = useCallback(
    (move: Move, from: Position) => {
      const next = applyMove(from, move);
      setPosition(next);
      setLastMove(move);
      setPly((n) => n + 1);
      return next;
    },
    [],
  );

  // ---------- Déroulé ----------
  const enter = () => {
    sfx.soft();
    try {
      startMusic(); // ne démarre que si le réglage « musique » est activé
    } catch {
      /* audio indisponible */
    }
    setPhase('intro');
  };

  const welcome = useCallback(() => {
    setPhase('welcome');
    setBoardVisible(true);
    setHint(null);
    setMessage({
      title: 'Bienvenue.',
      text: (
        <>
          Ici, pas de règles à lire avant de jouer. <b>Tu apprends en jouant</b>, trois petits moments, deux minutes.
        </>
      ),
      button: { label: 'Commencer', action: () => startLesson(0) },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ouverture cinématique : titre, puis plateau qui se remplit.
  useEffect(() => {
    if (phase !== 'intro') return;
    if (skipped) {
      setPosition(filledPosition(4));
      welcome();
      return;
    }
    later(2800, () => {
      setBoardVisible(true);
      [1, 2, 3, 4].forEach((s) => later(s * 260, () => setPosition(filledPosition(s))));
      later(1500, welcome);
    });
  }, [phase, skipped, later, welcome]);

  // Rejeu : le plateau est déjà posé.
  useEffect(() => {
    if (replay) welcome();
  }, [replay, welcome]);

  function startLesson(n: number, again = false) {
    setPhase('lesson');
    setLesson(n);
    setStage('move');
    setSelection(null);
    setLastMove(null);
    setLocked(false);
    setPosition(parseFEN(LESSON_FEN[n]));
    setPly((p) => p + 1);
    const piece = n === 0 ? sq(6, 3) : n === 1 ? sq(8, 1) : sq(6, 5);
    setHint(piece);
    if (n === 0) setMessage({ title: 'Ton pion, c’est le doré.', text: 'Touche-le, puis choisis une case.' });
    if (n === 1)
      setMessage({
        title: 'Maintenant, le plus beau coup des dames.',
        text: (
          <>
            Après une prise, si tu peux encore prendre, <b>tu continues</b>. Ça s’appelle une rafle. Touche ton pion, puis la dernière case du chemin.
          </>
        ),
      });
    if (n === 2)
      setMessage({
        title: again ? 'On recommence.' : 'Le secret des bons joueurs.',
        text: again ? (
          <>
            Cette fois, regarde le pion noir <b>avant</b> de choisir ta case.
          </>
        ) : (
          <>
            <b>Avant chaque coup, ils regardent ce que l’adversaire pourra prendre.</b> À toi : avance ton pion.
          </>
        ),
      });
  }

  function nextLesson(n: number) {
    if (n < 3) startLesson(n);
    else finale();
  }

  function finale() {
    setPhase('finale');
    setLesson(3);
    setSelection(null);
    setLastMove(null);
    setHint(null);
    setLocked(false);
    setPosition(initialPosition());
    setPly((p) => p + 1);
    sfx.win();
    setMessage({
      title: 'Tu connais l’essentiel.',
      text: replay ? 'Le reste, tu l’apprends en jouant. Bonne partie !' : 'Le reste, tu l’apprendras en jouant. Comment doit-on t’appeler ?',
    });
  }

  function onPlayerMove(move: Move) {
    setSelection(null);
    setHint(null);
    const after = play(move, position);
    if (lesson === 0 && stage === 'move') {
      // L'ordinateur se colle à toi : il vient juste en haut à droite de ton pion.
      setLocked(true);
      setMessage({ title: 'À l’ordinateur…', text: '' });
      later(700, () => {
        const target = sq(4, moveColumn(move) + 1);
        const reply = generateMoves(after).find((m) => m.to === target) ?? generateMoves(after)[0];
        const next = play(reply, after);
        setStage('capture');
        setLocked(false);
        setHint(generateMoves(next)[0]?.from ?? null);
        setMessage({
          title: 'Il vient de se coller à toi.',
          text: (
            <>
              Et la case juste derrière lui est libre. <b>Saute par-dessus pour le prendre.</b>
            </>
          ),
        });
      });
      return;
    }
    if (lesson === 0) {
      setMessage({
        title: 'Ton premier pion !',
        text: (
          <>
            Retiens bien : en dames, <b>si tu peux prendre, tu dois prendre</b>. C’est la règle la plus importante.
          </>
        ),
        button: { label: 'Suivant', action: () => nextLesson(1) },
      });
      return;
    }
    if (lesson === 1) {
      setMessage({
        title: 'Double prise.',
        text: (
          <>
            Deux pions d’un coup. Les meilleurs joueurs préparent ces coups à l’avance. <b>Tu apprendras à les voir venir.</b>
          </>
        ),
        button: { label: 'Suivant', action: () => nextLesson(2) },
      });
      return;
    }
    // Leçon 3 : sur la case 28, le pion noir te prend ; sur la case 29, tu es en sécurité.
    setLocked(true);
    setMessage({ title: 'À l’ordinateur…', text: '' });
    later(700, () => {
      const replies = generateMoves(after);
      if (move.to === sq(5, 4)) {
        const taken = play(replies[0], after);
        void taken;
        setLocked(false);
        setMessage({
          title: 'Aïe, il t’a pris.',
          text: (
            <>
              Ta case touchait son pion, et derrière toi la case était vide. <b>C’est l’erreur n° 1 des débutants.</b> Aucune pénalité : réessaie.
            </>
          ),
          button: { label: 'Réessayer', action: () => startLesson(2, true) },
        });
        setLocked(true);
      } else {
        play(replies.find((m) => m.to === sq(5, 2)) ?? replies[0], after);
        setLocked(false);
        setMessage({
          title: 'Parfait.',
          text: (
            <>
              Sur l’autre case, il t’aurait pris. <b>Pendant tes parties, le coach te prévient</b> avant que ce soit trop tard.
            </>
          ),
          button: { label: 'Suivant', action: () => nextLesson(3) },
        });
        setLocked(true);
      }
    });
  }

  const onSquareClick = (square: number) => {
    if (phase !== 'lesson' || locked) return;
    const r = clickSquare(position, legal, selection, square);
    if (r.kind === 'play') onPlayerMove(r.move);
    else setSelection(r.selection);
  };

  const step = phase === 'lesson' ? lesson + 1 : phase === 'finale' ? 3 : 0;
  const start = () => onDone(cleanName(name) || 'Toi', 'rules', 'play');

  if (phase === 'gate') {
    return (
      <div className="init init-gate" role="dialog" aria-modal="true" aria-label="Entrée">
        <button type="button" className="init-gate-btn" onClick={enter}>
          <Hib size={130} className="init-breathe" />
          <span>Touche pour entrer</span>
        </button>
        {onAccount && (
          <button type="button" className="link-btn init-account" onClick={onAccount}>
            J’ai déjà un compte : retrouver mes parties
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="init" role="dialog" aria-modal="true" aria-label="Initiation">
      <div className="init-top">
        {replay && onClose && (
          <button type="button" className={c('icb')} onClick={onClose} aria-label="Fermer">
            <Icon name="close" />
          </button>
        )}
        <div className="init-steps" aria-label="Étapes">
          {[1, 2, 3].map((n) => (
            <i key={n} className={n <= step ? 'on' : ''} />
          ))}
        </div>
        {phase === 'intro' && (
          <button type="button" className="chip-btn small" onClick={() => setSkipped(true)}>
            Passer
          </button>
        )}
      </div>

      {phase === 'intro' && (
        <div className="init-title" aria-hidden={boardVisible}>
          <Hib size={110} className="init-bloom" />
          <h1>
            {'CHECKERS COACH'.split('').map((ch, i) => (
              <span key={i} style={{ animationDelay: `${i * 55}ms` }}>
                {ch === ' ' ? ' ' : ch}
              </span>
            ))}
          </h1>
          <p>Apprends à ne plus perdre de pions bêtement.</p>
        </div>
      )}

      <div className={`init-board ${boardVisible ? 'on' : ''}`}>
        <Board
          position={position}
          selectedPath={selection?.path ?? []}
          targets={phase === 'lesson' && !locked ? targetSquares(legal, selection) : NO}
          pendingCaptures={phase === 'lesson' && !locked ? pendingCaptures(legal, selection) : NO}
          mustCaptureFrom={NO}
          hintSquare={phase === 'lesson' && !locked && !selection ? hint : null}
          lastMove={lastMove}
          flipped={false}
          showNumbers={false}
          disabled={phase !== 'lesson' || locked}
          onSquareClick={onSquareClick}
          effectKey={ply}
        />
      </div>

      {message && (
        <section className="init-coach glass" aria-live="polite">
          <span className="init-who">
            <Hib size={26} /> Ton coach
          </span>
          <h2>{message.title}</h2>
          {message.text ? <p>{message.text}</p> : null}
          {phase === 'finale' && !replay && (
            <div className="init-name">
              <input
                type="text"
                placeholder="Ton prénom"
                autoComplete="given-name"
                maxLength={MAX_NAME_LENGTH}
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && start()}
                autoFocus
              />
              <button type="button" className="start-btn" onClick={start}>
                Jouer ma première partie
              </button>
              <span className="init-note">Contre l’ordinateur, niveau Facile, avec le coach. Pas besoin d’e-mail.</span>
            </div>
          )}
          {phase === 'finale' && replay && (
            <button type="button" className="start-btn" onClick={() => onClose?.()}>
              Retour
            </button>
          )}
          {message.button && (
            <button type="button" className={message.button.ghost ? 'gold-btn' : 'start-btn'} onClick={message.button.action}>
              {message.button.label}
            </button>
          )}
        </section>
      )}
    </div>
  );
}

/** Colonne (0 à 9) d'une case du damier, pour viser la case voisine. */
function moveColumn(m: Move): number {
  const to = m.to;
  const row = Math.floor((to - 1) / 5);
  const i = (to - 1) % 5;
  return row % 2 === 0 ? 2 * i + 1 : 2 * i;
}
