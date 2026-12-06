import { ColumnRow, PagesFunction, PortfolioRow, runWithStatusFallback } from './_shared';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toIsoDate(raw?: string | null): string {
  if (!raw) return new Date().toISOString().split('T')[0];
  const parsed = new Date(raw.replace(' ', 'T'));
  if (Number.isNaN(parsed.getTime())) {
    return raw.split(' ')[0];
  }
  return parsed.toISOString();
}

export const onRequestGet: PagesFunction = async ({ request, env }) => {
  const requestOrigin = new URL(request.url).origin;
  const baseUrl = requestOrigin.includes('localhost') ? 'https://negen.kr' : requestOrigin;

  const staticRoutes = [
    { path: '/', changefreq: 'weekly', priority: '1.0' },
    { path: '/about', changefreq: 'monthly', priority: '0.8' },
    { path: '/columns', changefreq: 'daily', priority: '0.9' },
    { path: '/products', changefreq: 'monthly', priority: '0.8' },
    { path: '/portfolio', changefreq: 'weekly', priority: '0.9' },
    { path: '/faq', changefreq: 'monthly', priority: '0.7' },
    { path: '/contact', changefreq: 'monthly', priority: '0.8' },
  ];

  const entries: string[] = staticRoutes.map(
    (route) => `  <url>
    <loc>${escapeXml(`${baseUrl}${route.path}`)}</loc>
    <changefreq>${route.changefreq}</changefreq>
    <priority>${route.priority}</priority>
  </url>`
  );

  if (env.DB) {
    try {
      const columns = await runWithStatusFallback(
        env.DB,
        'columns',
        async () => {
          const res = await env.DB.prepare(
            "SELECT slug, updated_at, created_at FROM columns WHERE COALESCE(status, 'published') = 'published' ORDER BY datetime(created_at) DESC"
          ).all<Pick<ColumnRow, 'slug' | 'updated_at' | 'created_at'>>();
          return res.results || [];
        },
        async () => {
          const res = await env.DB.prepare(
            'SELECT slug, updated_at, created_at FROM columns ORDER BY datetime(created_at) DESC'
          ).all<Pick<ColumnRow, 'slug' | 'updated_at' | 'created_at'>>();
          return res.results || [];
        }
      );

      for (const col of columns) {
        entries.push(`  <url>
    <loc>${escapeXml(`${baseUrl}/columns/${encodeURIComponent(col.slug)}`)}</loc>
    <lastmod>${escapeXml(toIsoDate(col.updated_at || col.created_at))}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>`);
      }

      const portfolios = await runWithStatusFallback(
        env.DB,
        'portfolios',
        async () => {
          const res = await env.DB.prepare(
            "SELECT slug, created_at FROM portfolios WHERE COALESCE(status, 'published') = 'published' ORDER BY datetime(created_at) DESC"
          ).all<Pick<PortfolioRow, 'slug' | 'created_at'>>();
          return res.results || [];
        },
        async () => {
          const res = await env.DB.prepare(
            'SELECT slug, created_at FROM portfolios ORDER BY datetime(created_at) DESC'
          ).all<Pick<PortfolioRow, 'slug' | 'created_at'>>();
          return res.results || [];
        }
      );

      for (const item of portfolios) {
        entries.push(`  <url>
    <loc>${escapeXml(`${baseUrl}/portfolio/${encodeURIComponent(item.slug)}`)}</loc>
    <lastmod>${escapeXml(toIsoDate(item.created_at))}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.8</priority>
  </url>`);
      }
    } catch {
      // Fall back to static routes if DB query fails
    }
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join('\n')}
</urlset>`;

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
};
