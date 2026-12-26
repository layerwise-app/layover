import { createContext, useContext } from 'react';
import type { WriterApi } from '~/lib/types';

/** Which room this is: the owner's, or the demo kept in the browser. */
export type RoomContext = {
  api: WriterApi;
  /** `/dashboard` or `/demo`. */
  base: string;
  demo: boolean;
};

export const Room = createContext<RoomContext | null>(null);
export function useRoom(): RoomContext {
  const room = useContext(Room);
  if (!room) throw new Error('useRoom needs a room around it');
  return room;
}
