import { PagesFunction, R2Bucket, errorResponse } from '../../_shared';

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

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

async function findImageObject(bucket: R2Bucket, rawKey: string) {
  const decoded = safeDecodeURIComponent(rawKey).replace(/^\/+/, '');
  const candidates = [decoded];

  const nfc = decoded.normalize('NFC');
  if (nfc !== decoded) candidates.push(nfc);

  if (decoded.includes('%')) {
    const doubleDecoded = safeDecodeURIComponent(decoded);
    if (!candidates.includes(doubleDecoded)) candidates.push(doubleDecoded);
    const doubleDecodedNfc = doubleDecoded.normalize('NFC');
    if (!candidates.includes(doubleDecodedNfc)) candidates.push(doubleDecodedNfc);
  }

  for (const candidate of candidates) {
    const object = await bucket.get(candidate);
    if (object) {
      return { object, key: candidate };
    }
  }

  return null;
}

export const onRequestGet: PagesFunction<'path', string | string[]> = async ({ params, env }) => {
  if (!env.BUCKET) {
    return errorResponse('R2 BUCKET 바인딩이 설정되지 않았습니다.', 500);
  }

  const rawPath = params.path;
  const segments = Array.isArray(rawPath) ? rawPath : rawPath ? [rawPath] : [];
  const joinedPath = segments.map((segment) => safeDecodeURIComponent(segment)).join('/').trim();

  if (!joinedPath) {
    return errorResponse('이미지 키가 필요합니다.', 400);
  }

  const found = await findImageObject(env.BUCKET, joinedPath);
  if (!found) {
    return errorResponse('이미지를 찾을 수 없습니다.', 404);
  }

  const { object, key } = found;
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
