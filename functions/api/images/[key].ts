import { PagesFunction, errorResponse } from '../../_shared';

function inferContentType(key: string): string {
  const ext = key.split('.').pop()?.toLowerCase();
  const map: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    avif: 'image/avif',
  };
  return (ext && map[ext]) || 'application/octet-stream';
}

export const onRequestGet: PagesFunction<'key'> = async ({ params, env }) => {
  if (!env.BUCKET) {
    return errorResponse('R2 BUCKET 바인딩이 설정되지 않았습니다.', 500);
  }

  const rawKey = params.key;
  if (!rawKey) {
    return errorResponse('이미지 키가 필요합니다.', 400);
  }

  const key = decodeURIComponent(rawKey);
  const object = await env.BUCKET.get(key);
  if (!object) {
    return errorResponse('이미지를 찾을 수 없습니다.', 404);
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  if (!headers.get('Content-Type')) {
    headers.set('Content-Type', object.httpMetadata?.contentType || inferContentType(key));
  }
  headers.set('ETag', object.httpEtag);
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');

  return new Response(object.body, {
    status: 200,
    headers,
  });
};
