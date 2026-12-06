import { toFEN, type Move, type Position } from '../engine';
import type { Level, LevelConfig } from './levels';
import type { ThinkRequest, ThinkResponse } from './worker';

export interface AiMoveResult {
  move: Move;
  score: number;
  depth: number;
  nodes: number;
  forced: boolean;
  ms: number;
}

/** Côté interface : envoie la position au Web Worker et attend le coup de l'ordinateur. */
export class AiClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, { resolve: (r: AiMoveResult | null) => void; reject: (e: Error) => void }>();

  private ensureWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<ThinkResponse>) => this.onMessage(e.data);
      this.worker.onerror = (e) => {
        for (const p of this.pending.values()) p.reject(new Error(e.message));
        this.pending.clear();
      };
    }
    return this.worker;
  }

  /** Demande un coup. La promesse donne null si la demande a été annulée entre-temps. */
  think(pos: Position, level: Level, overrides?: Partial<LevelConfig>): Promise<AiMoveResult | null> {
    const id = this.nextId++;
    const request: ThinkRequest = { type: 'think', id, fen: toFEN(pos), level, overrides };
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ensureWorker().postMessage(request);
    });
  }

  /** Annule les demandes en cours (leur réponse sera ignorée). */
  cancelAll() {
    for (const p of this.pending.values()) p.resolve(null);
    this.pending.clear();
  }

  dispose() {
    this.cancelAll();
    this.worker?.terminate();
    this.worker = null;
  }

  private onMessage(msg: ThinkResponse) {
    const p = this.pending.get(msg.id);
    if (!p) return; // demande annulée
    this.pending.delete(msg.id);
    if (msg.type === 'error') {
      p.reject(new Error(msg.message));
      return;
    }
    p.resolve({
      move: { from: msg.path[0], to: msg.path[msg.path.length - 1], path: msg.path, captures: msg.captures },
      score: msg.score,
      depth: msg.depth,
      nodes: msg.nodes,
      forced: msg.forced,
      ms: msg.ms,
    });
  }
}
