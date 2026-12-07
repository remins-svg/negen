import React from 'react';

interface RichContentProps {
  content: string;
}

type TableAlign = 'left' | 'center' | 'right';

interface TableCell {
  tag: 'th' | 'td';
  colSpan?: number;
  rowSpan?: number;
  align?: TableAlign;
  content: string;
  isHtml?: boolean;
}

interface TableRow {
  cells: TableCell[];
}

interface ListItemNode {
  text: string;
  children?: ListBlock;
}

interface ListBlock {
  type: 'ul' | 'ol';
  start?: number;
  items: ListItemNode[];
}

type Block =
  | { type: 'h2'; text: string }
  | { type: 'h3'; text: string }
  | { type: 'h4'; text: string }
  | { type: 'hr' }
  | { type: 'blockquote'; blocks: Block[] }
  | ({ type: 'ul' | 'ol' } & ListBlock)
  | {
      type: 'table';
      caption?: string;
      headRows: TableRow[];
      bodyRows: TableRow[];
      footRows?: TableRow[];
    }
  | { type: 'code'; lang?: string; code: string }
  | { type: 'img'; alt: string; url: string }
  | { type: 'p'; text: string };

type ContentSegment =
  | { kind: 'markdown'; raw: string }
  | { kind: 'html-table'; raw: string };

const STANDALONE_IMAGE_RE = /^!\[([^\]]*)\]\(([^)]+)\)$/;
const INLINE_IMAGE_RE = /^!\[([^\]]*)\]\(([^)]+)\)/;
const INLINE_LINK_RE = /^\[([^\]]+)\]\(([^)]+)\)/;
const HR_RE = /^([-*_])(?:\s*\1){2,}\s*$/;
const UL_ITEM_RE = /^(\s*)[-*+]\s+(.*)$/;
const OL_ITEM_RE = /^(\s*)(\d{1,9})\.\s+(.*)$/;
const TABLE_OPEN_RE = /^<table(?=\s|>)/i;
const TABLE_CLOSE_RE = /^<\/table\s*>/i;

const INLINE_HTML_TAGS = new Set([
  'strong',
  'b',
  'em',
  'i',
  'code',
  'a',
  'span',
  'u',
  's',
  'del',
  'mark',
  'sub',
  'sup',
]);

const NAMED_HTML_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
  middot: '·',
  ndash: '–',
  mdash: '—',
  hellip: '…',
};

const SAFE_COLOR_VALUE_RE =
  /^(?:#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))$/;

const SAFE_NAMED_COLORS = new Set([
  'black',
  'white',
  'gray',
  'grey',
  'red',
  'blue',
  'green',
  'navy',
  'teal',
  'orange',
  'purple',
]);

function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (full, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower in NAMED_HTML_ENTITIES) {
      return NAMED_HTML_ENTITIES[lower];
    }
    if (lower.startsWith('#x')) {
      const code = Number.parseInt(lower.slice(2), 16);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        return String.fromCodePoint(code);
      }
    } else if (lower.startsWith('#')) {
      const code = Number.parseInt(lower.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        return String.fromCodePoint(code);
      }
    }
    return full;
  });
}

function normalizeImageUrl(rawTarget: string): string | null {
  let target = rawTarget.trim();
  const titleMatch = target.match(/^(\S+)\s+["'][^"']*["']$/);
  if (titleMatch) {
    target = titleMatch[1];
  }
  if (target.startsWith('<') && target.endsWith('>')) {
    target = target.slice(1, -1).trim();
  }
  if (!target) return null;

  const isRelativePath = target.startsWith('/') && !target.startsWith('//');
  const isHttpUrl = /^https?:\/\//i.test(target);
  if (!isRelativePath && !isHttpUrl) {
    return null;
  }
  return target;
}

function normalizeLinkUrl(rawTarget: string): string | null {
  let target = rawTarget.trim();
  const titleMatch = target.match(/^(\S+)\s+["'][^"']*["']$/);
  if (titleMatch) {
    target = titleMatch[1];
  }
  if (target.startsWith('<') && target.endsWith('>')) {
    target = target.slice(1, -1).trim();
  }
  if (!target) return null;

  const isRelativePath = target.startsWith('/') && !target.startsWith('//');
  const isAnchor = target.startsWith('#');
  const isHttpOrMailto = /^(?:https?:\/\/|mailto:)/i.test(target);
  if (!isRelativePath && !isAnchor && !isHttpOrMailto) {
    return null;
  }
  return target;
}

function extractAttr(attrs: string, name: string): string | undefined {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const match = attrs.match(re);
  if (!match) return undefined;
  return match[1] ?? match[2] ?? match[3];
}

function extractCellAlign(attrs: string): TableAlign | undefined {
  const alignAttr = extractAttr(attrs, 'align')?.toLowerCase();
  if (alignAttr === 'left' || alignAttr === 'center' || alignAttr === 'right') {
    return alignAttr;
  }
  const styleAttr = extractAttr(attrs, 'style');
  if (styleAttr) {
    const textAlignMatch = styleAttr.match(/text-align\s*:\s*(left|center|right)/i);
    if (textAlignMatch) {
      return textAlignMatch[1].toLowerCase() as TableAlign;
    }
  }
  return undefined;
}

function extractSafeColorStyle(attrs: string): string | undefined {
  const rawStyle = extractAttr(attrs, 'style');
  if (!rawStyle) return undefined;
  const decoded = decodeHtmlEntities(rawStyle);
  const colorMatch = decoded.match(/(?:^|;)\s*color\s*:\s*([^;!]+)/i);
  if (!colorMatch) return undefined;
  const candidate = colorMatch[1].trim();
  if (SAFE_COLOR_VALUE_RE.test(candidate)) {
    return candidate;
  }
  const lower = candidate.toLowerCase();
  if (SAFE_NAMED_COLORS.has(lower)) {
    return lower;
  }
  return undefined;
}

