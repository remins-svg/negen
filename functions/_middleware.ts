import { ColumnRow, FaqItem, PagesFunction, PortfolioRow, runWithStatusFallback } from './_shared';

const BOT_UA_PATTERN =
  /bot|crawler|spider|slurp|yeti|daum|naver|googlebot|bingbot|gptbot|oai-searchbot|chatgpt-user|claudebot|anthropic-ai|perplexitybot|google-extended|applebot|bytespider|facebookexternalhit|twitterbot|slackbot|discordbot|kakaotalk-scrap/i;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

function toAbsoluteUrl(origin: string, url?: string | null): string | undefined {
  if (!url) return undefined;
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  return `${origin}${url.startsWith('/') ? '' : '/'}${url}`;
}

function parseFaqs(raw?: string | null): FaqItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is FaqItem =>
        Boolean(item) &&
        typeof item.question === 'string' &&
        typeof item.answer === 'string' &&
        item.question.trim().length > 0 &&
        item.answer.trim().length > 0
    );
  } catch {
    return [];
  }
}

function injectMetaAndContent(
  html: string,
  meta: {
    title: string;
    description: string;
    canonicalUrl: string;
    imageUrl?: string;
    jsonLdScripts: unknown[];
    botBodyHtml?: string;
  }
): string {
  const escapedTitle = escapeHtml(meta.title);
  const escapedDesc = escapeHtml(meta.description);
  const escapedCanonical = escapeHtml(meta.canonicalUrl);
  const escapedImage = meta.imageUrl ? escapeHtml(meta.imageUrl) : '';

  let nextHtml = html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapedTitle}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="description" content="${escapedDesc}" />`
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:title" content="${escapedTitle}" />`
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:description" content="${escapedDesc}" />`
    )
    .replace(
      /<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:type" content="article" />`
    )
    .replace(
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
      `<link rel="canonical" href="${escapedCanonical}" />`
    );

  if (escapedImage) {
    nextHtml = nextHtml.replace(
      /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:image" content="${escapedImage}" />`
    );
  }

  const extraHeadTags = [
    `<meta property="og:url" content="${escapedCanonical}" />`,
    `<meta name="twitter:title" content="${escapedTitle}" />`,
    `<meta name="twitter:description" content="${escapedDesc}" />`,
    ...(escapedImage ? [`<meta name="twitter:image" content="${escapedImage}" />`] : []),
    ...meta.jsonLdScripts.map(
      (schema) => `<script type="application/ld+json">${safeJsonLd(schema)}</script>`
    ),
  ].join('\n    ');

  nextHtml = nextHtml.replace('</head>', `    ${extraHeadTags}\n  </head>`);

  if (meta.botBodyHtml) {
    nextHtml = nextHtml.replace(
      '<div id="root"></div>',
      `<div id="root">${meta.botBodyHtml}</div>`
    );
  }

  return nextHtml;
}

