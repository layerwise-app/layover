import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll } from 'vitest';
import { close, env } from './stubs/workers';

beforeAll(async () => {
  for (const folder of readdirSync('drizzle').sort()) {
    const source = readFileSync(`drizzle/${folder}/migration.sql`, 'utf8');
    for (const statement of source.split('--> statement-breakpoint'))
      if (statement.trim()) await env.DB.prepare(statement).run();
  }
});
afterAll(close);
