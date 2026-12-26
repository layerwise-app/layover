export type DiffPart = { type: 'same' | 'add' | 'cut'; text: string };

const split = (text: string): string[] => text.match(/\s+|[^\s]+/g) ?? [];

/** Word-by-word difference between 2 texts, in reading order. */
export function diffWords(before: string, after: string): DiffPart[] {
  const a = split(before);
  const b = split(after);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (
    end < a.length - start &&
    end < b.length - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  )
    end++;

  const parts: DiffPart[] = [];
  const push = (type: DiffPart['type'], text: string) => {
    if (!text) return;
    const last = parts.at(-1);
    if (last?.type === type) last.text += text;
    else parts.push({ type, text });
  };

  push('same', a.slice(0, start).join(''));
  const x = a.slice(start, a.length - end);
  const y = b.slice(start, b.length - end);
  // The table grows with both lengths; past this size a plain swap is clearer.
  if (x.length * y.length > 4_000_000) {
    push('cut', x.join(''));
    push('add', y.join(''));
  } else {
    const width = y.length + 1;
    const table = new Uint32Array((x.length + 1) * width);
    for (let i = x.length - 1; i >= 0; i--)
      for (let j = y.length - 1; j >= 0; j--)
        table[i * width + j] =
          x[i] === y[j]
            ? table[(i + 1) * width + j + 1]! + 1
            : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!);
    let i = 0;
    let j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) {
        push('same', x[i]!);
        i++;
        j++;
      } else if (
        i < x.length &&
        (j >= y.length ||
          table[(i + 1) * width + j]! >= table[i * width + j + 1]!)
      ) {
        push('cut', x[i]!);
        i++;
      } else {
        push('add', y[j]!);
        j++;
      }
    }
  }
  push('same', a.slice(a.length - end).join(''));
  return joinSmall(parts);
}

/**
 * A rewritten sentence reads better as 1 cut and 1 addition than as confetti,
 * so 1 or 2 kept words between changes join the changes around them.
 */
function joinSmall(parts: DiffPart[]): DiffPart[] {
  const out: DiffPart[] = [];
  let cut = '';
  let add = '';
  const flush = () => {
    if (cut) out.push({ type: 'cut', text: cut });
    if (add) out.push({ type: 'add', text: add });
    cut = add = '';
  };
  parts.forEach((part, i) => {
    if (part.type === 'cut') cut += part.text;
    else if (part.type === 'add') add += part.text;
    else if (
      cut &&
      add &&
      i < parts.length - 1 &&
      !part.text.includes('\n\n') &&
      part.text.trim().split(/\s+/).length <= 2
    ) {
      cut += part.text;
      add += part.text;
    } else {
      flush();
      out.push(part);
    }
  });
  flush();
  return out;
}
