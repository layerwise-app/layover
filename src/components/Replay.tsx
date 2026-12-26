import { useEffect, useMemo, useRef, useState } from 'react';
import { config } from '~/config';
import { diffWords, type DiffPart } from '~/lib/diff';
import { getReplay } from '~/lib/pages.functions';
import { count } from '~/lib/time';

type Frame = { label: string; title: string; body: string };
const SECONDS = 20;

/** "Written on the way": the saved versions of a piece, replayed in 20 seconds. */
export function Replay({ slug }: { slug: string }) {
  const [frames, setFrames] = useState<Frame[] | null>(null);
  const [state, setState] = useState<'closed' | 'loading' | 'failed' | 'open'>('closed');
  const open = async () => {
    setState('loading');
    try {
      setFrames(await getReplay({ data: slug }));
      setState('open');
    } catch {
      setState('failed');
    }
  };
  return (
    <section aria-labelledby='replay-title'>
      <h2 id='replay-title'>Written on the way</h2>
      <p>
        How this piece got written, from the first line to the last, in {SECONDS}{' '}
        seconds.
      </p>
      {state === 'open' && frames ? (
        <Player frames={frames} />
      ) : (
        <div className='btn-row' style={{ marginTop: 18 }}>
          <button type='button' className='btn plain' disabled={state === 'loading'} onClick={() => void open()}>
            {state === 'loading' ? 'Getting the drafts' : 'Watch it being written'}
          </button>
          {state === 'failed' ? (
            <p className='problem' role='alert'>
              The drafts didn’t load. Try again.
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}

type Step = { label: string; parts: DiffPart[]; from: number; to: number; size: number };

/** Each version gets time for what changed in it, with a floor so none flash by. */
export function planReplay(frames: Frame[]): Step[] {
  const steps = frames.map((frame, i) => {
    const parts = diffWords(frames[i - 1]?.body ?? '', frame.body);
    const size = parts.reduce((sum, p) => sum + (p.type === 'same' ? 0 : p.text.length), 0);
    return { label: frame.label, parts, size, weight: Math.sqrt(size) + 6 };
  });
  const total = steps.reduce((sum, step) => sum + step.weight, 0);
  let at = 0;
  return steps.map(({ weight, ...step }) => {
    const from = at;
    at += weight / total;
    return { ...step, from, to: at };
  });
}

/** The text partway through a version: cuts go first, then words come in. */
function drawStep(step: Step, progress: number): DiffPart[] {
  let left = Math.round(step.size * Math.min(1, progress / 0.86));
  const done = progress >= 0.86;
  const shown: DiffPart[] = [];
  for (const part of step.parts) {
    if (part.type === 'same') shown.push(part);
    else if (done) {
      if (part.type === 'add') shown.push({ type: 'same', text: part.text });
    } else {
      const take = Math.min(left, part.text.length);
      left -= take;
      if (part.type === 'cut') {
        if (take) shown.push({ type: 'cut', text: part.text.slice(0, take) });
        if (take < part.text.length) shown.push({ type: 'same', text: part.text.slice(take) });
      } else if (take) shown.push({ type: 'add', text: part.text.slice(0, take) });
    }
  }
  return shown;
}

function Player({ frames }: { frames: Frame[] }) {
  const steps = useMemo(() => planReplay(frames), [frames]);
  const still = useMemo(
    () => matchMedia('(prefers-reduced-motion: reduce)').matches,
    []
  );
  const [at, setAt] = useState(still ? 1 : 0);
  const [playing, setPlaying] = useState(!still);
  const page = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => button.current?.focus({ preventScroll: true }), []);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const passed = now - last;
      last = now;
      setAt((old) => {
        const next = Math.min(1, old + passed / (SECONDS * 1000));
        if (next === 1) setPlaying(false);
        return next;
      });
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const index = Math.max(0, steps.findIndex((step) => at <= step.to));
  const step = steps[index]!;
  const progress = at >= 1 ? 1 : (at - step.from) / (step.to - step.from);
  const parts = drawStep(step, progress);
  const words = parts
    .filter((part) => part.type !== 'cut')
    .map((part) => part.text)
    .join('')
    .split(/\s+/)
    .filter(Boolean).length;

  // Keep the place being written in view.
  useEffect(() => {
    const box = page.current;
    if (!box) return;
    const edits = box.querySelectorAll('ins, del');
    const last = edits[edits.length - 1] as HTMLElement | undefined;
    if (!last) return;
    const bottom = last.offsetTop + last.offsetHeight - box.offsetTop;
    box.scrollTop = Math.max(0, bottom - box.clientHeight * 0.72);
  }, [at]);

  return (
    <div className='replay'>
      <div className='replay-page' ref={page} aria-hidden={playing}>
        {parts.map((part, i) =>
          part.type === 'add' ? (
            <ins key={i}>{part.text}</ins>
          ) : part.type === 'cut' ? (
            <del key={i}>{part.text}</del>
          ) : (
            <span key={i}>{part.text}</span>
          )
        )}
      </div>
      <div className='replay-bar'>
        <button
          ref={button}
          type='button'
          className='btn small'
          onClick={() => {
            if (at >= 1) setAt(0);
            setPlaying(!playing);
          }}
        >
          {playing ? 'Pause' : at >= 1 ? 'Play again' : 'Play'}
        </button>
        <input
          type='range'
          min={0}
          max={1000}
          value={Math.round(at * 1000)}
          aria-label='Place in the replay'
          aria-valuetext={`${step.label}, ${count(words, 'word')}`}
          onChange={(event) => {
            setPlaying(false);
            setAt(Number(event.target.value) / 1000);
          }}
        />
        <output>
          {step.label}, {count(words, 'word')}
        </output>
      </div>
      <p className='hint' style={{ marginTop: 10 }}>
        {config.writer.firstName} chose to show this. {count(frames.length, 'version')}{' '}
        were saved along the way.
      </p>
    </div>
  );
}
