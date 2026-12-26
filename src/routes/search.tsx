import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { config } from '~/config';
import { Folder } from '~/components/Folder';
import { getSearch } from '~/lib/pages.functions';
import { count, formatDate } from '~/lib/time';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/search')({
  validateSearch: (search: Record<string, unknown>) => ({
    q: typeof search.q === 'string' || typeof search.q === 'number' ? String(search.q).slice(0, 200) : ''
  }),
  loaderDeps: ({ search }) => ({ q: search.q.trim() }),
  loader: ({ deps }) => (deps.q ? getSearch({ data: deps.q }) : []),
  head: () => seo({ title: `Search ${config.name}`, noindex: true }),
  component: SearchPage
});

function SearchPage() {
  const { q } = Route.useSearch();
  const results = Route.useLoaderData();
  const navigate = useNavigate({ from: '/search' });
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  return (
    <Folder>
      <div className='rail' aria-hidden='true' />
      <div className='plain-page'>
        <h1 className='big'>Search the line</h1>
        <form
          className='search-form'
          role='search'
          action='/search'
          onSubmit={(event) => {
            event.preventDefault();
            void navigate({ search: { q: text.trim() } });
          }}
        >
          <input
            className='box'
            type='search'
            name='q'
            aria-label='Words to look for'
            placeholder='cake, fog, umbrella'
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <button className='btn'>Search</button>
        </form>
        {q.trim() ? (
          <>
            <p role='status' style={{ marginTop: 28, fontWeight: 700 }}>
              {results.length
                ? `${count(results.length, 'piece')} with “${q.trim()}”`
                : `Nothing here has “${q.trim()}” in it. Try 1 word, or a shorter one.`}
            </p>
            {results.length ? (
              <ul className='results' style={{ marginTop: 14 }}>
                {results.map(({ stop, excerpt }) => (
                  <li key={stop.slug}>
                    <Link to='/pieces/$slug' params={{ slug: stop.slug }}>
                      {stop.title}
                    </Link>
                    <p>
                      <Highlight text={excerpt} query={q} />
                    </p>
                    <p className='hint' style={{ fontFamily: 'var(--display)' }}>
                      {formatDate(stop.at)}, {stop.stop}
                    </p>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : null}
      </div>
    </Folder>
  );
}

function Highlight({ text, query }: { text: string; query: string }) {
  const words = query
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['’]/g, "['’]"));
  if (!words.length) return text;
  return text
    .split(new RegExp(`(${words.join('|')})`, 'gi'))
    .map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));
}