/**
 * Finds the matching closing delimiter for `**` or `*` while skipping inline code spans.
 */
function findClosingEmphasis(
  text: string,
  startIdx: number,
  marker: '**' | '*' | '***'
): number {
  let i = startIdx;
  while (i < text.length) {
    if (text[i] === '\\' && i + 1 < text.length) {
      i += 2;
      continue;
    }
    if (text[i] === '`') {
      const closeTick = text.indexOf('`', i + 1);
      if (closeTick !== -1) {
        i = closeTick + 1;
        continue;
      }
    }
    if (text[i] === '*') {
      let runLen = 0;
      while (i + runLen < text.length && text[i + runLen] === '*') {
        runLen += 1;
      }
      const prevChar = i > 0 ? text[i - 1] : '';
      const validCloseChar = prevChar.length > 0 && !/\s/.test(prevChar);

      if (marker === '***') {
        if (runLen >= 3 && validCloseChar) {
          return i + runLen - 3;
        }
      } else if (marker === '**') {
        if (runLen >= 2 && validCloseChar) {
          return i + runLen - 2;
        }
      } else {
        if (runLen === 1 && validCloseChar) {
          return i;
        }
      }
      i += runLen;
      continue;
    }
    i += 1;
  }
  return -1;
}

function findMatchingClosingTag(
  text: string,
  searchFrom: number,
  tagName: string
): { closeStart: number; closeEnd: number } | null {
  const tagRe = new RegExp(`<(\\/)?${tagName}\\b[^>]*>`, 'gi');
  tagRe.lastIndex = searchFrom;
  let depth = 1;
  let match: RegExpExecArray | null;

  while ((match = tagRe.exec(text)) !== null) {
    const isClosing = Boolean(match[1]);
    const isSelfClosing = !isClosing && match[0].endsWith('/>');
    if (isSelfClosing) continue;

    if (isClosing) {
      depth -= 1;
      if (depth === 0) {
        return {
          closeStart: match.index,
          closeEnd: match.index + match[0].length,
        };
      }
    } else {
      depth += 1;
    }
  }
  return null;
}

