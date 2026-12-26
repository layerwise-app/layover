import type { MouseEvent } from 'react';

/**
 * A rendered piece. Footnotes open beside the text on a wide screen and in
 * place on a phone. The HTML comes from our own renderer, which lets no HTML
 * from the source through.
 */
export function Prose({ html }: { html: string }) {
  const toggle = (event: MouseEvent) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('.fn-mark');
    if (!button) return;
    const open = button.getAttribute('aria-expanded') !== 'true';
    button.setAttribute('aria-expanded', String(open));
  };
  return (
    <div
      className='prose'
      onClick={toggle}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        const open = (event.target as Element)
          .closest('.fn')
          ?.querySelector<HTMLButtonElement>('.fn-mark[aria-expanded="true"]');
        open?.setAttribute('aria-expanded', 'false');
        open?.focus();
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
