export interface TextSelectionResult {
  nextText: string;
  selectionStart: number;
  selectionEnd: number;
}

export interface EditorColorOption {
  label: string;
  hex: string;
  swatchClass: string;
}

export const EDITOR_COLOR_OPTIONS: EditorColorOption[] = [
  { label: '기본 검정', hex: '#111827', swatchClass: 'bg-gray-900' },
  { label: '블루', hex: '#2563EB', swatchClass: 'bg-blue-600' },
  { label: '레드', hex: '#DC2626', swatchClass: 'bg-red-600' },
  { label: '다크그레이', hex: '#4B5563', swatchClass: 'bg-gray-600' },
];

export const DEFAULT_MARKDOWN_TABLE_TEMPLATE = [
  '| 항목 | 내용 1 | 내용 2 |',
  '| --- | --- | --- |',
  '| 구분 1 | 내용 입력 | 내용 입력 |',
  '| 구분 2 | 내용 입력 | 내용 입력 |',
].join('\n');

const COLOR_SPAN_WRAPPED_RE = /^<span\s+style=["']color:\s*([^;"']+)["']\s*>([\s\S]*)<\/span>$/i;

export function insertMarkdownAtCursor(
  currentText: string,
  snippet: string,
  start: number,
  end: number
): { nextText: string; nextCursor: number } {
  const safeStart = Math.max(0, Math.min(start, currentText.length));
  const safeEnd = Math.max(safeStart, Math.min(end, currentText.length));
  const before = currentText.slice(0, safeStart);
  const after = currentText.slice(safeEnd);

  const leadingBreak =
    before.length === 0
      ? ''
      : before.endsWith('\n\n')
        ? ''
        : before.endsWith('\n')
          ? '\n'
          : '\n\n';

  const trailingBreak =
    after.length === 0
      ? ''
      : after.startsWith('\n\n')
        ? ''
        : after.startsWith('\n')
          ? '\n'
          : '\n\n';

  const inserted = `${leadingBreak}${snippet}${trailingBreak}`;
  const nextText = `${before}${inserted}${after}`;
  const nextCursor = before.length + leadingBreak.length + snippet.length;
  return { nextText, nextCursor };
}

export function applyLinePrefix(
  currentText: string,
  start: number,
  end: number,
  prefix: '## ' | '### ' | '> ',
  emptyPlaceholder?: string
): TextSelectionResult {
  const safeStart = Math.max(0, Math.min(start, currentText.length));
  const safeEnd = Math.max(safeStart, Math.min(end, currentText.length));

  const lineStart = safeStart === 0 ? 0 : currentText.lastIndexOf('\n', safeStart - 1) + 1;
  const effectiveEnd =
    safeEnd > safeStart && currentText[safeEnd - 1] === '\n' ? safeEnd - 1 : safeEnd;
  const rawLineEnd = currentText.indexOf('\n', effectiveEnd);
  const lineEnd = rawLineEnd === -1 ? currentText.length : rawLineEnd;

  const block = currentText.slice(lineStart, lineEnd);
  const lines = block.split('\n');

  if (lines.length === 1 && lines[0].trim() === '') {
    const inserted = emptyPlaceholder ? `${prefix}${emptyPlaceholder}` : prefix;
    const nextText =
      currentText.slice(0, lineStart) + inserted + currentText.slice(lineEnd);
    const selStart = lineStart + prefix.length;
    const selEnd = lineStart + inserted.length;
    return { nextText, selectionStart: selStart, selectionEnd: selEnd };
  }

  const nonEmptyLines = lines.filter((line) => line.trim().length > 0);
  const allHavePrefix =
    nonEmptyLines.length > 0 && nonEmptyLines.every((line) => line.startsWith(prefix));

  const isHeadingPrefix = prefix === '## ' || prefix === '### ';
  const transformedLines = lines.map((line) => {
    if (line.trim().length === 0) return line;
    if (allHavePrefix) {
      return line.slice(prefix.length);
    }
    if (isHeadingPrefix) {
      return `${prefix}${line.replace(/^#{1,4}\s+/, '')}`;
    }
    return line.startsWith(prefix) ? line : `${prefix}${line}`;
  });

  const nextBlock = transformedLines.join('\n');
  const nextText =
    currentText.slice(0, lineStart) + nextBlock + currentText.slice(lineEnd);

  if (safeStart === safeEnd && lines.length === 1) {
    const delta = nextBlock.length - block.length;
    const nextCursor = Math.max(lineStart, safeStart + delta);
    return { nextText, selectionStart: nextCursor, selectionEnd: nextCursor };
  }

  return {
    nextText,
    selectionStart: lineStart,
    selectionEnd: lineStart + nextBlock.length,
  };
}