function renderInlineNodes(
  text: string,
  keyPrefix: string,
  decodeEntities = false,
  inheritColor = false
): React.ReactNode {
  if (!text) return null;

  const nodes: React.ReactNode[] = [];
  let plainBuffer = '';
  let i = 0;
  let keyIdx = 0;

  const flushPlain = () => {
    if (plainBuffer.length > 0) {
      nodes.push(decodeEntities ? decodeHtmlEntities(plainBuffer) : plainBuffer);
      plainBuffer = '';
    }
  };

  while (i < text.length) {
    const ch = text[i];

    // 1. Backslash escape for punctuation
    if (ch === '\\' && i + 1 < text.length && '*_`[]<>!|~'.includes(text[i + 1])) {
      plainBuffer += text[i + 1];
      i += 2;
      continue;
    }

    // 2. Inline code (`code` or ``code``)
    if (ch === '`') {
      const tickMatch = text.slice(i).match(/^(`+)/);
      const tickCount = tickMatch ? tickMatch[1].length : 1;
      const delimiter = '`'.repeat(tickCount);
      const closeIdx = text.indexOf(delimiter, i + tickCount);
      if (closeIdx !== -1) {
        const rawCode = text.slice(i + tickCount, closeIdx);
        const trimmedCode =
          tickCount > 1 && rawCode.startsWith(' ') && rawCode.endsWith(' ')
            ? rawCode.slice(1, -1)
            : rawCode;
        flushPlain();
        nodes.push(
          <code
            key={`${keyPrefix}-code-${keyIdx++}`}
            className="rounded-md bg-gray-100 border border-gray-200/80 px-1.5 py-0.5 text-[0.875em] font-mono text-gray-900"
          >
            {decodeEntities ? decodeHtmlEntities(trimmedCode) : trimmedCode}
          </code>
        );
        i = closeIdx + tickCount;
        continue;
      }
    }

    // 3. Inline image ![alt](url)
    if (ch === '!' && text[i + 1] === '[') {
      const imgMatch = text.slice(i).match(INLINE_IMAGE_RE);
      if (imgMatch) {
        const url = normalizeImageUrl(imgMatch[2]);
        if (url) {
          flushPlain();
          nodes.push(
            <img
              key={`${keyPrefix}-img-${keyIdx++}`}
              src={url}
              alt={imgMatch[1].trim()}
              loading="lazy"
              className="my-4 w-full h-auto block rounded-2xl border border-gray-100 shadow-sm bg-gray-50"
            />
          );
          i += imgMatch[0].length;
          continue;
        }
      }
    }

    // 4. Markdown link [text](url)
    if (ch === '[') {
      const linkMatch = text.slice(i).match(INLINE_LINK_RE);
      if (linkMatch) {
        const url = normalizeLinkUrl(linkMatch[2]);
        if (url) {
          flushPlain();
          const isExternal = /^https?:\/\//i.test(url);
          nodes.push(
            <a
              key={`${keyPrefix}-a-${keyIdx++}`}
              href={url}
              target={isExternal ? '_blank' : undefined}
              rel={isExternal ? 'noopener noreferrer' : undefined}
              className="font-medium text-black underline underline-offset-4 decoration-gray-300 hover:decoration-black transition-colors"
            >
              {renderInlineNodes(linkMatch[1], `${keyPrefix}-a-${keyIdx}`, decodeEntities)}
            </a>
          );
          i += linkMatch[0].length;
          continue;
        }
      }
    }

    // 5. Safe inline HTML tags (<br>, <strong>, <em>, <code>, <a>, etc.)
    if (ch === '<') {
      const brMatch = text.slice(i).match(/^<br\s*\/?>/i);
      if (brMatch) {
        flushPlain();
        nodes.push(<br key={`${keyPrefix}-br-${keyIdx++}`} />);
        i += brMatch[0].length;
        continue;
      }

      const openTagMatch = text.slice(i).match(/^<([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/);
      if (openTagMatch) {
        const tagName = openTagMatch[1].toLowerCase();
        const attrs = openTagMatch[2];
        if (INLINE_HTML_TAGS.has(tagName) && !openTagMatch[0].endsWith('/>')) {
          const openTagEnd = i + openTagMatch[0].length;
          const closing = findMatchingClosingTag(text, openTagEnd, tagName);
          if (closing) {
            flushPlain();
            const inner = text.slice(openTagEnd, closing.closeStart);
            const nodeKey = `${keyPrefix}-${tagName}-${keyIdx++}`;

            if (tagName === 'code') {
              nodes.push(
                <code
                  key={nodeKey}
                  className="rounded-md bg-gray-100 border border-gray-200/80 px-1.5 py-0.5 text-[0.875em] font-mono text-gray-900"
                >
                  {decodeHtmlEntities(inner)}
                </code>
              );
            } else if (tagName === 'strong' || tagName === 'b') {
              nodes.push(
                <strong
                  key={nodeKey}
                  className={inheritColor ? 'font-bold' : 'font-bold text-gray-950'}
                >
                  {renderInlineNodes(inner, nodeKey, true, inheritColor)}
                </strong>
              );
            } else if (tagName === 'em' || tagName === 'i') {
              nodes.push(
                <em key={nodeKey} className="italic">
                  {renderInlineNodes(inner, nodeKey, true, inheritColor)}
                </em>
              );
            } else if (tagName === 'a') {
              const href = extractAttr(attrs, 'href');
              const safeUrl = href ? normalizeLinkUrl(decodeHtmlEntities(href)) : null;
              if (safeUrl) {
                const isExternal = /^https?:\/\//i.test(safeUrl);
                nodes.push(
                  <a
                    key={nodeKey}
                    href={safeUrl}
                    target={isExternal ? '_blank' : undefined}
                    rel={isExternal ? 'noopener noreferrer' : undefined}
                    className="font-medium text-black underline underline-offset-4 decoration-gray-300 hover:decoration-black transition-colors"
                  >
                    {renderInlineNodes(inner, nodeKey, true, inheritColor)}
                  </a>
                );
              } else {
                nodes.push(
                  <React.Fragment key={nodeKey}>
                    {renderInlineNodes(inner, nodeKey, true, inheritColor)}
                  </React.Fragment>
                );
              }
            } else if (tagName === 'del' || tagName === 's') {
              nodes.push(
                <del key={nodeKey} className="line-through text-gray-400">
                  {renderInlineNodes(inner, nodeKey, true, inheritColor)}
                </del>
              );
            } else if (tagName === 'mark') {
              nodes.push(
                <mark key={nodeKey} className="rounded bg-amber-100/80 px-1 text-gray-900">
                  {renderInlineNodes(inner, nodeKey, true, inheritColor)}
                </mark>
              );
            } else if (tagName === 'u') {
              nodes.push(
                <u key={nodeKey} className="underline underline-offset-4">
                  {renderInlineNodes(inner, nodeKey, true, inheritColor)}
                </u>
              );
            } else if (tagName === 'sub') {
              nodes.push(
                <sub key={nodeKey}>{renderInlineNodes(inner, nodeKey, true, inheritColor)}</sub>
              );
            } else if (tagName === 'sup') {
              nodes.push(
                <sup key={nodeKey}>{renderInlineNodes(inner, nodeKey, true, inheritColor)}</sup>
              );
            } else {
              const safeColor = extractSafeColorStyle(attrs);
              nodes.push(
                <span key={nodeKey} style={safeColor ? { color: safeColor } : undefined}>
                  {renderInlineNodes(inner, nodeKey, true, Boolean(safeColor) || inheritColor)}
                </span>
              );
            }

            i = closing.closeEnd;
            continue;
          }
        }
      }
    }

    // 6. ***bold + italic***
    if (text.startsWith('***', i) && text[i + 3] && !/[\s*]/.test(text[i + 3])) {
      const closeIdx = findClosingEmphasis(text, i + 3, '***');
      if (closeIdx > i + 3) {
        flushPlain();
        const inner = text.slice(i + 3, closeIdx);
        const nodeKey = `${keyPrefix}-bi-${keyIdx++}`;
        nodes.push(
          <strong
            key={nodeKey}
            className={inheritColor ? 'font-bold' : 'font-bold text-gray-950'}
          >
            <em className="italic">
              {renderInlineNodes(inner, nodeKey, decodeEntities, inheritColor)}
            </em>
          </strong>
        );
        i = closeIdx + 3;
        continue;
      }
    }

    // 7. **bold**
    if (text.startsWith('**', i) && text[i + 2] && !/[\s*]/.test(text[i + 2])) {
      const closeIdx = findClosingEmphasis(text, i + 2, '**');
      if (closeIdx > i + 2) {
        flushPlain();
        const inner = text.slice(i + 2, closeIdx);
        const nodeKey = `${keyPrefix}-b-${keyIdx++}`;
        nodes.push(
          <strong
            key={nodeKey}
            className={inheritColor ? 'font-bold' : 'font-bold text-gray-950'}
          >
            {renderInlineNodes(inner, nodeKey, decodeEntities, inheritColor)}
          </strong>
        );
        i = closeIdx + 2;
        continue;
      }
    }

    // 8. *italic*
    if (ch === '*' && text[i + 1] && !/[\s*]/.test(text[i + 1])) {
      const closeIdx = findClosingEmphasis(text, i + 1, '*');
      if (closeIdx > i + 1) {
        flushPlain();
        const inner = text.slice(i + 1, closeIdx);
        const nodeKey = `${keyPrefix}-em-${keyIdx++}`;
        nodes.push(
          <em key={nodeKey} className="italic">
            {renderInlineNodes(inner, nodeKey, decodeEntities, inheritColor)}
          </em>
        );
        i = closeIdx + 1;
        continue;
      }
    }

    // 9. ~~strikethrough~~
    if (text.startsWith('~~', i) && text[i + 2] && !/\s/.test(text[i + 2])) {
      const closeIdx = text.indexOf('~~', i + 2);
      if (closeIdx > i + 2 && !/\s/.test(text[closeIdx - 1])) {
        flushPlain();
        const inner = text.slice(i + 2, closeIdx);
        const nodeKey = `${keyPrefix}-del-${keyIdx++}`;
        nodes.push(
          <del key={nodeKey} className="line-through text-gray-400">
            {renderInlineNodes(inner, nodeKey, decodeEntities, inheritColor)}
          </del>
        );
        i = closeIdx + 2;
        continue;
      }
    }

    plainBuffer += ch;
    i += 1;
  }

  flushPlain();
  return nodes.length === 1 ? nodes[0] : nodes;
}

function renderCellContent(
  content: string,
  isHtml: boolean | undefined,
  keyPrefix: string
): React.ReactNode {
  if (!content) return null;
  if (!isHtml || !/<(?:p|div|ul|ol)\b/i.test(content)) {
    return renderInlineNodes(content, keyPrefix, Boolean(isHtml));
  }

  const parts: React.ReactNode[] = [];
  const blockTagRe = /<(p|div|ul|ol)\b[^>]*>/gi;
  let lastIdx = 0;
  let partIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = blockTagRe.exec(content)) !== null) {
    if (match.index > lastIdx) {
      const between = content.slice(lastIdx, match.index).trim();
      if (between) {
        parts.push(
          <div key={`${keyPrefix}-txt-${partIdx++}`} className="mb-1.5 last:mb-0">
            {renderInlineNodes(between, `${keyPrefix}-txt-${partIdx}`, true)}
          </div>
        );
      }
    }

    const tagName = match[1].toLowerCase();
    const openEnd = match.index + match[0].length;
    const closing = findMatchingClosingTag(content, openEnd, tagName);
    if (!closing) {
      break;
    }

    const inner = content.slice(openEnd, closing.closeStart).trim();
    const nodeKey = `${keyPrefix}-blk-${partIdx++}`;

    if (tagName === 'ul' || tagName === 'ol') {
      const items: string[] = [];
      const liRe = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
      let liMatch: RegExpExecArray | null;
      while ((liMatch = liRe.exec(inner)) !== null) {
        items.push(liMatch[1].trim());
      }
      const ListTag = tagName;
      parts.push(
        <ListTag
          key={nodeKey}
          className={`${
            tagName === 'ol' ? 'list-decimal' : 'list-disc'
          } pl-4 space-y-1 my-1 text-left`}
        >
          {items.map((item, idx) => (
            <li key={`${nodeKey}-li-${idx}`}>
              {renderInlineNodes(item, `${nodeKey}-li-${idx}`, true)}
            </li>
          ))}
        </ListTag>
      );
    } else {
      parts.push(
        <div key={nodeKey} className="mb-1.5 last:mb-0">
          {renderInlineNodes(inner, nodeKey, true)}
        </div>
      );
    }

    lastIdx = closing.closeEnd;
    blockTagRe.lastIndex = closing.closeEnd;
  }

  if (lastIdx < content.length) {
    const trailing = content.slice(lastIdx).trim();
    if (trailing) {
      parts.push(
        <div key={`${keyPrefix}-tail`} className="mb-1.5 last:mb-0">
          {renderInlineNodes(trailing, `${keyPrefix}-tail`, true)}
        </div>
      );
    }
  }

  return parts.length > 0 ? parts : renderInlineNodes(content, keyPrefix, true);
}

/**
 * Splits raw content into Markdown segments and standalone HTML <table>...</table> segments,
 * ignoring <table> tags inside fenced code blocks or inline backtick spans.
 */
function splitContentSegments(content: string): ContentSegment[] {
  const normalized = content.replace(/\r\n?/g, '\n');
  const segments: ContentSegment[] = [];
  let segmentStart = 0;
  let i = 0;
  let inFencedCode = false;

  while (i < normalized.length) {
    const atLineStart = i === 0 || normalized[i - 1] === '\n';

    if (atLineStart) {
      const lineEndIdx = normalized.indexOf('\n', i);
      const lineEnd = lineEndIdx === -1 ? normalized.length : lineEndIdx;
      const trimmedLine = normalized.slice(i, lineEnd).trim();
      if (trimmedLine.startsWith('```')) {
        inFencedCode = !inFencedCode;
        i = lineEnd + 1;
        continue;
      }
    }

    if (inFencedCode) {
      i += 1;
      continue;
    }

    // Skip inline code spans so literal `<table>` in prose isn't treated as HTML
    if (normalized[i] === '`') {
      const tickMatch = normalized.slice(i).match(/^(`+)/);
      const tickCount = tickMatch ? tickMatch[1].length : 1;
      const delimiter = '`'.repeat(tickCount);
      const nextNewline = normalized.indexOf('\n', i + tickCount);
      const closeIdx = normalized.indexOf(delimiter, i + tickCount);
      if (closeIdx !== -1 && (nextNewline === -1 || closeIdx < nextNewline)) {
        i = closeIdx + tickCount;
        continue;
      }
    }

    if (normalized[i] === '<' && TABLE_OPEN_RE.test(normalized.slice(i))) {
      const openEnd = normalized.indexOf('>', i);
      if (openEnd !== -1) {
        let scan = openEnd + 1;
        let depth = 1;
        let tableEnd = -1;

        while (scan < normalized.length) {
          const nextLt = normalized.indexOf('<', scan);
          if (nextLt === -1) break;

          const slice = normalized.slice(nextLt);
          if (TABLE_OPEN_RE.test(slice)) {
            const closeGt = normalized.indexOf('>', nextLt);
            if (closeGt === -1) break;
            depth += 1;
            scan = closeGt + 1;
          } else if (TABLE_CLOSE_RE.test(slice)) {
            const closeGt = normalized.indexOf('>', nextLt);
            if (closeGt === -1) break;
            depth -= 1;
            scan = closeGt + 1;
            if (depth === 0) {
              tableEnd = scan;
              break;
            }
          } else {
            scan = nextLt + 1;
          }
        }

        if (tableEnd !== -1) {
          if (i > segmentStart) {
            const mdRaw = normalized.slice(segmentStart, i);
            if (mdRaw.trim()) {
              segments.push({ kind: 'markdown', raw: mdRaw });
            }
          }
          segments.push({ kind: 'html-table', raw: normalized.slice(i, tableEnd) });
          segmentStart = tableEnd;
          i = tableEnd;
          continue;
        }
      }
    }

    i += 1;
  }

  if (segmentStart < normalized.length) {
    const mdRaw = normalized.slice(segmentStart);
    if (mdRaw.trim()) {
      segments.push({ kind: 'markdown', raw: mdRaw });
    }
  }

  return segments;
}

function parseHtmlTable(rawHtml: string): Extract<Block, { type: 'table' }> | null {
  const openEnd = rawHtml.indexOf('>');
  const closeMatch = rawHtml.match(/<\/table\s*>\s*$/i);
  const closeStart = closeMatch?.index ?? -1;
  if (openEnd === -1 || closeStart <= openEnd) {
    return null;
  }

  const innerHtml = rawHtml.slice(openEnd + 1, closeStart);
  const headRows: TableRow[] = [];
  const bodyRows: TableRow[] = [];
  const footRows: TableRow[] = [];
  const directRows: TableRow[] = [];
  let caption: string | undefined;

  let section: 'none' | 'thead' | 'tbody' | 'tfoot' = 'none';
  let currentRow: TableCell[] | null = null;
  let currentCell: {
    tag: 'th' | 'td';
    colSpan?: number;
    rowSpan?: number;
    align?: TableAlign;
    startIdx: number;
  } | null = null;
  let captionStart: number | null = null;
  let inColgroup = false;
  let nestedTableDepth = 0;

  const pushRow = (row: TableCell[]) => {
    if (row.length === 0) return;
    const tableRow: TableRow = { cells: row };
    if (section === 'thead') {
      headRows.push(tableRow);
    } else if (section === 'tfoot') {
      footRows.push(tableRow);
    } else if (section === 'tbody') {
      bodyRows.push(tableRow);
    } else {
      directRows.push(tableRow);
    }
  };

  const closeCurrentCell = (endIdx: number) => {
    if (!currentCell) return;
    if (!currentRow) currentRow = [];
    currentRow.push({
      tag: currentCell.tag,
      colSpan: currentCell.colSpan,
      rowSpan: currentCell.rowSpan,
      align: currentCell.align,
      content: innerHtml.slice(currentCell.startIdx, endIdx).trim(),
      isHtml: true,
    });
    currentCell = null;
  };

  const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g;
  let match: RegExpExecArray | null;

  while ((match = tagRe.exec(innerHtml)) !== null) {
    const fullTag = match[0];
    const isClosing = fullTag.startsWith('</');
    const tagName = match[1].toLowerCase();
    const attrs = match[2];
    const tagStart = match.index;
    const tagEnd = tagStart + fullTag.length;

    if (tagName === 'table') {
      if (!isClosing) {
        nestedTableDepth += 1;
      } else if (nestedTableDepth > 0) {
        nestedTableDepth -= 1;
      }
      continue;
    }

    if (nestedTableDepth > 0) continue;

    if (tagName === 'colgroup') {
      inColgroup = !isClosing;
      continue;
    }
    if (inColgroup) continue;

    if (tagName === 'caption') {
      if (!isClosing) {
        captionStart = tagEnd;
      } else if (captionStart !== null) {
        const rawCaption = innerHtml.slice(captionStart, tagStart).trim();
        if (rawCaption) caption = rawCaption;
        captionStart = null;
      }
      continue;
    }
    if (captionStart !== null) continue;

    if (tagName === 'thead' || tagName === 'tbody' || tagName === 'tfoot') {
      closeCurrentCell(tagStart);
      if (currentRow) {
        pushRow(currentRow);
        currentRow = null;
      }
      section = isClosing ? 'none' : tagName;
      continue;
    }

    if (tagName === 'tr') {
      closeCurrentCell(tagStart);
      if (currentRow) {
        pushRow(currentRow);
        currentRow = null;
      }
      if (!isClosing) {
        currentRow = [];
      }
      continue;
    }

    if (tagName === 'th' || tagName === 'td') {
      if (!isClosing) {
        closeCurrentCell(tagStart);
        if (!currentRow) currentRow = [];
        const colSpanRaw = extractAttr(attrs, 'colspan');
        const rowSpanRaw = extractAttr(attrs, 'rowspan');
        const colSpan = colSpanRaw ? Number.parseInt(colSpanRaw, 10) : undefined;
        const rowSpan = rowSpanRaw ? Number.parseInt(rowSpanRaw, 10) : undefined;
        currentCell = {
          tag: tagName,
          colSpan: colSpan && colSpan > 1 ? colSpan : undefined,
          rowSpan: rowSpan && rowSpan > 1 ? rowSpan : undefined,
          align: extractCellAlign(attrs),
          startIdx: tagEnd,
        };
      } else if (currentCell) {
        closeCurrentCell(tagStart);
      }
    }
  }

  closeCurrentCell(innerHtml.length);
  if (currentRow) {
    pushRow(currentRow);
  }

  if (directRows.length > 0) {
    if (headRows.length === 0) {
      while (
        directRows.length > 0 &&
        directRows[0].cells.length > 0 &&
        directRows[0].cells.every((cell) => cell.tag === 'th')
      ) {
        const headerRow = directRows.shift();
        if (headerRow) headRows.push(headerRow);
      }
    }
    bodyRows.push(...directRows);
  }

  if (headRows.length === 0 && bodyRows.length === 0 && footRows.length === 0) {
    return null;
  }

  return {
    type: 'table',
    caption,
    headRows,
    bodyRows,
    footRows: footRows.length > 0 ? footRows : undefined,
  };
}

function splitMarkdownTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) {
    trimmed = trimmed.slice(1);
  }
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) {
    trimmed = trimmed.slice(0, -1);
  }

  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
      current += '|';
      i += 1;
      continue;
    }
    if (trimmed[i] === '|') {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += trimmed[i];
  }
  cells.push(current.trim());
  return cells;
}

