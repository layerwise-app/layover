/** The small part of YAML that piece files use: `key: value` lines. */
export type Frontmatter = Record<string, string>;

export function readFrontmatter(file: string): {
  data: Frontmatter;
  body: string;
} {
  const text = file.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const match = /^---[^\S\n]*\n([\s\S]*?)\n---[^\S\n]*(?:\n|$)/.exec(text);
  if (!match) return { data: {}, body: text.trim() };
  const data: Frontmatter = Object.create(null) as Frontmatter;
  for (const line of match[1]!.split('\n')) {
    const pair = /^([A-Za-z][\w-]*):[^\S\n]*(.*)$/.exec(line);
    if (pair) data[pair[1]!] = unquote(pair[2]!.trim());
  }
  return { data, body: text.slice(match[0].length).trim() };
}

function unquote(value: string): string {
  if (/^".*"$/.test(value)) {
    try {
      return String(JSON.parse(value));
    } catch {
      return value.slice(1, -1);
    }
  }
  if (/^'.*'$/.test(value)) return value.slice(1, -1).replaceAll("''", "'");
  return value;
}

export function writeFrontmatter(
  data: Record<string, string | null | undefined>,
  body: string
): string {
  const lines = Object.entries(data)
    .filter(([, value]) => value)
    .map(([key, value]) => {
      const text = value!.replace(/\s*\n\s*/g, ' ');
      const plain = /^[\p{L}\p{N}][^#]*$/u.test(text) && !/^["']|: |\s$/.test(text);
      return `${key}: ${plain ? text : JSON.stringify(text)}`;
    });
  return `---\n${lines.join('\n')}\n---\n\n${body.trim()}\n`;
}

export function slugify(title: string): string {
  return (
    title
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/['’]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80)
      .replace(/-+$/, '') || 'untitled'
  );
}
