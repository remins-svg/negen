import { PagesFunction, errorResponse, jsonResponse } from '../_shared';

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  if (!env.ADMIN_PASSWORD) {
    return errorResponse('서버에 ADMIN_PASSWORD가 설정되지 않았습니다.', 500);
  }

  let body: { password?: string };
  try {
    body = (await request.json()) as { password?: string };
  } catch {
    return errorResponse('잘못된 요청 형식입니다.', 400);
  }

  const password = typeof body.password === 'string' ? body.password.trim() : '';
  if (!password || password !== env.ADMIN_PASSWORD) {
    return errorResponse('비밀번호가 일치하지 않습니다.', 401);
  }

  return jsonResponse({ ok: true });
};
