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

export const onRequestGet: PagesFunction<'slug'> = async ({ params, env }) => {
  if (!env.DB) {
    return errorResponse('D1 DB 바인딩이 설정되지 않았습니다.', 500);
  }

  const slug = decodeURIComponent(params.slug || '').trim();
  if (!slug) {
    return errorResponse('slug가 필요합니다.', 400);
  }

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

  if (!portfolio) {
    return errorResponse('포트폴리오를 찾을 수 없습니다.', 404);
  }

  return jsonResponse({ portfolio: normalizeRowStatus(portfolio) });
};

export const onRequestPut: PagesFunction<'slug'> = async ({ params, request, env }) => {
  const authError = verifyAdmin(request, env);
  if (authError) return authError;

  if (!env.DB) {
    return errorResponse('D1 DB 바인딩이 설정되지 않았습니다.', 500);
  }

  const currentSlug = decodeURIComponent(params.slug || '').trim();
  if (!currentSlug) {
    return errorResponse('slug가 필요합니다.', 400);
  }

  const existing = await env.DB.prepare('SELECT * FROM portfolios WHERE slug = ?')
    .bind(currentSlug)
    .first<PortfolioRow>();

  if (!existing) {
    return errorResponse('수정할 포트폴리오를 찾을 수 없습니다.', 404);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return errorResponse('잘못된 JSON 요청입니다.', 400);
  }

  let status: ContentStatus;
  try {
    const existingStatus: ContentStatus = existing.status === 'draft' ? 'draft' : 'published';
    status = normalizeStatus(body.status, existingStatus);
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : '올바르지 않은 status 값입니다.', 400);
  }

  const title = typeof body.title === 'string' ? body.title.trim() : existing.title;
  let nextSlug =
    typeof body.slug === 'string' && body.slug.trim()
      ? sanitizeSlug(body.slug)
      : existing.slug;
  if (status === 'draft' && !nextSlug && title) {
    nextSlug = existing.slug || `draft-${Date.now()}`;
  }
  const category = typeof body.category === 'string' ? body.category.trim() : existing.category;
  const clientName =
    body.client_name !== undefined
      ? typeof body.client_name === 'string' && body.client_name.trim().length > 0
        ? body.client_name.trim()
        : null
      : existing.client_name;
  const summary = typeof body.summary === 'string' ? body.summary.trim() : existing.summary;
  const content = typeof body.content === 'string' ? body.content.trim() : existing.content;
  const thumbnailUrl =
    body.thumbnail_url !== undefined
      ? typeof body.thumbnail_url === 'string' && body.thumbnail_url.trim().length > 0
        ? body.thumbnail_url.trim()
        : null
      : existing.thumbnail_url;
  const projectUrl =
    body.project_url !== undefined
      ? typeof body.project_url === 'string' && body.project_url.trim().length > 0
        ? body.project_url.trim()
        : null
      : existing.project_url;

  let galleryUrls = existing.gallery_urls;
  if (body.gallery_urls !== undefined) {
    try {
      galleryUrls = normalizeGalleryUrls(body.gallery_urls);
    } catch (err) {
      return errorResponse(err instanceof Error ? err.message : 'gallery_urls 형식이 올바르지 않습니다.', 400);
    }
  }

  if (status === 'published') {
    if (!nextSlug || !title || !category || !summary || !content) {
      return errorResponse('slug, title, category, summary, content는 필수 항목입니다.', 400);
    }
  } else if (!nextSlug || !title) {
    return errorResponse('임시저장을 위해 제목(title)과 slug가 필요합니다.', 400);
  }

  try {
    await runWithStatusFallback(
      env.DB,
      'portfolios',
      async () => {
        await env.DB.prepare(
          `UPDATE portfolios
           SET slug = ?, title = ?, category = ?, client_name = ?, summary = ?, content = ?, thumbnail_url = ?, gallery_urls = ?, project_url = ?, status = ?
           WHERE slug = ?`
        )
          .bind(
            nextSlug,
            title,
            category,
            clientName,
            summary,
            content,
            thumbnailUrl,
            galleryUrls,
            projectUrl,
            status,
            currentSlug
          )
          .run();
      },
      async () => {
        if (status === 'draft') {
          throw new Error('STATUS_COLUMN_REQUIRED');
        }
        await env.DB.prepare(
          `UPDATE portfolios
           SET slug = ?, title = ?, category = ?, client_name = ?, summary = ?, content = ?, thumbnail_url = ?, gallery_urls = ?, project_url = ?
           WHERE slug = ?`
        )
          .bind(
            nextSlug,
            title,
            category,
            clientName,
            summary,
            content,
            thumbnailUrl,
            galleryUrls,
            projectUrl,
            currentSlug
          )
          .run();
      }
    );

    const updated = await env.DB.prepare('SELECT * FROM portfolios WHERE slug = ?')
      .bind(nextSlug)
      .first<PortfolioRow>();

    return jsonResponse({ portfolio: updated ? normalizeRowStatus(updated) : null });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'STATUS_COLUMN_REQUIRED') {
      return errorResponse('D1 portfolios 테이블에 status 컬럼 마이그레이션이 필요합니다.', 500);
    }
    if (message.toLowerCase().includes('unique')) {
      return errorResponse('이미 존재하는 slug입니다.', 409);
    }
    return errorResponse('포트폴리오 수정 중 오류가 발생했습니다.', 500);
  }
};

export const onRequestDelete: PagesFunction<'slug'> = async ({ params, request, env }) => {
  const authError = verifyAdmin(request, env);
  if (authError) return authError;

  if (!env.DB) {
    return errorResponse('D1 DB 바인딩이 설정되지 않았습니다.', 500);
  }

  const slug = decodeURIComponent(params.slug || '').trim();
  if (!slug) {
    return errorResponse('slug가 필요합니다.', 400);
  }

  const result = await env.DB.prepare('DELETE FROM portfolios WHERE slug = ?').bind(slug).run();
  if (!result.meta?.changes) {
    return errorResponse('삭제할 포트폴리오를 찾을 수 없습니다.', 404);
  }

  return jsonResponse({ ok: true });
};
