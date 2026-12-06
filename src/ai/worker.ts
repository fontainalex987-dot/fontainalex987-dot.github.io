/// <reference lib="webworker" />
// Web Worker : l'ordinateur réfléchit ici, sans bloquer l'interface.
import { analyzeGame, type GameAnalysis } from '../analysis/analyze';
import { parseFEN, type Side } from '../engine';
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

export type WorkerRequest = ThinkRequest | AnalyzeRequest;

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
