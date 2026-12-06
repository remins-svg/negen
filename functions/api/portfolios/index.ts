import {
  ContentStatus,
  PagesFunction,
  PortfolioRow,
  errorResponse,
  jsonResponse,
  normalizeGalleryUrls,
  normalizeRowStatus,
  normalizeStatus,
  runWithStatusFallback,
  sanitizeSlug,
  verifyAdmin,
} from '../../_shared';

export const onRequestGet: PagesFunction = async ({ request, env }) => {
  if (!env.DB) {
    return errorResponse('D1 DB 바인딩이 설정되지 않았습니다.', 500);
  }

  const url = new URL(request.url);
  const includeDrafts = url.searchParams.get('include_drafts') === '1';

  if (includeDrafts) {
    const authError = verifyAdmin(request, env);
    if (authError) return authError;

    const { results } = await env.DB.prepare(
      'SELECT * FROM portfolios ORDER BY datetime(created_at) DESC, id DESC'
    ).all<PortfolioRow>();

    return jsonResponse(
      { portfolios: (results || []).map(normalizeRowStatus) },
      200,
      { 'Cache-Control': 'no-store' }
    );
  }

  const results = await runWithStatusFallback(
    env.DB,
    'portfolios',
    async () => {
      const res = await env.DB.prepare(
        "SELECT * FROM portfolios WHERE COALESCE(status, 'published') = 'published' ORDER BY datetime(created_at) DESC, id DESC"
      ).all<PortfolioRow>();
      return res.results || [];
    },
    async () => {
      const res = await env.DB.prepare(
        'SELECT * FROM portfolios ORDER BY datetime(created_at) DESC, id DESC'
      ).all<PortfolioRow>();
      return res.results || [];
    }
  );

  return jsonResponse({ portfolios: results.map(normalizeRowStatus) });
};

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  const authError = verifyAdmin(request, env);
  if (authError) return authError;

  if (!env.DB) {
    return errorResponse('D1 DB 바인딩이 설정되지 않았습니다.', 500);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return errorResponse('잘못된 JSON 요청입니다.', 400);
  }

  let status: ContentStatus;
  try {
    status = normalizeStatus(body.status, 'published');
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : '올바르지 않은 status 값입니다.', 400);
  }

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const rawSlug =
    typeof body.slug === 'string' && body.slug.trim().length > 0 ? body.slug : title;
  let slug = sanitizeSlug(rawSlug);
  if (status === 'draft' && !slug && title) {
    slug = `draft-${Date.now()}`;
  }
  const category = typeof body.category === 'string' ? body.category.trim() : '';
  const clientName =
    typeof body.client_name === 'string' && body.client_name.trim().length > 0
      ? body.client_name.trim()
      : null;
  const summary = typeof body.summary === 'string' ? body.summary.trim() : '';
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  const thumbnailUrl =
    typeof body.thumbnail_url === 'string' && body.thumbnail_url.trim().length > 0
      ? body.thumbnail_url.trim()
      : null;
  const projectUrl =
    typeof body.project_url === 'string' && body.project_url.trim().length > 0
      ? body.project_url.trim()
      : null;

  if (status === 'published') {
    if (!slug || !title || !category || !summary || !content) {
      return errorResponse('slug, title, category, summary, content는 필수 항목입니다.', 400);
    }
  } else if (!slug || !title) {
    return errorResponse('임시저장을 위해 제목(title)과 slug가 필요합니다.', 400);
  }

  let galleryUrls: string | null = null;
  try {
    galleryUrls = normalizeGalleryUrls(body.gallery_urls);
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'gallery_urls 형식이 올바르지 않습니다.', 400);
  }

  try {
    await runWithStatusFallback(
      env.DB,
      'portfolios',
      async () => {
        await env.DB.prepare(
          `INSERT INTO portfolios (slug, title, category, client_name, summary, content, thumbnail_url, gallery_urls, project_url, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            slug,
            title,
            category,
            clientName,
            summary,
            content,
            thumbnailUrl,
            galleryUrls,
            projectUrl,
            status
          )
          .run();
      },
      async () => {
        if (status === 'draft') {
          throw new Error('STATUS_COLUMN_REQUIRED');
        }
        await env.DB.prepare(
          `INSERT INTO portfolios (slug, title, category, client_name, summary, content, thumbnail_url, gallery_urls, project_url)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            slug,
            title,
            category,
            clientName,
            summary,
            content,
            thumbnailUrl,
            galleryUrls,
            projectUrl
          )
          .run();
      }
    );

    const created = await env.DB.prepare('SELECT * FROM portfolios WHERE slug = ?')
      .bind(slug)
      .first<PortfolioRow>();

    return jsonResponse({ portfolio: created ? normalizeRowStatus(created) : null }, 201);
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'STATUS_COLUMN_REQUIRED') {
      return errorResponse('D1 portfolios 테이블에 status 컬럼 마이그레이션이 필요합니다.', 500);
    }
    if (message.toLowerCase().includes('unique')) {
      return errorResponse('이미 존재하는 slug입니다.', 409);
    }
    return errorResponse('포트폴리오 저장 중 오류가 발생했습니다.', 500);
  }
};
