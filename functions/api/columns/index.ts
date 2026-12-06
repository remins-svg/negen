import {
  ColumnRow,
  ContentStatus,
  PagesFunction,
  errorResponse,
  jsonResponse,
  normalizeFaqJson,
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
      'SELECT * FROM columns ORDER BY datetime(created_at) DESC, id DESC'
    ).all<ColumnRow>();

    return jsonResponse(
      { columns: (results || []).map(normalizeRowStatus) },
      200,
      { 'Cache-Control': 'no-store' }
    );
  }

  const results = await runWithStatusFallback(
    env.DB,
    'columns',
    async () => {
      const res = await env.DB.prepare(
        "SELECT * FROM columns WHERE COALESCE(status, 'published') = 'published' ORDER BY datetime(created_at) DESC, id DESC"
      ).all<ColumnRow>();
      return res.results || [];
    },
    async () => {
      const res = await env.DB.prepare(
        'SELECT * FROM columns ORDER BY datetime(created_at) DESC, id DESC'
      ).all<ColumnRow>();
      return res.results || [];
    }
  );

  return jsonResponse({ columns: results.map(normalizeRowStatus) });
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

  if (status === 'published') {
    if (!slug || !title || !excerpt || !content || !category) {
      return errorResponse('slug, title, excerpt, content, category는 필수 항목입니다.', 400);
    }
  } else if (!slug || !title) {
    return errorResponse('임시저장을 위해 제목(title)과 slug가 필요합니다.', 400);
  }

  let faqJson: string | null = null;
  try {
    faqJson = normalizeFaqJson(body.faq_json);
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'faq_json 형식이 올바르지 않습니다.', 400);
  }

  try {
    await runWithStatusFallback(
      env.DB,
      'columns',
      async () => {
        await env.DB.prepare(
          `INSERT INTO columns (slug, title, excerpt, content, category, author, image_url, faq_json, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(slug, title, excerpt, content, category, author, imageUrl, faqJson, status)
          .run();
      },
      async () => {
        if (status === 'draft') {
          throw new Error('STATUS_COLUMN_REQUIRED');
        }
        await env.DB.prepare(
          `INSERT INTO columns (slug, title, excerpt, content, category, author, image_url, faq_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(slug, title, excerpt, content, category, author, imageUrl, faqJson)
          .run();
      }
    );

    const created = await env.DB.prepare('SELECT * FROM columns WHERE slug = ?')
      .bind(slug)
      .first<ColumnRow>();

    return jsonResponse({ column: created ? normalizeRowStatus(created) : null }, 201);
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'STATUS_COLUMN_REQUIRED') {
      return errorResponse('D1 columns 테이블에 status 컬럼 마이그레이션이 필요합니다.', 500);
    }
    if (message.toLowerCase().includes('unique')) {
      return errorResponse('이미 존재하는 slug입니다.', 409);
    }
    return errorResponse('칼럼 저장 중 오류가 발생했습니다.', 500);
  }
};