export const onRequest: PagesFunction = async (context) => {
  const { request, env, next } = context;

  if (request.method !== 'GET') {
    return next();
  }

  const url = new URL(request.url);
  const pathname = url.pathname;

  if (pathname.startsWith('/api/') || /\.[a-z0-9]+$/i.test(pathname)) {
    return next();
  }

  const columnMatch = pathname.match(/^\/columns\/([^/]+)\/?$/);
  const portfolioMatch = pathname.match(/^\/portfolio\/([^/]+)\/?$/);

  if ((!columnMatch && !portfolioMatch) || !env.DB) {
    return next();
  }

  const response = await next();
  const contentType = response.headers.get('Content-Type') || '';
  if (!contentType.includes('text/html')) {
    return response;
  }

  const origin = url.origin.includes('localhost') ? 'https://negen.kr' : url.origin;
  const userAgent = request.headers.get('User-Agent') || '';
  const isBot = BOT_UA_PATTERN.test(userAgent);

  try {
    if (columnMatch) {
      const slug = decodeURIComponent(columnMatch[1]);
      const column = await runWithStatusFallback(
        env.DB,
        'columns',
        async () =>
          env.DB.prepare(
            "SELECT * FROM columns WHERE slug = ? AND COALESCE(status, 'published') = 'published'"
          )
            .bind(slug)
            .first<ColumnRow>(),
        async () =>
          env.DB.prepare('SELECT * FROM columns WHERE slug = ?')
            .bind(slug)
            .first<ColumnRow>()
      );

      if (!column) return response;

      const canonicalUrl = `${origin}/columns/${encodeURIComponent(column.slug)}`;
      const imageUrl = toAbsoluteUrl(origin, column.image_url);
      const faqs = parseFaqs(column.faq_json);

      const jsonLdScripts: unknown[] = [
        {
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: column.title,
          description: column.excerpt,
          ...(imageUrl ? { image: [imageUrl] } : {}),
          datePublished: column.created_at,
          dateModified: column.updated_at || column.created_at,
          author: {
            '@type': 'Organization',
            name: column.author || 'NeGen',
          },
          publisher: {
            '@type': 'Organization',
            name: 'NeGen',
            logo: {
              '@type': 'ImageObject',
              url: `${origin}/og-image.png`,
            },
          },
          mainEntityOfPage: {
            '@type': 'WebPage',
            '@id': canonicalUrl,
          },
        },
      ];

      if (faqs.length > 0) {
        jsonLdScripts.push({
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: faqs.map((faq) => ({
            '@type': 'Question',
            name: faq.question,
            acceptedAnswer: {
              '@type': 'Answer',
              text: faq.answer,
            },
          })),
        });
      }

      const botBodyHtml = isBot
        ? `<main><article><h1>${escapeHtml(column.title)}</h1><p>${escapeHtml(
            column.excerpt
          )}</p><div>${escapeHtml(column.content)}</div>${
            faqs.length > 0
              ? `<section><h2>자주 묻는 질문</h2>${faqs
                  .map(
                    (f) =>
                      `<div><h3>${escapeHtml(f.question)}</h3><p>${escapeHtml(
                        f.answer
                      )}</p></div>`
                  )
                  .join('')}</section>`
              : ''
          }</article></main>`
        : undefined;

      const originalHtml = await response.text();
      const modifiedHtml = injectMetaAndContent(originalHtml, {
        title: `${column.title} | NeGen`,
        description: column.excerpt,
        canonicalUrl,
        imageUrl,
        jsonLdScripts,
        botBodyHtml,
      });

      const headers = new Headers(response.headers);
      headers.delete('Content-Length');
      return new Response(modifiedHtml, {
        status: response.status,
        headers,
      });
    }

    if (portfolioMatch) {
      const slug = decodeURIComponent(portfolioMatch[1]);
      const portfolio = await runWithStatusFallback(
        env.DB,
        'portfolios',
        async () =>
          env.DB.prepare(
            "SELECT * FROM portfolios WHERE slug = ? AND COALESCE(status, 'published') = 'published'"
          )
            .bind(slug)
            .first<PortfolioRow>(),
        async () =>
          env.DB.prepare('SELECT * FROM portfolios WHERE slug = ?')
            .bind(slug)
            .first<PortfolioRow>()
      );

      if (!portfolio) return response;

      const canonicalUrl = `${origin}/portfolio/${encodeURIComponent(portfolio.slug)}`;
      const imageUrl = toAbsoluteUrl(origin, portfolio.thumbnail_url);

      const jsonLdScripts: unknown[] = [
        {
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: portfolio.title,
          description: portfolio.summary,
          ...(imageUrl ? { image: [imageUrl] } : {}),
          datePublished: portfolio.created_at,
          author: {
            '@type': 'Organization',
            name: 'NeGen',
          },
          publisher: {
            '@type': 'Organization',
            name: 'NeGen',
            logo: {
              '@type': 'ImageObject',
              url: `${origin}/og-image.png`,
            },
          },
          mainEntityOfPage: {
            '@type': 'WebPage',
            '@id': canonicalUrl,
          },
        },
      ];

      const botBodyHtml = isBot
        ? `<main><article><h1>${escapeHtml(portfolio.title)}</h1><p>${escapeHtml(
            portfolio.summary
          )}</p><div>${escapeHtml(portfolio.content)}</div></article></main>`
        : undefined;

      const originalHtml = await response.text();
      const modifiedHtml = injectMetaAndContent(originalHtml, {
        title: `${portfolio.title} | NeGen`,
        description: portfolio.summary,
        canonicalUrl,
        imageUrl,
        jsonLdScripts,
        botBodyHtml,
      });

      const headers = new Headers(response.headers);
      headers.delete('Content-Length');
      return new Response(modifiedHtml, {
        status: response.status,
        headers,
      });
    }
  } catch {
    return response;
  }

  return response;
};
