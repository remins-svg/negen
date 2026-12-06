import React from 'react';

interface RichContentProps {
  content: string;
}

type Block =
  | { type: 'h2'; text: string }
  | { type: 'h3'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'img'; alt: string; url: string }
  | { type: 'p'; text: string };

const STANDALONE_IMAGE_RE = /^!\[([^\]]*)\]\(([^)]+)\)$/;
const INLINE_IMAGE_RE = /!\[([^\]]*)\]\(([^)]+)\)/g;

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

function renderInlineImages(text: string): React.ReactNode {
  INLINE_IMAGE_RE.lastIndex = 0;
  if (!INLINE_IMAGE_RE.test(text)) {
    return text;
  }

  INLINE_IMAGE_RE.lastIndex = 0;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = INLINE_IMAGE_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    const alt = match[1].trim();
    const url = normalizeImageUrl(match[2]);
    if (url) {
      parts.push(
        <img
          key={`inline-img-${match.index}`}
          src={url}
          alt={alt}
          loading="lazy"
          className="my-4 w-full h-auto block rounded-2xl border border-gray-100 shadow-sm bg-gray-50"
        />
      );
    } else {
      parts.push(match[0]);
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

function parseBlocks(content: string): Block[] {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let paragraphLines: string[] = [];
  let listItems: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length > 0) {
      blocks.push({ type: 'p', text: paragraphLines.join(' ').trim() });
      paragraphLines = [];
    }
  };

  const flushList = () => {
    if (listItems.length > 0) {
      blocks.push({ type: 'ul', items: [...listItems] });
      listItems = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }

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

    if (line.startsWith('- ') || line.startsWith('* ')) {
      flushParagraph();
      listItems.push(line.slice(2).trim());
      continue;
    }

    flushList();
    paragraphLines.push(line);
  }

  flushParagraph();
  flushList();
  return blocks;
}

const RichContent: React.FC<RichContentProps> = ({ content }) => {
  const blocks = parseBlocks(content);

  return (
    <div className="space-y-6 text-gray-700 leading-relaxed text-[17px]">
      {blocks.map((block, index) => {
        if (block.type === 'h2') {
          return (
            <h2
              key={index}
              className="text-2xl md:text-3xl font-bold text-black pt-6 pb-1 tracking-tight"
            >
              {block.text}
            </h2>
          );
        }
        if (block.type === 'h3') {
          return (
            <h3 key={index} className="text-xl font-bold text-gray-900 pt-4 tracking-tight">
              {block.text}
            </h3>
          );
        }
        if (block.type === 'img') {
          return (
            <figure
              key={index}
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
        }
        if (block.type === 'ul') {
          return (
            <ul key={index} className="list-disc pl-6 space-y-2 text-gray-700">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>{renderInlineImages(item)}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={index} className="leading-[1.85] text-gray-700">
            {renderInlineImages(block.text)}
          </p>
        );
      })}
    </div>
  );
};

export default RichContent;
