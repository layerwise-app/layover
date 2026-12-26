import { Link } from '@tanstack/react-router';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties
} from 'react';
import { config, topicById, type Topic } from '~/config';
import { Mark, Picture } from '~/components/Bits';
import { branchPath, layoutLine, nearestStop, toPath } from '~/lib/line';
import { count, formatDate, formatDuration, formatTime } from '~/lib/time';
import type { Stop } from '~/lib/types';
import { useReaderMemory } from '~/lib/visit';

const ACROSS = {
  before: 470,
  after: 420,
  step: 250,
  seasonGap: 130,
  lanes: [270, 330, 240, 310]
};
const DOWN = {
  before: 128,
  after: 90,
  step: 152,
  seasonGap: 76,
  lanes: [34, 78]
};

/** The 4 branches run below the line, 20px apart, until 1 is chosen. */
const RAIL_FROM = 50;
const RAIL_STEP = 20;
const CHOSEN = 84;
const CHOSEN_DOWN = 40;

export function LineMap({ stops, topic }: { stops: Stop[]; topic: Topic | null }) {
  return (
    <>
      <nav className='branches' aria-label='Branches of the line'>
        <Link
          to='/line/{-$topic}'
          params={{ topic: undefined }}
          resetScroll={false}
          activeOptions={{ exact: true }}
          activeProps={{}}
          aria-current={topic ? undefined : 'page'}
        >
          The whole line <span>{stops.length}</span>
        </Link>
        {config.topics.map((branch) => (
          <Link
            key={branch.id}
            to='/line/{-$topic}'
            params={{ topic: branch.id }}
            resetScroll={false}
            activeProps={{}}
            aria-current={topic?.id === branch.id ? 'page' : undefined}
          >
            <Mark shape={branch.mark} />
            {branch.name}{' '}
            <span>{stops.filter((stop) => stop.topicId === branch.id).length}</span>
          </Link>
        ))}
      </nav>
      <Across stops={stops} topic={topic} />
      <Down stops={stops} topic={topic} />
    </>
  );
}

const Title = ({ stops, topic }: { stops: Stop[]; topic: Topic | null }) => (
  <>
    <h1>{topic ? topic.name : 'The line'}</h1>
    <p>
      {topic
        ? topic.note
        : `${count(stops.length, 'stop')} so far. It bends when the season does.`}
    </p>
  </>
);