export function wrapInlineFormat(
  currentText: string,
  start: number,
  end: number,
  openTag: string,
  closeTag: string,
  placeholder: string
): TextSelectionResult {
  const safeStart = Math.max(0, Math.min(start, currentText.length));
  const safeEnd = Math.max(safeStart, Math.min(end, currentText.length));
  const selected = currentText.slice(safeStart, safeEnd);

  if (safeStart === safeEnd) {
    const snippet = `${openTag}${placeholder}${closeTag}`;
    const nextText =
      currentText.slice(0, safeStart) + snippet + currentText.slice(safeEnd);
    const innerStart = safeStart + openTag.length;
    return {
      nextText,
      selectionStart: innerStart,
      selectionEnd: innerStart + placeholder.length,
    };
  }

  // Toggle off if selection itself includes the wrappers
  if (
    selected.length >= openTag.length + closeTag.length &&
    selected.startsWith(openTag) &&
    selected.endsWith(closeTag)
  ) {
    const inner = selected.slice(openTag.length, selected.length - closeTag.length);
    const nextText =
      currentText.slice(0, safeStart) + inner + currentText.slice(safeEnd);
    return {
      nextText,
      selectionStart: safeStart,
      selectionEnd: safeStart + inner.length,
    };
  }

  // Toggle off if wrappers sit immediately outside the selection
  if (
    safeStart >= openTag.length &&
    currentText.slice(safeStart - openTag.length, safeStart) === openTag &&
    currentText.slice(safeEnd, safeEnd + closeTag.length) === closeTag
  ) {
    const nextText =
      currentText.slice(0, safeStart - openTag.length) +
      selected +
      currentText.slice(safeEnd + closeTag.length);
    const nextStart = safeStart - openTag.length;
    return {
      nextText,
      selectionStart: nextStart,
      selectionEnd: nextStart + selected.length,
    };
  }

  const wrapped = `${openTag}${selected}${closeTag}`;
  const nextText =
    currentText.slice(0, safeStart) + wrapped + currentText.slice(safeEnd);
  return {
    nextText,
    selectionStart: safeStart,
    selectionEnd: safeStart + wrapped.length,
  };
}

export function applyColorSpan(
  currentText: string,
  start: number,
  end: number,
  hexColor: string,
  placeholder = '텍스트'
): TextSelectionResult {
  const safeStart = Math.max(0, Math.min(start, currentText.length));
  const safeEnd = Math.max(safeStart, Math.min(end, currentText.length));
  const selected = currentText.slice(safeStart, safeEnd);

  if (safeStart === safeEnd) {
    const openTag = `<span style="color: ${hexColor}">`;
    const closeTag = '</span>';
    const snippet = `${openTag}${placeholder}${closeTag}`;
    const nextText =
      currentText.slice(0, safeStart) + snippet + currentText.slice(safeEnd);
    const innerStart = safeStart + openTag.length;
    return {
      nextText,
      selectionStart: innerStart,
      selectionEnd: innerStart + placeholder.length,
    };
  }

  const existingMatch = selected.match(COLOR_SPAN_WRAPPED_RE);
  if (existingMatch) {
    const existingColor = existingMatch[1].trim().toLowerCase();
    const inner = existingMatch[2];
    if (existingColor === hexColor.toLowerCase()) {
      const nextText =
        currentText.slice(0, safeStart) + inner + currentText.slice(safeEnd);
      return {
        nextText,
        selectionStart: safeStart,
        selectionEnd: safeStart + inner.length,
      };
    }
    const replaced = `<span style="color: ${hexColor}">${inner}</span>`;
    const nextText =
      currentText.slice(0, safeStart) + replaced + currentText.slice(safeEnd);
    return {
      nextText,
      selectionStart: safeStart,
      selectionEnd: safeStart + replaced.length,
    };
  }

  const wrapped = `<span style="color: ${hexColor}">${selected}</span>`;
  const nextText =
    currentText.slice(0, safeStart) + wrapped + currentText.slice(safeEnd);
  return {
    nextText,
    selectionStart: safeStart,
    selectionEnd: safeStart + wrapped.length,
  };
}
