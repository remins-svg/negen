import {
  ColumnRow,
  PagesFunction,
  errorResponse,
  jsonResponse,
  normalizeFaqJson,
  sanitizeSlug,
  verifyAdmin,
} from '../../_shared';

export const onRequestGet: PagesFunction = async ({ env }) => {
  if (!env.DB) {
    return errorResponse('D1 DB 바인딩이 설정되지 않았습니다.', 500);
  }

  const { results } = await env.DB.prepare(
    'SELECT * FROM columns ORDER BY datetime(created_at) DESC, id DESC'
  ).all<ColumnRow>();

  return jsonResponse({ columns: results || [] });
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
  const excerpt = typeof body.excerpt === 'string' ? body.excerpt.trim() : '';
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  const category = typeof body.category === 'string' ? body.category.trim() : '';
  const author =
    typeof body.author === 'string' && body.author.trim().length > 0
      ? body.author.trim()
      : 'NeGen';
  const imageUrl =
    typeof body.image_url === 'string' && body.image_url.trim().length > 0
      ? body.image_url.trim()
      : null;

  if (!slug || !title || !excerpt || !content || !category) {
    return errorResponse('slug, title, excerpt, content, category는 필수 항목입니다.', 400);
  }

  let faqJson: string | null = null;
  try {
    faqJson = normalizeFaqJson(body.faq_json);
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'faq_json 형식이 올바르지 않습니다.', 400);
  }

  try {
    await env.DB.prepare(
      `INSERT INTO columns (slug, title, excerpt, content, category, author, image_url, faq_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(slug, title, excerpt, content, category, author, imageUrl, faqJson)
      .run();

    const created = await env.DB.prepare('SELECT * FROM columns WHERE slug = ?')
      .bind(slug)
      .first<ColumnRow>();

    return jsonResponse({ column: created }, 201);
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message.toLowerCase().includes('unique')) {
      return errorResponse('이미 존재하는 slug입니다.', 409);
    }
    return errorResponse('칼럼 저장 중 오류가 발생했습니다.', 500);
  }
};
