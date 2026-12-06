export interface FaqItem {
  question: string;
  answer: string;
}

export type ContentStatus = 'published' | 'draft';

export interface ColumnItem {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  category: string;
  author: string;
  image_url: string | null;
  faq_json: string | null;
  status?: ContentStatus;
  created_at: string;
  updated_at: string;
}

export interface PortfolioItem {
  id: number;
  slug: string;
  title: string;
  category: string;
  client_name: string | null;
  summary: string;
  content: string;
  thumbnail_url: string | null;
  gallery_urls: string | null;
  project_url: string | null;
  status?: ContentStatus;
  created_at: string;
}

export function parseFaqList(raw?: string | null): FaqItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is FaqItem =>
        Boolean(item) &&
        typeof item.question === 'string' &&
        typeof item.answer === 'string' &&
        item.question.trim().length > 0 &&
        item.answer.trim().length > 0
    );
  } catch {
    return [];
  }
}

export function parseGalleryList(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((url): url is string => typeof url === 'string' && url.trim().length > 0);
  } catch {
    return [];
  }
}

export function formatDisplayDate(raw?: string | null): string {
  if (!raw) return '';
  const match = raw.match(/^(\d{4})[-.](\d{2})[-.](\d{2})/);
  if (match) {
    return `${match[1]}.${match[2]}.${match[3]}`;
  }
  return raw;
}

export function toIsoDateTime(raw?: string | null): string {
  if (!raw) return new Date().toISOString();
  const normalized = raw.includes('T') ? raw : raw.replace(' ', 'T');
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? raw : parsed.toISOString();
}

export function createSlug(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9가-힣_-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}
