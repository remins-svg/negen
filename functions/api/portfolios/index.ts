import {
  PagesFunction,
  PortfolioRow,
  errorResponse,
  jsonResponse,
  normalizeGalleryUrls,
  sanitizeSlug,
  verifyAdmin,
} from '../../_shared';

export const onRequestGet: PagesFunction = async ({ env }) => {
  if (!env.DB) {
    return errorResponse('D1 DB 바인딩이 설정되지 않았습니다.', 500);
  }

  const { results } = await env.DB.prepare(
    'SELECT * FROM portfolios ORDER BY datetime(created_at) DESC, id DESC'
  ).all<PortfolioRow>();

  return jsonResponse({ portfolios: results || [] });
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

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const rawSlug = typeof body.slug === 'string' ? body.slug : title;
  const slug = sanitizeSlug(rawSlug);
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

  if (!slug || !title || !category || !summary || !content) {
    return errorResponse('slug, title, category, summary, content는 필수 항목입니다.', 400);
  }

  let galleryUrls: string | null = null;
  try {
    galleryUrls = normalizeGalleryUrls(body.gallery_urls);
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'gallery_urls 형식이 올바르지 않습니다.', 400);
  }

  try {
    await env.DB.prepare(
      `INSERT INTO portfolios (slug, title, category, client_name, summary, content, thumbnail_url, gallery_urls, project_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(slug, title, category, clientName, summary, content, thumbnailUrl, galleryUrls, projectUrl)
      .run();

    const created = await env.DB.prepare('SELECT * FROM portfolios WHERE slug = ?')
      .bind(slug)
      .first<PortfolioRow>();

    return jsonResponse({ portfolio: created }, 201);
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message.toLowerCase().includes('unique')) {
      return errorResponse('이미 존재하는 slug입니다.', 409);
    }
    return errorResponse('포트폴리오 저장 중 오류가 발생했습니다.', 500);
  }
};