function parseMarkdownTableSeparator(line: string): (TableAlign | undefined)[] | null {
  if (!line.includes('|')) return null;
  const parts = splitMarkdownTableRow(line);
  if (parts.length === 0) return null;

  const alignments: (TableAlign | undefined)[] = [];
  for (const part of parts) {
    if (!/^:?-{1,}:?$/.test(part)) {
      return null;
    }
    const leftColon = part.startsWith(':');
    const rightColon = part.endsWith(':');
    if (leftColon && rightColon) {
      alignments.push('center');
    } else if (leftColon) {
      alignments.push('left');
    } else if (rightColon) {
      alignments.push('right');
    } else {
      alignments.push(undefined);
    }
  }
  return alignments;
}

function parseMarkdownBlocks(rawMarkdown: string): Block[] {
  const lines = rawMarkdown.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let paragraphLines: string[] = [];
  let listStack: { indent: number; block: ListBlock }[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length > 0) {
      blocks.push({ type: 'p', text: paragraphLines.join(' ').trim() });
      paragraphLines = [];
    }
  };

  const flushList = () => {
    if (listStack.length > 0) {
      const root = listStack[0].block;
      blocks.push(root);
      listStack = [];
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }

    // Fenced code block (only when properly closed)
    if (line.startsWith('```')) {
      const lang = line.slice(3).trim() || undefined;
      let closeLineIdx = -1;
      for (let j = i + 1; j < lines.length; j += 1) {
        if (lines[j].trim() === '```') {
          closeLineIdx = j;
          break;
        }
      }
      if (closeLineIdx !== -1) {
        flushParagraph();
        flushList();
        blocks.push({
          type: 'code',
          lang,
          code: lines.slice(i + 1, closeLineIdx).join('\n'),
        });
        i = closeLineIdx;
        continue;
      }
    }

    // Horizontal rule (---, ***, ___) - checked before list markers
    if (HR_RE.test(line)) {
      flushParagraph();
      flushList();
      blocks.push({ type: 'hr' });
      continue;
    }

    // Standalone image ![alt](url)
    const imageMatch = line.match(STANDALONE_IMAGE_RE);
    if (imageMatch) {
      const url = normalizeImageUrl(imageMatch[2]);
      if (url) {
        flushParagraph();
        flushList();
        blocks.push({ type: 'img', alt: imageMatch[1].trim(), url });
        continue;
      }
    }

    // Headings
    if (line.startsWith('#### ')) {
      flushParagraph();
      flushList();
      blocks.push({ type: 'h4', text: line.slice(5).trim() });
      continue;
    }
    if (line.startsWith('### ')) {
      flushParagraph();
      flushList();
      blocks.push({ type: 'h3', text: line.slice(4).trim() });
      continue;
    }
    if (line.startsWith('## ')) {
      flushParagraph();
      flushList();
      blocks.push({ type: 'h2', text: line.slice(3).trim() });
      continue;
    }
    if (line.startsWith('# ')) {
      flushParagraph();
      flushList();
      blocks.push({ type: 'h2', text: line.slice(2).trim() });
      continue;
    }

    // Blockquote (> ...)
    if (line.startsWith('>')) {
      flushParagraph();
      flushList();
      const quoteLines: string[] = [];
      let j = i;
      while (j < lines.length && lines[j].trim().startsWith('>')) {
        quoteLines.push(lines[j].trim().replace(/^>\s?/, ''));
        j += 1;
      }
      blocks.push({
        type: 'blockquote',
        blocks: parseMarkdownBlocks(quoteLines.join('\n')),
      });
      i = j - 1;
      continue;
    }

    // Markdown table
    if (line.includes('|') && i + 1 < lines.length) {
      const alignments = parseMarkdownTableSeparator(lines[i + 1]);
      if (alignments) {
        const headerCells = splitMarkdownTableRow(line);
        if (headerCells.length === alignments.length) {
          flushParagraph();
          flushList();

          const headRow: TableRow = {
            cells: headerCells.map((cellText, idx) => ({
              tag: 'th',
              align: alignments[idx],
              content: cellText,
              isHtml: false,
            })),
          };

          const bodyRows: TableRow[] = [];
          let j = i + 2;
          while (j < lines.length) {
            const rowLine = lines[j].trim();
            if (
              !rowLine ||
              !rowLine.includes('|') ||
              HR_RE.test(rowLine) ||
              rowLine.startsWith('#') ||
              rowLine.startsWith('>') ||
              rowLine.startsWith('```')
            ) {
              break;
            }
            const rawCells = splitMarkdownTableRow(rowLine);
            const normalizedCells: TableCell[] = alignments.map((align, idx) => ({
              tag: 'td',
              align,
              content: rawCells[idx] ?? '',
              isHtml: false,
            }));
            bodyRows.push({ cells: normalizedCells });
            j += 1;
          }

          blocks.push({
            type: 'table',
            headRows: [headRow],
            bodyRows,
          });
          i = j - 1;
          continue;
        }
      }
    }

    // Lists (unordered: -, *, + | ordered: 1., 2., ...)
    const ulMatch = rawLine.match(UL_ITEM_RE);
    const olMatch = !ulMatch ? rawLine.match(OL_ITEM_RE) : null;

    if (ulMatch || olMatch) {
      flushParagraph();
      const rawIndent = (ulMatch ? ulMatch[1] : olMatch![1]).replace(/\t/g, '  ').length;
      const listType: 'ul' | 'ol' = ulMatch ? 'ul' : 'ol';
      const startNum = olMatch ? Number.parseInt(olMatch[2], 10) : undefined;
      const itemText = (ulMatch ? ulMatch[2] : olMatch![3]).trim();

      if (listStack.length === 0) {
        listStack.push({
          indent: rawIndent,
          block: {
            type: listType,
            start: listType === 'ol' && startNum !== 1 ? startNum : undefined,
            items: [{ text: itemText }],
          },
        });
        continue;
      }

      while (
        listStack.length > 1 &&
        rawIndent < listStack[listStack.length - 1].indent
      ) {
        listStack.pop();
      }

      const top = listStack[listStack.length - 1];
      if (rawIndent > top.indent && top.block.items.length > 0) {
        const parentItem = top.block.items[top.block.items.length - 1];
        if (parentItem.children && parentItem.children.type === listType) {
          parentItem.children.items.push({ text: itemText });
          listStack.push({ indent: rawIndent, block: parentItem.children });
        } else {
          const childBlock: ListBlock = {
            type: listType,
            start: listType === 'ol' && startNum !== 1 ? startNum : undefined,
            items: [{ text: itemText }],
          };
          parentItem.children = childBlock;
          listStack.push({ indent: rawIndent, block: childBlock });
        }
        continue;
      }

      if (top.block.type === listType) {
        top.block.items.push({ text: itemText });
        continue;
      }

      // Switched list type (ul <-> ol) at the same level
      if (listStack.length === 1) {
        flushList();
        listStack.push({
          indent: rawIndent,
          block: {
            type: listType,
            start: listType === 'ol' && startNum !== 1 ? startNum : undefined,
            items: [{ text: itemText }],
          },
        });
      } else {
        listStack.pop();
        const parent = listStack[listStack.length - 1];
        const parentItem = parent.block.items[parent.block.items.length - 1];
        const childBlock: ListBlock = {
          type: listType,
          start: listType === 'ol' && startNum !== 1 ? startNum : undefined,
          items: [{ text: itemText }],
        };
        parentItem.children = childBlock;
        listStack.push({ indent: rawIndent, block: childBlock });
      }
      continue;
    }

    // Indented continuation line inside an active list
    if (listStack.length > 0 && /^\s{2,}/.test(rawLine)) {
      const currentBlock = listStack[listStack.length - 1].block;
      const lastItem = currentBlock.items[currentBlock.items.length - 1];
      if (lastItem) {
        lastItem.text = lastItem.text ? `${lastItem.text} ${line}` : line;
        continue;
      }
    }

    flushList();
    paragraphLines.push(line);
  }

  flushParagraph();
  flushList();
  return blocks;
}

