import { PagesFunction, R2Bucket, errorResponse, jsonResponse, verifyAdmin } from '../_shared';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

function getSafeExtension(filename: string, mimeType: string): string {
  const extMatch = filename.toLowerCase().match(/\.([a-z0-9]+)$/);
  if (extMatch && ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'avif'].includes(extMatch[1])) {
    return extMatch[1];
  }
  const mimeMap: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/svg+xml': 'svg',
    'image/avif': 'avif',
  };
  return mimeMap[mimeType.toLowerCase()] || 'png';
}

/**
 * Preserves Korean/English/digits/hyphens/dots for SEO while replacing spaces with '-'
 * and avoiding collisions with existing R2 objects via a short date/time prefix.
 */
function buildSeoFilenameParts(filename: string, mimeType: string): { baseName: string; ext: string } {
  const normalized = (filename || 'image').normalize('NFC').trim();
  const ext = getSafeExtension(normalized, mimeType);
  const rawBase = normalized.replace(/\.[a-z0-9]+$/i, '');

  const sanitizedBase = rawBase
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9가-힣ㄱ-ㅎㅏ-ㅣ.-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '');

  return {
    baseName: sanitizedBase || 'image',
    ext,
  };
}

async function resolveUniqueObjectKey(
  bucket: R2Bucket,
  baseName: string,
  ext: string
): Promise<string> {
  const kstNow = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const yyyymm = kstNow.toISOString().slice(0, 7).replace('-', '');
  const preferredKey = `${yyyymm}-${baseName}.${ext}`;

  if (typeof bucket.head === 'function') {
    const existing = await bucket.head(preferredKey);
    if (!existing) {
      return preferredKey;
    }
  }

  const stamp = kstNow.toISOString().slice(0, 19).replace(/[-:T]/g, '');
  const shortId = crypto.randomUUID().replace(/-/g, '').slice(0, 4);
  return `${stamp}-${shortId}-${baseName}.${ext}`;
}

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  const authError = verifyAdmin(request, env);
  if (authError) return authError;

  if (!env.BUCKET) {
    return errorResponse('R2 BUCKET 바인딩이 설정되지 않았습니다.', 500);
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return errorResponse('FormData 파싱에 실패했습니다.', 400);
  }

  const file = formData.get('file');
  if (!file || typeof file === 'string') {
    return errorResponse('업로드할 이미지 파일(file)이 필요합니다.', 400);
  }

  if (file.size <= 0) {
    return errorResponse('빈 파일은 업로드할 수 없습니다.', 400);
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return errorResponse('이미지 파일 크기는 10MB 이하만 허용됩니다.', 400);
  }

  if (file.type && !file.type.startsWith('image/')) {
    return errorResponse('이미지 파일만 업로드할 수 있습니다.', 400);
  }

  const { baseName, ext } = buildSeoFilenameParts(file.name || 'image', file.type || 'image/png');
  const key = await resolveUniqueObjectKey(env.BUCKET, baseName, ext);

  await env.BUCKET.put(key, await file.arrayBuffer(), {
    httpMetadata: {
      contentType: file.type || 'image/png',
    },
  });

  const basePublicUrl = env.R2_PUBLIC_URL?.trim().replace(/\/+$/, '');
  const url = basePublicUrl ? `${basePublicUrl}/${key}` : `/api/images/${key}`;

  return jsonResponse({ url, key }, 201);
};
