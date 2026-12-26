import { useCallback, useEffect, useRef, useState } from 'react';
import { Friendly } from '~/lib/friendly';
import type { EditorPiece, PieceFields, WriterApi } from '~/lib/types';

/**
 * Saves the piece as it's written. Every change is first kept in this browser,
 * then sent. If the connection drops it keeps trying, and if another tab saved
 * something else, it stops and asks instead of overwriting.
 */

type Backup = { rev: number; at: number; fields: PieceFields };
const backupKey = (base: string, id: string) => `layover:unsaved:${base}:${id}`;

export function readBackup(base: string, id: string): Backup | null {
  try {
    const text = localStorage.getItem(backupKey(base, id));
    return text ? (JSON.parse(text) as Backup) : null;
  } catch {
    return null;
  }
}

export const pickFields = (piece: PieceFields): PieceFields => ({
  title: piece.title,
  stop: piece.stop,
  summary: piece.summary,
  body: piece.body,
  topicId: piece.topicId,
  photoId: piece.photoId,
  slug: piece.slug,
  showReplay: piece.showReplay
});
const same = (a: PieceFields, b: PieceFields) =>
  JSON.stringify(pickFields(a)) === JSON.stringify(pickFields(b));

export type SaveState =
  | { kind: 'saved'; at: number }
  | { kind: 'saving' }
  | { kind: 'offline' }
  | { kind: 'problem'; message: string }
  | { kind: 'conflict'; current: EditorPiece };

export function useAutosave({
  api,
  base,
  piece,
  onSlug,
  onOther
}: {
  api: WriterApi;
  base: string;
  piece: EditorPiece;
  /** The address can change with the title. */
  onSlug: (slug: string) => void;
  /** Another tab saved while this one had nothing unsaved. */
  onOther: () => void;
}) {
  const id = piece.id;
  const [state, setState] = useState<SaveState>({ kind: 'saved', at: piece.updatedAt });
  const latest = useRef<PieceFields>(pickFields(piece));
  const saved = useRef<PieceFields>(pickFields(piece));
  const rev = useRef(piece.rev);
  const busy = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stopped = useRef(false);
  const channel = useRef<BroadcastChannel | null>(null);
  const handlers = useRef({ onSlug, onOther });
  handlers.current = { onSlug, onOther };

  const keep = useCallback(() => {
    try {
      localStorage.setItem(
        backupKey(base, id),
        JSON.stringify({ rev: rev.current, at: Date.now(), fields: latest.current })
      );
    } catch {
      // Storage is full or off. The next save still goes out.
    }
  }, [base, id]);
  const clear = useCallback(() => {
    try {
      localStorage.removeItem(backupKey(base, id));
    } catch {
      // Nothing was kept.
    }
  }, [base, id]);

  const save = useCallback(async (): Promise<void> => {
    clearTimeout(timer.current);
    if (busy.current) {
      await busy.current;
      return save();
    }
    if (stopped.current || same(latest.current, saved.current)) return;
    const sending = latest.current;
    const run = async () => {
      setState({ kind: 'saving' });
      try {
        const result = await api.savePiece({ id, rev: rev.current, fields: sending });
        if (result.saved) {
          rev.current = result.rev;
          saved.current = sending;
          if (result.slug !== sending.slug) {
            saved.current = { ...saved.current, slug: result.slug };
            if (latest.current.slug === sending.slug)
              latest.current = { ...latest.current, slug: result.slug };
            handlers.current.onSlug(result.slug);
          }
          if (same(latest.current, saved.current)) clear();
          else keep();
          setState({ kind: 'saved', at: result.at });
          channel.current?.postMessage({ id, rev: result.rev });
        } else if (
          result.current.body === sending.body &&
          result.current.title === sending.title
        ) {
          // The other tab saved the same words, so there is nothing to choose.
          rev.current = result.current.rev;
          setState({ kind: 'saved', at: result.current.updatedAt });
          timer.current = setTimeout(() => void save(), 50);
        } else {
          stopped.current = true;
          setState({ kind: 'conflict', current: result.current });
        }
      } catch (error) {
        keep();
        if (error instanceof Friendly) {
          setState({ kind: 'problem', message: error.message });
          timer.current = setTimeout(() => void save(), 15_000);
        } else {
          setState({ kind: 'offline' });
          timer.current = setTimeout(() => void save(), 4000);
        }
      }
    };
    busy.current = run();
    await busy.current;
    busy.current = null;
  }, [api, clear, id, keep]);

  const change = useCallback(
    (fields: Partial<PieceFields>) => {
      latest.current = { ...latest.current, ...fields };
      if (same(latest.current, saved.current)) return;
      keep();
      if (stopped.current) return;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void save(), 900);
    },
    [keep, save]
  );

  /** Takes a copy of the piece from the server as the new starting point. */
  const accept = useCallback(
    (next: EditorPiece) => {
      clearTimeout(timer.current);
      rev.current = next.rev;
      latest.current = saved.current = pickFields(next);
      stopped.current = false;
      clear();
      setState({ kind: 'saved', at: next.updatedAt });
    },
    [clear]
  );

  /** Keeps this tab's text. The other copy stays in the list of versions. */
  const keepMine = useCallback(
    (current: EditorPiece) => {
      rev.current = current.rev;
      saved.current = pickFields(current);
      stopped.current = false;
      void save();
    },
    [save]
  );

  useEffect(() => {
    const now = () => void save();
    const hide = () => document.visibilityState === 'hidden' && now();
    window.addEventListener('online', now);
    document.addEventListener('visibilitychange', hide);
    channel.current = new BroadcastChannel(`layover:${base}`);
    channel.current.onmessage = (event: MessageEvent<{ id: string; rev: number }>) => {
      if (
        event.data.id === id &&
        event.data.rev > rev.current &&
        !busy.current &&
        same(latest.current, saved.current)
      )
        handlers.current.onOther();
    };
    return () => {
      window.removeEventListener('online', now);
      document.removeEventListener('visibilitychange', hide);
      channel.current?.close();
      channel.current = null;
      clearTimeout(timer.current);
      void save();
    };
  }, [base, id, save]);

  return { state, change, save, accept, keepMine, latest };
}
