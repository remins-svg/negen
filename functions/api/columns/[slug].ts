import {
  ColumnRow,
  PagesFunction,
  errorResponse,
  jsonResponse,
  normalizeFaqJson,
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

  const column = await env.DB.prepare('SELECT * FROM columns WHERE slug = ?')
    .bind(slug)
    .first<ColumnRow>();

  if (!column) {
    return errorResponse('칼럼을 찾을 수 없습니다.', 404);
  }

  return jsonResponse({ column });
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

  const existing = await env.DB.prepare('SELECT * FROM columns WHERE slug = ?')
    .bind(currentSlug)
    .first<ColumnRow>();

  if (!existing) {
    return errorResponse('수정할 칼럼을 찾을 수 없습니다.', 404);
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
  const excerpt = typeof body.excerpt === 'string' ? body.excerpt.trim() : existing.excerpt;
  const content = typeof body.content === 'string' ? body.content.trim() : existing.content;
  const category = typeof body.category === 'string' ? body.category.trim() : existing.category;
  const author =
    typeof body.author === 'string'
      ? body.author.trim() || 'NeGen'
      : existing.author || 'NeGen';
  const imageUrl =
    body.image_url !== undefined
      ? typeof body.image_url === 'string' && body.image_url.trim().length > 0
        ? body.image_url.trim()
        : null
      : existing.image_url;

  let faqJson = existing.faq_json;
  if (body.faq_json !== undefined) {
    try {
      faqJson = normalizeFaqJson(body.faq_json);
    } catch (err) {
      return errorResponse(err instanceof Error ? err.message : 'faq_json 형식이 올바르지 않습니다.', 400);
    }
  }

  if (!nextSlug || !title || !excerpt || !content || !category) {
    return errorResponse('slug, title, excerpt, content, category는 필수 항목입니다.', 400);
  }

  try {
    await env.DB.prepare(
      `UPDATE columns
       SET slug = ?, title = ?, excerpt = ?, content = ?, category = ?, author = ?, image_url = ?, faq_json = ?, updated_at = datetime('now', '+9 hours')
       WHERE slug = ?`
    )
      .bind(nextSlug, title, excerpt, content, category, author, imageUrl, faqJson, currentSlug)
      .run();

    const updated = await env.DB.prepare('SELECT * FROM columns WHERE slug = ?')
      .bind(nextSlug)
      .first<ColumnRow>();

    return jsonResponse({ column: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message.toLowerCase().includes('unique')) {
      return errorResponse('이미 존재하는 slug입니다.', 409);
    }
    return errorResponse('칼럼 수정 중 오류가 발생했습니다.', 500);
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

  const result = await env.DB.prepare('DELETE FROM columns WHERE slug = ?').bind(slug).run();
  if (!result.meta?.changes) {
    return errorResponse('삭제할 칼럼을 찾을 수 없습니다.', 404);
  }

  return jsonResponse({ ok: true });
};