function parseContentBlocks(content: string): Block[] {
  const segments = splitContentSegments(content);
  const blocks: Block[] = [];

  for (const segment of segments) {
    if (segment.kind === 'html-table') {
      const tableBlock = parseHtmlTable(segment.raw);
      if (tableBlock) {
        blocks.push(tableBlock);
      } else {
        blocks.push(...parseMarkdownBlocks(segment.raw));
      }
    } else {
      blocks.push(...parseMarkdownBlocks(segment.raw));
    }
  }

  return blocks;
}

function alignClass(align?: TableAlign): string {
  if (align === 'center') return 'text-center';
  if (align === 'right') return 'text-right';
  return 'text-left';
}

function renderListBlock(
  list: ListBlock,
  keyPrefix: string,
  isNested = false
): React.ReactNode {
  const ListTag = list.type;
  const listStyleClass =
    list.type === 'ol'
      ? `list-decimal pl-6 text-gray-700 leading-[1.8] ${isNested ? 'mt-2 space-y-1.5' : 'space-y-2.5'}`
      : `list-disc pl-6 text-gray-700 leading-[1.8] ${isNested ? 'mt-2 space-y-1.5' : 'space-y-2.5'}`;

  return (
    <ListTag
      key={keyPrefix}
      start={list.type === 'ol' ? list.start : undefined}
      className={listStyleClass}
    >
      {list.items.map((item, idx) => (
        <li key={`${keyPrefix}-li-${idx}`} className="pl-1">
          {renderInlineNodes(item.text, `${keyPrefix}-li-${idx}`)}
          {item.children && renderListBlock(item.children, `${keyPrefix}-li-${idx}-sub`, true)}
        </li>
      ))}
    </ListTag>
  );
}

