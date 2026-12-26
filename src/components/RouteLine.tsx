import { useLayoutEffect, useRef, useState } from 'react';

const useBrowserLayoutEffect =
  typeof window === 'undefined' ? () => {} : useLayoutEffect;

/**
 * Draws 1 continuous line through every `.via` marker in its parent, in page
 * order. Between markers in different columns it turns at 45 degrees.
 */
export function RouteLine({ deps }: { deps: unknown }) {
  const svg = useRef<SVGSVGElement>(null);
  const [path, setPath] = useState({ d: '', width: 0 });

  useBrowserLayoutEffect(() => {
    const parent = svg.current?.parentElement;
    if (!parent) return;
    const draw = () => {
      const box = parent.getBoundingClientRect();
      const points = [...parent.querySelectorAll<HTMLElement>('.via')].map((el) => {
        const at = el.getBoundingClientRect();
        return { x: at.left - box.left, y: at.top - box.top };
      });
      if (points.length < 2) return;
      let d = `M${points[0]!.x} ${points[0]!.y}`;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1]!;
        const b = points[i]!;
        const across = Math.abs(b.x - a.x);
        if (across > 1) {
          const dir = Math.sign(b.x - a.x);
          const corner = Math.min(across / 2, 34);
          // The turn sits halfway between the 2 markers.
          const y = (a.y + b.y) / 2;
          d += `L${a.x} ${y - corner}L${a.x + dir * corner} ${y}L${b.x - dir * corner} ${y}L${b.x} ${y + corner}`;
        }
        d += `L${b.x} ${b.y}`;
      }
      const width = Number.parseFloat(
        getComputedStyle(parent.querySelector('.via')!).fontSize
      );
      setPath({ d, width });
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(parent);
    void document.fonts?.ready.then(draw);
    return () => observer.disconnect();
  }, [deps]);

  return (
    <svg ref={svg} className='route' aria-hidden='true'>
      <path d={path.d} style={{ strokeWidth: path.width }} />
    </svg>
  );
}
