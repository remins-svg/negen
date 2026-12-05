import { PagesFunction, errorResponse, jsonResponse, verifyAdmin } from '../_shared';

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

  const ext = getSafeExtension(file.name || 'image', file.type || 'image/png');
  const randomId = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const key = `${Date.now()}-${randomId}.${ext}`;

  await env.BUCKET.put(key, await file.arrayBuffer(), {
    httpMetadata: {
      contentType: file.type || 'image/png',
    },
  });

  const basePublicUrl = env.R2_PUBLIC_URL?.trim().replace(/\/+$/, '');
  const url = basePublicUrl ? `${basePublicUrl}/${key}` : `/api/images/${key}`;

  return jsonResponse({ url, key }, 201);
};