/** Wide screens: scroll down or drag sideways, and the line goes by. */
function Across({ stops, topic }: { stops: Stop[]; topic: Topic | null }) {
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const map = useRef<HTMLDivElement>(null);
  const [here, setHere] = useState(0);
  const [travel, setTravel] = useState(0);
  const line = useMemo(() => layoutLine(stops, ACROSS), [stops]);
  const { read } = useReaderMemory();

  const chosen = useMemo(
    () =>
      stops.flatMap((stop, i) => (!topic || stop.topicId === topic.id ? [i] : [])),
    [stops, topic]
  );
  const chosenRef = useRef(chosen);
  chosenRef.current = chosen;

  const update = useCallback(() => {
    const box = track.current?.getBoundingClientRect();
    const height = stage.current?.offsetHeight ?? 0;
    if (!box || !map.current || box.height === 0) return;
    const room = box.height - height;
    const part = room > 0 ? Math.min(1, Math.max(0, -box.top / room)) : 0;
    map.current.style.transform = `translate3d(${-part * room}px,0,0)`;
    const from = line.stops[0]!.t;
    const at = from + part * (line.stops.at(-1)!.t - from);
    const list = chosenRef.current;
    setHere(list[nearestStop(list.map((i) => line.stops[i]!), at)] ?? 0);
  }, [line]);

  useEffect(() => {
    const measure = () => {
      setTravel(Math.max(0, line.length - (stage.current?.offsetWidth ?? 0)));
      requestAnimationFrame(update);
    };
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measure);
    };
  }, [line, update]);
  useEffect(update, [chosen, update]);

  /** Scrolls the page to where this stop is the one being called out. */
  const goTo = useCallback(
    (index: number, smooth: boolean) => {
      if (!track.current) return;
      const from = line.stops[0]!.t;
      const part =
        (line.stops[index]!.t - from) / Math.max(1, line.stops.at(-1)!.t - from);
      window.scrollTo({
        top:
          window.scrollY + track.current.getBoundingClientRect().top + part * travel,
        behavior: smooth ? 'smooth' : 'auto'
      });
    },
    [line, travel]
  );

  const drag = useRef<{ x: number; moved: number; speed: number; at: number } | null>(null);
  const glide = useRef(0);
  useEffect(() => () => cancelAnimationFrame(glide.current), []);

  const now = stops[here]!;
  const railU = (id: string) =>
    RAIL_FROM + config.topics.findIndex((t) => t.id === id) * RAIL_STEP;

  return (
    <div
      className='track'
      ref={track}
      style={{ height: `calc(max(100vh, 640px) + ${travel}px)` }}
    >
      <div
        className='stage'
        ref={stage}
        onKeyDown={(event) => {
          const by = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
          if (!by) return;
          event.preventDefault();
          // The map catches up a frame later, so start from the focused stop.
          const focused = (event.target as HTMLElement).dataset.stop;
          const from = chosen.indexOf(focused === undefined ? here : Number(focused));
          const next = chosen[Math.min(chosen.length - 1, Math.max(0, from + by))]!;
          stage.current
            ?.querySelector<HTMLElement>(`[data-stop="${next}"]`)
            ?.focus({ preventScroll: true });
        }}
        onPointerDown={(event) => {
          if (event.button !== 0 || event.pointerType === 'touch') return;
          cancelAnimationFrame(glide.current);
          drag.current = { x: event.clientX, moved: 0, speed: 0, at: event.timeStamp };
        }}
        onPointerMove={(event) => {
          const state = drag.current;
          if (!state) return;
          const by = event.clientX - state.x;
          state.moved += Math.abs(by);
          if (state.moved < 5) return;
          if (!stage.current!.hasPointerCapture(event.pointerId)) {
            stage.current!.setPointerCapture(event.pointerId);
            stage.current!.classList.add('dragging');
          }
          state.speed = by / Math.max(1, event.timeStamp - state.at);
          state.x = event.clientX;
          state.at = event.timeStamp;
          window.scrollBy(0, -by);
        }}
        onPointerUp={(event) => {
          const state = drag.current;
          drag.current = null;
          stage.current!.classList.remove('dragging');
          if (!state || state.moved < 5 || event.timeStamp - state.at > 60) return;
          if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
          let speed = state.speed * 16;
          const roll = () => {
            speed *= 0.94;
            if (Math.abs(speed) < 0.4) return;
            window.scrollBy(0, -speed);
            glide.current = requestAnimationFrame(roll);
          };
          roll();
        }}
        onPointerCancel={() => {
          drag.current = null;
          stage.current!.classList.remove('dragging');
        }}
        onClickCapture={(event) => {
          // Letting go of a drag over a stop isn't a click on it.
          if (stage.current!.dataset.dragged === 'true') {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
        onPointerUpCapture={() => {
          stage.current!.dataset.dragged = String((drag.current?.moved ?? 0) >= 5);
          setTimeout(() => {
            if (stage.current) stage.current.dataset.dragged = 'false';
          });
        }}
      >
        <div className='map' ref={map} style={{ width: line.length }}>
          <svg width={line.length} height={470} aria-hidden='true'>
            {config.topics.map((branch) => {
              const on = stops.flatMap((stop, i) =>
                stop.topicId === branch.id ? [line.stops[i]!.t] : []
              );
              if (!on.length) return null;
              const picked = topic?.id === branch.id;
              const d = toPath(
                branchPath(
                  line.main,
                  on[0]!,
                  on.at(-1)!,
                  picked ? CHOSEN : railU(branch.id),
                  picked ? 60 + CHOSEN : 70,
                  endOf(line).t
                ),
                false
              );
              const state = picked ? ' chosen' : topic ? ' off' : '';
              return <path key={branch.id} className={`branch-line${state}`} d={d} />;
            })}
            <path
              className='future-line'
              d={toPath([{ t: 0, u: ACROSS.lanes[0]! }, { t: 372, u: ACROSS.lanes[0]! }], false)}
            />
            <path
              className='main-line'
              d={toPath([{ t: 384, u: ACROSS.lanes[0]! }, ...line.main.slice(1, -1), endOf(line)], false)}
            />
            <path
              className='main-line'
              d={`M${endOf(line).t} ${endOf(line).u - 34}V${endOf(line).u + 34}`}
            />
          </svg>
          <div className='line-title' style={{ top: 26 }}>
            <Title stops={stops} topic={topic} />
          </div>
          {line.seasons.map(({ season, year, at }) => (
            <p key={season + year} className='season-name' style={{ left: at.t - 21, top: 24 }}>
              {season}
              <small>{year}</small>
            </p>
          ))}
          <ol>
            {stops.map((stop, i) => {
              const { t, u } = line.stops[i]!;
              const on = !topic || stop.topicId === topic.id;
              const rail = railU(stop.topicId);
              return (
                <li key={stop.slug}>
                  <Link
                    to='/pieces/$slug'
                    params={{ slug: stop.slug }}
                    className={`halt${i === here ? ' here' : ''}${on ? '' : ' off'}`}
                    style={{ left: t, top: u }}
                    data-stop={i}
                    data-read={read.includes(stop.slug)}
                    draggable={false}
                    onFocus={(event) => {
                      if (event.currentTarget.matches(':focus-visible')) goTo(i, false);
                    }}
                  >
                    <b>{stop.title}</b>
                    <i aria-hidden='true' />
                    <span className='sr'>
                      , {formatDate(stop.at)}, {topicById(stop.topicId).name}
                    </span>
                  </Link>
                  <span
                    className='tie'
                    aria-hidden='true'
                    style={{
                      left: t,
                      top: u + (on && topic ? CHOSEN : rail),
                      opacity: on ? 1 : 0
                    }}
                  >
                    <Mark topic={stop.topicId} />
                  </span>
                </li>
              );
            })}
          </ol>
          <p className='season-name' style={{ left: endOf(line).t + 34, top: endOf(line).u - 22, fontSize: '1.0625rem', letterSpacing: 0, lineHeight: 1.3 }}>
            First stop,
            <br />
            {formatDate(stops.at(-1)!.at)}
          </p>
        </div>

        <div className='callout'>
          <div className='when'>
            <strong>{formatTime(now.at)}</strong>
            {formatDate(now.at)}
            <br />
            {now.stop}
          </div>
          <div className='say'>
            <h2>
              <Link to='/pieces/$slug' params={{ slug: now.slug }} tabIndex={-1} draggable={false}>
                {now.title}
              </Link>
            </h2>
            <p>
              {now.summary} <Mark topic={now.topicId} /> {formatDuration(now.seconds)}
            </p>
          </div>
          {now.photo ? <Picture key={now.slug} photo={now.photo} sizes='25vw' eager /> : null}
        </div>
      </div>
    </div>
  );
}

const endOf = (line: ReturnType<typeof layoutLine>) => {
  const end = line.main.at(-1)!;
  return { t: end.t - 330, u: end.u };
};

/** Phones: the same line, running down the page. */
function Down({ stops, topic }: { stops: Stop[]; topic: Topic | null }) {
  const root = useRef<HTMLDivElement>(null);
  const [here, setHere] = useState(0);
  const line = useMemo(() => layoutLine(stops, DOWN), [stops]);
  const { read } = useReaderMemory();
  const on = useMemo(
    () => stops.flatMap((stop, i) => (!topic || stop.topicId === topic.id ? [i] : [])),
    [stops, topic]
  );

  useEffect(() => {
    let frame = 0;
    const update = () => {
      const box = root.current?.getBoundingClientRect();
      if (!box?.height) return;
      const at = window.innerHeight * 0.42 - box.top;
      setHere(on[nearestStop(on.map((i) => line.stops[i]!), at)] ?? 0);
    };
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
    };
  }, [line, on]);

  const end = { t: line.length - 50, u: line.main.at(-1)!.u };
  const first = line.stops[0]!;
  return (
    <div className='down'>
      <div className='line-title'>
        <Title stops={stops} topic={topic} />
      </div>
      <div ref={root} style={{ position: 'relative', height: line.length }}>
        <svg aria-hidden='true'>
          {topic && on.length ? (
            <path
              className='branch-line chosen'
              d={toPath(
                branchPath(
                  line.main,
                  line.stops[on[0]!]!.t,
                  line.stops[on.at(-1)!]!.t,
                  CHOSEN_DOWN,
                  CHOSEN_DOWN + 14,
                  end.t
                ),
                true
              )}
            />
          ) : null}
          <path className='future-line' d={toPath([{ t: 0, u: first.u }, { t: 70, u: first.u }], true)} />
          <path className='main-line' d={toPath([{ t: 78, u: first.u }, ...line.main.slice(1, -1), end], true)} />
          <path className='main-line' d={`M${end.u - 20} ${end.t}H${end.u + 20}`} />
        </svg>
        {line.seasons.map(({ season, year, at }) => (
          <p key={season + year} className='season-name' style={{ left: at.u + (topic ? 74 : 34), top: at.t - 98 }}>
            {season}
            <small>{year}</small>
          </p>
        ))}
        <ol>
          {stops.map((stop, i) => {
            const { t, u } = line.stops[i]!;
            const shown = !topic || stop.topicId === topic.id;
            const x = topic && shown ? u + CHOSEN_DOWN : u;
            return (
              <li key={stop.slug}>
                <Link
                  to='/pieces/$slug'
                  params={{ slug: stop.slug }}
                  className={`halt${i === here && shown ? ' here' : ''}${shown ? '' : ' off'}`}
                  data-read={read.includes(stop.slug)}
                  style={
                    {
                      left: x,
                      top: t,
                      '--gap': topic && !shown ? '74px' : '34px',
                      '--room': `calc(100vw - 20px - ${x + (topic && !shown ? 74 : 34) + 14}px)`
                    } as CSSProperties
                  }
                >
                  <i aria-hidden='true' />
                  <span>
                    <b>{stop.title}</b>
                    <small>
                      <Mark topic={stop.topicId} /> {formatDate(stop.at)}
                    </small>
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
