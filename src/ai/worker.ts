/// <reference lib="webworker" />
// Web Worker : l'ordinateur réfléchit ici, sans bloquer l'interface.
import { parseFEN } from '../engine';
import { chooseMove, type Level, type LevelConfig } from './levels';

export interface ThinkRequest {
  type: 'think';
  id: number;
  fen: string;
  level: Level;
  /** Réglages particuliers (par exemple un temps plus court pour un indice). */
  overrides?: Partial<LevelConfig>;
}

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
  | { type: 'error'; id: number; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (event: MessageEvent<ThinkRequest>) => {
  const req = event.data;
  if (req.type !== 'think') return;
  const start = performance.now();
  try {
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
