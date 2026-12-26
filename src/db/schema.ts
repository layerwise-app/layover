import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text
} from 'drizzle-orm/sqlite-core';

// Better Auth tables. After adding an auth plugin, run
// `pnpm run auth:generate --yes`, copy only its new tables and columns from the
// generated `auth-schema.ts` into this section, then delete that file.

export const user = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' })
    .notNull()
    .default(false),
  image: text('image'),
  createdAt: integer('created_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date()),
  role: text('role'),
  banned: integer('banned', { mode: 'boolean' }).default(false),
  banReason: text('ban_reason'),
  banExpires: integer('ban_expires', { mode: 'timestamp' })
});

export const session = sqliteTable('session', {
  id: text('id').primaryKey(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  token: text('token').notNull().unique(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  impersonatedBy: text('impersonated_by')
});

export const account = sqliteTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: integer('access_token_expires_at', {
    mode: 'timestamp'
  }),
  refreshTokenExpiresAt: integer('refresh_token_expires_at', {
    mode: 'timestamp'
  }),
  scope: text('scope'),
  password: text('password'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
});

export const verification = sqliteTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  ),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  )
});

// Layover's own tables. After a change, run `pnpm run db:generate --name <what>`
// and `pnpm run db:migrate`.

const id = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const now = (name: string) =>
  integer(name, { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date());

/** The branches of the line. Copied from `src/config.ts`, which decides them. */
export const topic = sqliteTable('topic', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  position: integer('position').notNull()
});

export const photo = sqliteTable('photo', {
  id: id(),
  alt: text('alt').notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  /** Storage keys by width, smallest first. */
  sizes: text('sizes', { mode: 'json' })
    .$type<{ width: number; key: string }[]>()
    .notNull(),
  createdAt: now('created_at')
});

export const piece = sqliteTable(
  'piece',
  {
    id: id(),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull().default(''),
    stop: text('stop').notNull().default(''),
    summary: text('summary').notNull().default(''),
    body: text('body').notNull().default(''),
    topicId: text('topic_id').references(() => topic.id, {
      onDelete: 'set null'
    }),
    photoId: text('photo_id').references(() => photo.id, {
      onDelete: 'set null'
    }),
    /** `live` with a later `publishedAt` is scheduled, and is not served yet. */
    status: text('status', { enum: ['draft', 'live'] })
      .notNull()
      .default('draft'),
    publishedAt: integer('published_at', { mode: 'timestamp_ms' }),
    showReplay: integer('show_replay', { mode: 'boolean' })
      .notNull()
      .default(false),
    /** 128 random bits while the draft link is on, otherwise empty. */
    shareToken: text('share_token').unique(),
    /** Goes up with every save, so 2 open tabs can't overwrite each other. */
    rev: integer('rev').notNull().default(1),
    createdAt: now('created_at'),
    updatedAt: now('updated_at')
  },
  (table) => [index('piece_live_idx').on(table.status, table.publishedAt)]
);

export const version = sqliteTable(
  'version',
  {
    id: id(),
    pieceId: text('piece_id')
      .notNull()
      .references(() => piece.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    body: text('body').notNull(),
    /** `tab` is text from a second open tab, kept instead of lost. */
    kind: text('kind', { enum: ['auto', 'kept', 'tab'] }).notNull(),
    createdAt: now('created_at'),
    updatedAt: now('updated_at')
  },
  (table) => [index('version_piece_idx').on(table.pieceId, table.createdAt)]
);

/** A comment on a shared draft. Only the owner and people with the link see it. */
export const note = sqliteTable(
  'note',
  {
    id: id(),
    pieceId: text('piece_id')
      .notNull()
      .references(() => piece.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    body: text('body').notNull(),
    createdAt: now('created_at')
  },
  (table) => [index('note_piece_idx').on(table.pieceId)]
);

/** A person on the reader list. */
export const reader = sqliteTable(
  'reader',
  {
    id: id(),
    email: text('email').notNull().unique(),
    status: text('status', { enum: ['waiting', 'confirmed', 'left'] })
      .notNull()
      .default('waiting'),
    /** SHA-256 of the confirmation link's token. */
    confirmHash: text('confirm_hash').unique(),
    confirmExpiresAt: integer('confirm_expires_at', { mode: 'timestamp_ms' }),
    leaveToken: text('leave_token').notNull().unique(),
    createdAt: now('created_at'),
    confirmedAt: integer('confirmed_at', { mode: 'timestamp_ms' }),
    leftAt: integer('left_at', { mode: 'timestamp_ms' }),
    exportedAt: integer('exported_at', { mode: 'timestamp_ms' })
  },
  (table) => [index('reader_status_idx').on(table.status)]
);

/** A private letter to the writer about a piece. */
export const reply = sqliteTable(
  'reply',
  {
    id: id(),
    pieceSlug: text('piece_slug').notNull(),
    pieceTitle: text('piece_title').notNull(),
    name: text('name').notNull(),
    email: text('email'),
    body: text('body').notNull(),
    createdAt: now('created_at'),
    readAt: integer('read_at', { mode: 'timestamp_ms' }),
    /** When the email that mentions this letter was sent. */
    announcedAt: integer('announced_at', { mode: 'timestamp_ms' })
  },
  (table) => [
    index('reply_created_idx').on(table.createdAt),
    index('reply_announced_idx').on(table.announcedAt)
  ]
);

/** A punched ticket for a day with writing in it. */
export const ticket = sqliteTable('ticket', {
  /** `2026-05-14`, in the site's time zone. */
  day: text('day').primaryKey(),
  words: integer('words').notNull().default(0),
  layovers: integer('layovers').notNull().default(0),
  punchedAt: now('punched_at')
});

/** Counts for rate limits and the daily email total. */
export const counter = sqliteTable(
  'counter',
  {
    key: text('key').notNull(),
    window: integer('window').notNull(),
    count: integer('count').notNull().default(0)
  },
  (table) => [primaryKey({ columns: [table.key, table.window] })]
);
