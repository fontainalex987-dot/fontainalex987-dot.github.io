/// <reference lib="webworker" />
// Web Worker : l'ordinateur réfléchit ici, sans bloquer l'interface.
import { analyzeGame, analyzeMove, type GameAnalysis, type MoveFacts } from '../analysis/analyze';
import { parseFEN, parseMove, type Side } from '../engine';
import { chooseMove, type Level, type LevelConfig } from './levels';

export interface ThinkRequest {
  type: 'think';
  id: number;
  fen: string;
  level: Level;
  /** Réglages particuliers (par exemple un temps plus court pour un indice). */
  overrides?: Partial<LevelConfig>;
}

export interface AnalyzeRequest {
  type: 'analyze';
  id: number;
  startFen: string;
  moves: string[];
  sides: Side[];
  /** Temps de recherche par position (ms). */
  timeMs: number;
}

/** Jugement d'un coup (exercices). */
export interface MoveRequest {
  type: 'move';
  id: number;
  fen: string;
  move: string;
  timeMs: number;
}

export type WorkerRequest = ThinkRequest | AnalyzeRequest | MoveRequest;

export type ThinkResponse =
  | {
      type: 'result';
      id: number;
      path: number[];
      captures: number[];
      score: number;
      depth: number;
      nodes: number;
      forced: boolean;
      ms: number;
    }
  | { type: 'progress'; id: number; done: number; total: number }
  | { type: 'analysis'; id: number; analysis: GameAnalysis }
  | { type: 'facts'; id: number; facts: MoveFacts }
  | { type: 'error'; id: number; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  const start = performance.now();
  try {
    if (req.type === 'analyze') {
      const analysis = analyzeGame(req.startFen, req.moves, {
        sides: req.sides,
        timeMs: req.timeMs,
        onProgress: (done, total) => ctx.postMessage({ type: 'progress', id: req.id, done, total } satisfies ThinkResponse),
      });
      ctx.postMessage({ type: 'analysis', id: req.id, analysis } satisfies ThinkResponse);
      return;
    }
    if (req.type === 'move') {
      const pos = parseFEN(req.fen);
      const move = parseMove(pos, req.move);
      if (!move) throw new Error(`Coup illégal : ${req.move}`);
      // Profondeur 6 au moins : un exercice doit être jugé plus sûrement qu'une partie entière.
      const facts = analyzeMove(pos, move, { timeMs: req.timeMs, minDepth: 6, maxDepth: 10 });
      ctx.postMessage({ type: 'facts', id: req.id, facts } satisfies ThinkResponse);
      return;
    }
    if (req.type !== 'think') return;
    const choice = chooseMove(parseFEN(req.fen), req.level, Math.random, req.overrides);
    const response: ThinkResponse = {
      type: 'result',
      id: req.id,
      path: choice.move.path,
      captures: choice.move.captures,
      score: choice.score,
      depth: choice.depth,
      nodes: choice.nodes,
      forced: choice.forced,
      ms: Math.round(performance.now() - start),
    };
    ctx.postMessage(response);
  } catch (err) {
    ctx.postMessage({ type: 'error', id: req.id, message: String(err) } satisfies ThinkResponse);
  }
};
