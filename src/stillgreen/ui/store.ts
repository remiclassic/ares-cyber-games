import { useCallback, useMemo, useState } from "react";
import { INCIDENT_01 } from "../data/incident01";
import { createRun, refusal, replay, step } from "../sim/engine";
import type { Action, State } from "../sim/types";

// The game store. The save is the seed plus the action log, written after every action.
export const INC = INCIDENT_01;
const SAVE_KEY = "ares-stillgreen:save";
const HISTORY_KEY = "ares-stillgreen:history";

export type HistoryEntry = { at: string; seed: string; outcome: string; total: number; axes: number[]; minute: number };
type Save = { seed: string; log: Action[] };

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Saving is best effort.
  }
}

export function newSeed(): string {
  return Math.random().toString(36).slice(2, 8);
}

export function loadSave(): Save | null {
  const save = read<Save>(SAVE_KEY);
  return save && typeof save.seed === "string" && Array.isArray(save.log) && save.log.length > 0 ? save : null;
}

export function loadHistory(): HistoryEntry[] {
  return read<HistoryEntry[]>(HISTORY_KEY) ?? [];
}

export function addHistory(entry: HistoryEntry): void {
  write(HISTORY_KEY, [entry, ...loadHistory()].slice(0, 12));
}

export type Game = {
  s: State;
  // What the last action added to the feed, for announcing.
  act: (a: Action) => boolean;
  why: (a: Action) => string | null;
  restart: (seed: string) => void;
  resume: (save: Save) => void;
  fork: (index: number) => void;
};

export function useGame(initialSeed: string): Game {
  const [s, setS] = useState<State>(() => createRun(INC, initialSeed));
  const commit = useCallback((next: State) => {
    write(SAVE_KEY, { seed: next.seed, log: next.log });
    setS(next);
  }, []);
  const act = useCallback(
    (a: Action) => {
      const next = step(INC, s, a);
      if (next === s) return false;
      commit(next);
      return true;
    },
    [s, commit],
  );
  return useMemo(
    () => ({
      s,
      act,
      why: (a: Action) => refusal(INC, s, a),
      restart: (seed: string) => commit(createRun(INC, seed)),
      resume: (save: Save) => setS(replay(INC, save.seed, save.log)),
      fork: (index: number) => commit(replay(INC, s.seed, s.log.slice(0, index))),
    }),
    [s, act, commit],
  );
}
