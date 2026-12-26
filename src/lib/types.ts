import type { PhotoSource } from '~/lib/markdown';

export type Photo = PhotoSource & { id: string; alt: string };

/** What a list shows about a published piece. Never holds the text. */
export type Stop = {
  slug: string;
  title: string;
  stop: string;
  summary: string;
  topicId: string;
  /** When it was published, in milliseconds. */
  at: number;
  words: number;
  seconds: number;
  photo: Photo | null;
  replay: boolean;
};

export type PieceStatus = 'draft' | 'live';

export type DeskPiece = {
  id: string;
  slug: string;
  title: string;
  stop: string;
  topicId: string;
  status: PieceStatus;
  publishedAt: number | null;
  updatedAt: number;
  words: number;
  shared: boolean;
  notes: number;
};

export type PieceFields = {
  title: string;
  stop: string;
  summary: string;
  body: string;
  topicId: string;
  photoId: string | null;
  slug: string;
  showReplay: boolean;
};

export type EditorPiece = PieceFields & {
  id: string;
  status: PieceStatus;
  publishedAt: number | null;
  shareToken: string | null;
  rev: number;
  updatedAt: number;
  createdAt: number;
  photos: Photo[];
};

export type SaveResult =
  | { saved: true; rev: number; at: number; slug: string }
  | { saved: false; current: EditorPiece };

export type VersionInfo = {
  id: string;
  title: string;
  body: string;
  kind: 'auto' | 'kept' | 'tab';
  at: number;
  words: number;
};

export type Note = { id: string; name: string; body: string; at: number };

export type Letter = {
  id: string;
  pieceSlug: string;
  pieceTitle: string;
  name: string;
  email: string | null;
  body: string;
  at: number;
  read: boolean;
};

export type ReaderInfo = {
  id: string;
  email: string;
  status: 'waiting' | 'confirmed' | 'left';
  at: number;
  /** Left after being in an export, so the email tool still has them. */
  leftSinceExport: boolean;
};

export type TicketInfo = { day: string; words: number; layovers: number };

export type Desk = {
  pieces: DeskPiece[];
  tickets: TicketInfo[];
  today: string;
  unreadLetters: number;
  readers: number;
  samplesShowing: boolean;
};

export type ImportPiece = PieceFields & {
  status: PieceStatus;
  publishedAt: number | null;
};

export type ExportPiece = PieceFields & {
  status: PieceStatus;
  publishedAt: number | null;
};

/**
 * Everything the writer's room can do. The real room runs these on the server
 * after checking for the owner; the demo runs the same list in the browser.
 */
export interface WriterApi {
  desk(input: null): Promise<Desk>;
  getPiece(input: { id: string }): Promise<EditorPiece>;
  createPiece(input: null): Promise<{ id: string }>;
  savePiece(input: {
    id: string;
    rev: number;
    fields: PieceFields;
  }): Promise<SaveResult>;
  /** `at: null` publishes now; a later time schedules the piece. */
  publish(input: { id: string; at: number | null }): Promise<EditorPiece>;
  unpublish(input: { id: string }): Promise<EditorPiece>;
  deletePiece(input: { id: string }): Promise<null>;
  listVersions(input: { id: string }): Promise<VersionInfo[]>;
  restoreVersion(input: {
    id: string;
    versionId: string;
  }): Promise<EditorPiece>;
  shareDraft(input: { id: string; on: boolean }): Promise<{
    token: string | null;
  }>;
  listNotes(input: { id: string }): Promise<Note[]>;
  deleteNote(input: { id: string }): Promise<null>;
  addPhoto(input: {
    alt: string;
    width: number;
    height: number;
    files: { width: number; blob: Blob }[];
  }): Promise<Photo>;
  describePhoto(input: { id: string; alt: string }): Promise<null>;
  finishLayover(input: { words: number }): Promise<TicketInfo>;
  listLetters(input: null): Promise<Letter[]>;
  markLetter(input: { id: string; read: boolean }): Promise<null>;
  deleteLetter(input: { id: string }): Promise<null>;
  listReaders(input: null): Promise<ReaderInfo[]>;
  exportReaders(input: null): Promise<{ csv: string; total: number }>;
  importPieces(input: { pieces: ImportPiece[] }): Promise<{ added: number }>;
  exportPieces(input: null): Promise<{ pieces: ExportPiece[]; photos: Photo[] }>;
}
