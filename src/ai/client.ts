import type { GameAnalysis, MoveFacts } from '../analysis/analyze';
import { toFEN, type Move, type Position, type Side } from '../engine';
import type { Level, LevelConfig } from './levels';
import type { ThinkResponse, WorkerRequest } from './worker';

export interface AiMoveResult {
  move: Move;
  score: number;
  depth: number;
  nodes: number;
  forced: boolean;
  ms: number;
}

interface Pending {
  resolve: (r: never) => void;
  reject: (e: Error) => void;
  onProgress?: (done: number, total: number) => void;
}

/** Côté interface : envoie les demandes au Web Worker (coup de l'ordinateur, analyse de partie). */
export class AiClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, Pending>();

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

  private send<T>(request: WorkerRequest, onProgress?: Pending['onProgress']): Promise<T | null> {
    return new Promise<T | null>((resolve, reject) => {
      this.pending.set(request.id, { resolve: resolve as Pending['resolve'], reject, onProgress });
      this.ensureWorker().postMessage(request);
    });
  }

  /** Demande un coup. La promesse donne null si la demande a été annulée entre-temps. */
  think(pos: Position, level: Level, overrides?: Partial<LevelConfig>): Promise<AiMoveResult | null> {
    return this.send({ type: 'think', id: this.nextId++, fen: toFEN(pos), level, overrides });
  }

  /** Analyse une partie terminée. Null si la demande a été annulée. */
  analyze(
    startFen: string,
    moves: string[],
    sides: Side[],
    onProgress?: (done: number, total: number) => void,
    timeMs = 300,
  ): Promise<GameAnalysis | null> {
    return this.send({ type: 'analyze', id: this.nextId++, startFen, moves, sides, timeMs }, onProgress);
  }

  /** Juge un coup joué dans une position (exercices). Null si annulé. */
  judge(fen: string, move: string, timeMs = 700): Promise<MoveFacts | null> {
    return this.send({ type: 'move', id: this.nextId++, fen, move, timeMs });
  }

  /** Annule les demandes en cours (leur réponse sera ignorée). */
  cancelAll() {
    for (const p of this.pending.values()) p.resolve(null as never);
    this.pending.clear();
  }

  /** Arrête le Worker (utile pour interrompre une analyse longue). */
  dispose() {
    this.cancelAll();
    this.worker?.terminate();
    this.worker = null;
  }

  private onMessage(msg: ThinkResponse) {
    const p = this.pending.get(msg.id);
    if (!p) return; // demande annulée
    if (msg.type === 'progress') {
      p.onProgress?.(msg.done, msg.total);
      return;
    }
    this.pending.delete(msg.id);
    if (msg.type === 'error') p.reject(new Error(msg.message));
    else if (msg.type === 'analysis') p.resolve(msg.analysis as never);
    else if (msg.type === 'facts') p.resolve(msg.facts as never);
    else
      p.resolve({
        move: { from: msg.path[0], to: msg.path[msg.path.length - 1], path: msg.path, captures: msg.captures },
        score: msg.score,
        depth: msg.depth,
        nodes: msg.nodes,
        forced: msg.forced,
        ms: msg.ms,
      } satisfies AiMoveResult as never);
  }
}
