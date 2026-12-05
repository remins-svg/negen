import {
  PagesFunction,
  PortfolioRow,
  errorResponse,
  jsonResponse,
  normalizeGalleryUrls,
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

  const portfolio = await env.DB.prepare('SELECT * FROM portfolios WHERE slug = ?')
    .bind(slug)
    .first<PortfolioRow>();

  if (!portfolio) {
    return errorResponse('포트폴리오를 찾을 수 없습니다.', 404);
  }

  return jsonResponse({ portfolio });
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

  const title = typeof body.title === 'string' ? body.title.trim() : existing.title;
  const nextSlug =
    typeof body.slug === 'string' && body.slug.trim()
      ? sanitizeSlug(body.slug)
      : existing.slug;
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

  if (!nextSlug || !title || !category || !summary || !content) {
    return errorResponse('slug, title, category, summary, content는 필수 항목입니다.', 400);
  }

  try {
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

    const updated = await env.DB.prepare('SELECT * FROM portfolios WHERE slug = ?')
      .bind(nextSlug)
      .first<PortfolioRow>();

    return jsonResponse({ portfolio: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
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
