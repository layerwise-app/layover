import { useEffect, useId, useState, type ReactNode } from 'react';
import { config, topicById, type TopicMark } from '~/config';
import type { Photo } from '~/lib/types';

/** A topic's shape, the size of the type around it. */
export function Mark({ topic, shape }: { topic?: string; shape?: TopicMark }) {
  const mark = shape ?? topicById(topic).mark;
  return (
    <svg className='mark' viewBox='0 0 20 20' aria-hidden='true'>
      {mark === 'circle' ? (
        <circle cx='10' cy='10' r='9' />
      ) : mark === 'diamond' ? (
        <path d='M10 0L20 10L10 20L0 10Z' />
      ) : mark === 'square' ? (
        <path d='M1.5 1.5H18.5V18.5H1.5Z' />
      ) : (
        <path d='M0 6H20V14H0Z' />
      )}
    </svg>
  );
}

export function Picture({
  photo,
  sizes,
  eager = false
}: {
  photo: Photo;
  sizes: string;
  eager?: boolean;
}) {
  const middle =
    photo.sizes.find((size) => size.width >= 1200) ?? photo.sizes.at(-1)!;
  return (
    <div className='photo'>
      <img
        src={middle.url}
        srcSet={photo.sizes.map((s) => `${s.url} ${s.width}w`).join(', ')}
        sizes={sizes}
        width={photo.width}
        height={photo.height}
        alt={photo.alt}
        loading={eager ? 'eager' : 'lazy'}
        fetchPriority={eager ? 'high' : 'auto'}
        decoding='async'
        draggable={false}
      />
    </div>
  );
}

/** A labeled input. The hint is read out with it. */
export function Field({
  label,
  hint,
  children,
  wide
}: {
  label: string;
  hint?: string;
  children: (props: { id: string; 'aria-describedby'?: string }) => ReactNode;
  wide?: boolean;
}) {
  const id = useId();
  return (
    <div className={wide ? 'field wide' : 'field'}>
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-describedby': hint ? `${id}-hint` : undefined })}
      {hint ? (
        <p className='hint' id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Hidden from people. A script that fills in every field gives itself away. */
export function Trap({
  value,
  onChange
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className='trap' aria-hidden='true'>
      <label>
        Leave this empty
        <input
          name='website'
          tabIndex={-1}
          autoComplete='off'
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
    </div>
  );
}

/** Runs a form's request and keeps its state in 1 place. */
export function useSend<T extends { ok: boolean; message?: string }>(
  send: () => Promise<T>
) {
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [problem, setProblem] = useState('');
  return {
    state,
    problem,
    async submit(event?: { preventDefault(): void }) {
      event?.preventDefault();
      if (state === 'sending') return false;
      setState('sending');
      setProblem('');
      try {
        const result = await send();
        if (result.ok) {
          setState('done');
          return true;
        }
        setProblem(result.message ?? 'That didn’t work. Try again.');
      } catch {
        setProblem('That didn’t go through. Check your connection and try again.');
      }
      setState('idle');
      return false;
    }
  };
}

/** True after the first render in the browser. */
export function useMounted() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}

export const roomName = `${config.writer.firstName}’s room`;
