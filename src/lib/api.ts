import { ColumnItem, ContentStatus, FaqItem, PortfolioItem } from '../types/content';

export interface ColumnPayload {
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  category: string;
  author: string;
  image_url: string | null;
  faq_json: FaqItem[];
  status?: ContentStatus;
}

export interface PortfolioPayload {
  slug: string;
  title: string;
  category: string;
  client_name: string | null;
  summary: string;
  content: string;
  thumbnail_url: string | null;
  gallery_urls: string[];
  project_url: string | null;
  status?: ContentStatus;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const contentType = res.headers.get('content-type') || '';

  if (!contentType.includes('application/json')) {
    if (!res.ok) {
      throw new Error(`요청에 실패했습니다. (HTTP ${res.status})`);
    }
    throw new Error('API 서버(Cloudflare Pages Functions)가 연결되지 않았습니다.');
  }

  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `요청에 실패했습니다. (HTTP ${res.status})`);
  }

  return data;
}

function adminHeaders(password: string, json = true): HeadersInit {
  return {
    ...(json ? { 'Content-Type': 'application/json' } : {}),
    'x-admin-password': password,
  };
}

export async function verifyAdminPassword(password: string): Promise<boolean> {
  const data = await requestJson<{ ok: boolean }>('/api/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  return Boolean(data.ok);
}

export async function uploadImage(file: File, password: string): Promise<string> {
  const formData = new FormData();
  formData.append('file', file);
  const data = await requestJson<{ url: string }>('/api/upload', {
    method: 'POST',
    headers: adminHeaders(password, false),
    body: formData,
  });
  return data.url;
}

export async function fetchColumns(): Promise<ColumnItem[]> {
  const data = await requestJson<{ columns: ColumnItem[] }>('/api/columns');
  return data.columns || [];
}

export async function fetchAdminColumns(password: string): Promise<ColumnItem[]> {
  const data = await requestJson<{ columns: ColumnItem[] }>('/api/columns?include_drafts=1', {
    headers: adminHeaders(password, false),
  });
  return data.columns || [];
}

export async function fetchColumnBySlug(slug: string): Promise<ColumnItem> {
  const data = await requestJson<{ column: ColumnItem }>(
    `/api/columns/${encodeURIComponent(slug)}`
  );
  return data.column;
}

export async function createColumn(payload: ColumnPayload, password: string): Promise<ColumnItem> {
  const data = await requestJson<{ column: ColumnItem }>('/api/columns', {
    method: 'POST',
    headers: adminHeaders(password),
    body: JSON.stringify(payload),
  });
  return data.column;
}

export async function updateColumn(
  currentSlug: string,
  payload: ColumnPayload,
  password: string
): Promise<ColumnItem> {
  const data = await requestJson<{ column: ColumnItem }>(
    `/api/columns/${encodeURIComponent(currentSlug)}`,
    {
      method: 'PUT',
      headers: adminHeaders(password),
      body: JSON.stringify(payload),
    }
  );
  return data.column;
}

export async function deleteColumn(slug: string, password: string): Promise<void> {
  await requestJson<{ ok: boolean }>(`/api/columns/${encodeURIComponent(slug)}`, {
    method: 'DELETE',
    headers: adminHeaders(password, false),
  });
}

export async function fetchPortfolios(): Promise<PortfolioItem[]> {
  const data = await requestJson<{ portfolios: PortfolioItem[] }>('/api/portfolios');
  return data.portfolios || [];
}

export async function fetchAdminPortfolios(password: string): Promise<PortfolioItem[]> {
  const data = await requestJson<{ portfolios: PortfolioItem[] }>(
    '/api/portfolios?include_drafts=1',
    {
      headers: adminHeaders(password, false),
    }
  );
  return data.portfolios || [];
}

export async function fetchPortfolioBySlug(slug: string): Promise<PortfolioItem> {
  const data = await requestJson<{ portfolio: PortfolioItem }>(
    `/api/portfolios/${encodeURIComponent(slug)}`
  );
  return data.portfolio;
}

export async function createPortfolio(
  payload: PortfolioPayload,
  password: string
): Promise<PortfolioItem> {
  const data = await requestJson<{ portfolio: PortfolioItem }>('/api/portfolios', {
    method: 'POST',
    headers: adminHeaders(password),
    body: JSON.stringify(payload),
  });
  return data.portfolio;
}

export async function updatePortfolio(
  currentSlug: string,
  payload: PortfolioPayload,
  password: string
): Promise<PortfolioItem> {
  const data = await requestJson<{ portfolio: PortfolioItem }>(
    `/api/portfolios/${encodeURIComponent(currentSlug)}`,
    {
      method: 'PUT',
      headers: adminHeaders(password),
      body: JSON.stringify(payload),
    }
  );
  return data.portfolio;
}

export async function deletePortfolio(slug: string, password: string): Promise<void> {
  await requestJson<{ ok: boolean }>(`/api/portfolios/${encodeURIComponent(slug)}`, {
    method: 'DELETE',
    headers: adminHeaders(password, false),
  });
}