function renderBlock(block: Block, keyPrefix: string, insideQuote = false): React.ReactNode {
  switch (block.type) {
    case 'h2':
      return (
        <h2
          key={keyPrefix}
          className={`text-2xl md:text-3xl font-bold text-black tracking-tight ${
            insideQuote ? 'pt-1' : 'pt-6 pb-1'
          }`}
        >
          {renderInlineNodes(block.text, keyPrefix)}
        </h2>
      );

    case 'h3':
      return (
        <h3
          key={keyPrefix}
          className={`text-xl font-bold text-gray-900 tracking-tight ${
            insideQuote ? 'pt-1' : 'pt-4'
          }`}
        >
          {renderInlineNodes(block.text, keyPrefix)}
        </h3>
      );

    case 'h4':
      return (
        <h4
          key={keyPrefix}
          className={`text-lg font-bold text-gray-900 tracking-tight ${
            insideQuote ? 'pt-0.5' : 'pt-3'
          }`}
        >
          {renderInlineNodes(block.text, keyPrefix)}
        </h4>
      );

    case 'hr':
      return <hr key={keyPrefix} className="my-8 border-t border-gray-200" />;

    case 'blockquote':
      return (
        <blockquote
          key={keyPrefix}
          className="my-6 border-l-4 border-gray-900 bg-gray-50/80 px-5 py-4 rounded-r-xl text-gray-700 leading-[1.8] space-y-2.5"
        >
          {block.blocks.map((inner, idx) =>
            renderBlock(inner, `${keyPrefix}-q-${idx}`, true)
          )}
        </blockquote>
      );

    case 'img':
      return (
        <figure
          key={keyPrefix}
          className="my-8 rounded-2xl overflow-hidden bg-gray-50 border border-gray-100 shadow-sm"
        >
          <img
            src={block.url}
            alt={block.alt}
            loading="lazy"
            className="w-full h-auto block"
          />
        </figure>
      );

    case 'ul':
    case 'ol':
      return renderListBlock(block, keyPrefix);

    case 'code':
      return (
        <pre
          key={keyPrefix}
          className="my-6 w-full overflow-x-auto rounded-2xl border border-gray-200 bg-gray-950 p-4 text-sm leading-relaxed text-gray-100 font-mono"
        >
          <code>{block.code}</code>
        </pre>
      );

    case 'table':
      return (
        <div
          key={keyPrefix}
          className="my-6 w-full overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-xs"
        >
          <table className="w-full min-w-full border-collapse text-left text-[15px] leading-relaxed text-gray-700">
            {block.caption && (
              <caption className="px-4 py-2.5 text-left text-sm font-medium text-gray-500 border-b border-gray-200 bg-gray-50/60">
                {renderInlineNodes(block.caption, `${keyPrefix}-cap`, true)}
              </caption>
            )}
            {block.headRows.length > 0 && (
              <thead className="bg-gray-50 border-b border-gray-200">
                {block.headRows.map((row, rIdx) => (
                  <tr
                    key={`${keyPrefix}-hr-${rIdx}`}
                    className="border-b border-gray-200 last:border-b-0"
                  >
                    {row.cells.map((cell, cIdx) => {
                      const CellTag = cell.tag;
                      return (
                        <CellTag
                          key={`${keyPrefix}-hc-${rIdx}-${cIdx}`}
                          colSpan={cell.colSpan}
                          rowSpan={cell.rowSpan}
                          className={`px-4 py-3 font-semibold text-gray-900 border-r border-gray-200 last:border-r-0 break-keep ${alignClass(
                            cell.align
                          )}`}
                        >
                          {renderCellContent(
                            cell.content,
                            cell.isHtml,
                            `${keyPrefix}-hc-${rIdx}-${cIdx}`
                          )}
                        </CellTag>
                      );
                    })}
                  </tr>
                ))}
              </thead>
            )}
            {block.bodyRows.length > 0 && (
              <tbody className="divide-y divide-gray-200">
                {block.bodyRows.map((row, rIdx) => (
                  <tr
                    key={`${keyPrefix}-br-${rIdx}`}
                    className="even:bg-gray-50/40 hover:bg-gray-50/80 transition-colors"
                  >
                    {row.cells.map((cell, cIdx) => {
                      const CellTag = cell.tag;
                      const isRowHeader = CellTag === 'th';
                      return (
                        <CellTag
                          key={`${keyPrefix}-bc-${rIdx}-${cIdx}`}
                          colSpan={cell.colSpan}
                          rowSpan={cell.rowSpan}
                          className={`px-4 py-3 border-r border-gray-200 last:border-r-0 align-top break-keep ${
                            isRowHeader
                              ? 'bg-gray-50 font-semibold text-gray-900'
                              : 'text-gray-700'
                          } ${alignClass(cell.align)}`}
                        >
                          {renderCellContent(
                            cell.content,
                            cell.isHtml,
                            `${keyPrefix}-bc-${rIdx}-${cIdx}`
                          )}
                        </CellTag>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            )}
            {block.footRows && block.footRows.length > 0 && (
              <tfoot className="bg-gray-50 border-t border-gray-200 font-medium text-gray-900">
                {block.footRows.map((row, rIdx) => (
                  <tr
                    key={`${keyPrefix}-fr-${rIdx}`}
                    className="border-b border-gray-200 last:border-b-0"
                  >
                    {row.cells.map((cell, cIdx) => {
                      const CellTag = cell.tag;
                      return (
                        <CellTag
                          key={`${keyPrefix}-fc-${rIdx}-${cIdx}`}
                          colSpan={cell.colSpan}
                          rowSpan={cell.rowSpan}
                          className={`px-4 py-3 border-r border-gray-200 last:border-r-0 align-top break-keep ${alignClass(
                            cell.align
                          )}`}
                        >
                          {renderCellContent(
                            cell.content,
                            cell.isHtml,
                            `${keyPrefix}-fc-${rIdx}-${cIdx}`
                          )}
                        </CellTag>
                      );
                    })}
                  </tr>
                ))}
              </tfoot>
            )}
          </table>
        </div>
      );

    case 'p':
    default:
      return (
        <p
          key={keyPrefix}
          className={insideQuote ? 'leading-[1.8] text-gray-700' : 'leading-[1.85] text-gray-700'}
        >
          {renderInlineNodes(block.text, keyPrefix)}
        </p>
      );
  }
}

const RichContent: React.FC<RichContentProps> = ({ content }) => {
  const blocks = parseContentBlocks(content);

  return (
    <div className="space-y-6 text-gray-700 leading-relaxed text-[17px]">
      {blocks.map((block, index) => renderBlock(block, `block-${index}`))}
    </div>
  );
};

export default RichContent;
