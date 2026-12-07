import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bold,
  ChevronDown,
  Edit3,
  ExternalLink,
  FileText,
  FolderKanban,
  Heading2,
  Heading3,
  ImagePlus,
  Lock,
  LogOut,
  Minus,
  Palette,
  Plus,
  Quote,
  RotateCcw,
  Save,
  Send,
  Table,
  Trash2,
  Underline,
  Upload,
  X,
} from 'lucide-react';
import SEO from './SEO';
import {
  createColumn,
  createPortfolio,
  deleteColumn,
  deletePortfolio,
  fetchAdminColumns,
  fetchAdminPortfolios,
  updateColumn,
  updatePortfolio,
  uploadImage,
  verifyAdminPassword,
} from '../lib/api';
import {
  applyColorSpan,
  applyLinePrefix,
  DEFAULT_MARKDOWN_TABLE_TEMPLATE,
  EDITOR_COLOR_OPTIONS,
  insertMarkdownAtCursor,
  TextSelectionResult,
  wrapInlineFormat,
} from '../lib/editorFormatting';
import { optimizeImageFile } from '../lib/imageOptimizer';
import {
  ColumnItem,
  ContentStatus,
  FaqItem,
  PortfolioItem,
  createSlug,
  formatDisplayDate,
  parseFaqList,
  parseGalleryList,
} from '../types/content';

const ADMIN_SESSION_KEY = 'negen_admin_password';
const COLUMN_DRAFT_STORAGE_KEY = 'negen_admin_draft_column_v1';
const PORTFOLIO_DRAFT_STORAGE_KEY = 'negen_admin_draft_portfolio_v1';

type TabKey = 'columns' | 'portfolios';
type ContentTarget = 'column' | 'portfolio';
type UploadPhase = 'optimizing' | 'uploading';

function getAltFromFilename(filename: string): string {
  const normalized = filename.normalize('NFC').trim();
  const withoutExt = normalized.replace(/\.[^/.]+$/, '').trim();
  return withoutExt || '이미지 설명을 입력하세요';
}

interface ContentEditorFieldProps {
  label: string;
  placeholder: string;
  rows: number;
  value: string;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  uploading: boolean;
  uploadPhase: UploadPhase | null;
  disabledUpload: boolean;
  onChange: (nextValue: string) => void;
  onSelectionChange: (el: HTMLTextAreaElement) => void;
  onInsertImages: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

const TOOLBAR_BUTTON_CLASS =
  'inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold text-gray-700 hover:text-black hover:bg-gray-200/70 active:bg-gray-200 transition-colors cursor-pointer';

const ContentEditorField: React.FC<ContentEditorFieldProps> = ({
  label,
  placeholder,
  rows,
  value,
  textareaRef,
  uploading,
  uploadPhase,
  disabledUpload,
  onChange,
  onSelectionChange,
  onInsertImages,
}) => {
  const [colorMenuOpen, setColorMenuOpen] = useState(false);
  const colorPickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!colorMenuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        colorPickerRef.current &&
        !colorPickerRef.current.contains(event.target as Node)
      ) {
        setColorMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setColorMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [colorMenuOpen]);

  const applyTransform = (
    transform: (text: string, start: number, end: number) => TextSelectionResult
  ) => {
    const el = textareaRef.current;
    const currentText = el?.value ?? value;
    const start = el?.selectionStart ?? currentText.length;
    const end = el?.selectionEnd ?? currentText.length;
    const result = transform(currentText, start, end);

    onChange(result.nextText);
    requestAnimationFrame(() => {
      if (el) {
        el.focus();
        el.setSelectionRange(result.selectionStart, result.selectionEnd);
        onSelectionChange(el);
      }
    });
  };

  const applyBlockInsertion = (snippet: string) => {
    applyTransform((text, start, end) => {
      const { nextText, nextCursor } = insertMarkdownAtCursor(text, snippet, start, end);
      return { nextText, selectionStart: nextCursor, selectionEnd: nextCursor };
    });
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
        <label className="block text-xs font-bold text-gray-600">{label}</label>
        <span className="text-[11px] text-gray-400">
          마크다운 및 HTML(`&lt;table&gt;`, `&lt;u&gt;`, `&lt;span&gt;`) 직접 입력 가능
        </span>
      </div>
      <div className="rounded-xl border border-gray-200 focus-within:border-black transition-colors bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 bg-gray-50 border-b border-gray-200 rounded-t-xl">
          <div className="flex flex-wrap items-center gap-0.5">
            <button
              type="button"
              title="H2 소제목 (## )"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() =>
                applyTransform((text, start, end) =>
                  applyLinePrefix(text, start, end, '## ')
                )
              }
              className={TOOLBAR_BUTTON_CLASS}
            >
              <Heading2 className="w-3.5 h-3.5" />
              <span>H2</span>
            </button>
            <button
              type="button"
              title="H3 소제목 (### )"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() =>
                applyTransform((text, start, end) =>
                  applyLinePrefix(text, start, end, '### ')
                )
              }
              className={TOOLBAR_BUTTON_CLASS}
            >
              <Heading3 className="w-3.5 h-3.5" />
              <span>H3</span>
            </button>

            <span className="mx-1 h-4 w-px bg-gray-200" aria-hidden="true" />

            <button
              type="button"
              title="굵게 (**텍스트**)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() =>
                applyTransform((text, start, end) =>
                  wrapInlineFormat(text, start, end, '**', '**', '굵은 텍스트')
                )
              }
              className={TOOLBAR_BUTTON_CLASS}
            >
              <Bold className="w-3.5 h-3.5" />
              <span>굵게</span>
            </button>
            <button
              type="button"
              title="밑줄 (<u>텍스트</u>)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() =>
                applyTransform((text, start, end) =>
                  wrapInlineFormat(text, start, end, '<u>', '</u>', '밑줄 텍스트')
                )
              }
              className={TOOLBAR_BUTTON_CLASS}
            >
              <Underline className="w-3.5 h-3.5" />
              <span>밑줄</span>
            </button>

            <div className="relative" ref={colorPickerRef}>
              <button
                type="button"
                title="글자색 선택"
                aria-expanded={colorMenuOpen}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setColorMenuOpen((prev) => !prev)}
                className={TOOLBAR_BUTTON_CLASS}
              >
                <Palette className="w-3.5 h-3.5" />
                <span>글자색</span>
                <ChevronDown className="w-3 h-3 text-gray-500" />
              </button>
              {colorMenuOpen && (
                <div className="absolute left-0 top-full mt-1.5 z-30 w-40 rounded-xl border border-gray-200 bg-white p-1.5 shadow-lg">
                  {EDITOR_COLOR_OPTIONS.map((option) => (
                    <button
                      key={option.hex}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        applyTransform((text, start, end) =>
                          applyColorSpan(text, start, end, option.hex)
                        );
                        setColorMenuOpen(false);
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-gray-700 hover:bg-gray-100 hover:text-black transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className={`w-3 h-3 rounded-full border border-black/10 ${option.swatchClass}`}
                        />
                        {option.label}
                      </span>
                      <span className="text-[10px] text-gray-400 font-mono">
                        {option.hex}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <span className="mx-1 h-4 w-px bg-gray-200" aria-hidden="true" />

            <button
              type="button"
              title="3행 3열 표 삽입"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyBlockInsertion(DEFAULT_MARKDOWN_TABLE_TEMPLATE)}
              className={TOOLBAR_BUTTON_CLASS}
            >
              <Table className="w-3.5 h-3.5" />
              <span>표 삽입</span>
            </button>
            <button
              type="button"
              title="인용문 (> 인용문)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() =>
                applyTransform((text, start, end) =>
                  applyLinePrefix(text, start, end, '> ', '인용문')
                )
              }
              className={TOOLBAR_BUTTON_CLASS}
            >
              <Quote className="w-3.5 h-3.5" />
              <span>인용문</span>
            </button>
            <button
              type="button"
              title="구분선 (---)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyBlockInsertion('---')}
              className={TOOLBAR_BUTTON_CLASS}
            >
              <Minus className="w-3.5 h-3.5" />
              <span>구분선</span>
            </button>
          </div>

          <label
            className={`ml-auto px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors shrink-0 ${
              disabledUpload
                ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                : 'bg-gray-900 text-white hover:bg-black cursor-pointer'
            }`}
          >
            <ImagePlus className="w-3.5 h-3.5" />
            {uploading
              ? uploadPhase === 'optimizing'
                ? '이미지 최적화 중...'
                : '업로드 중...'
              : '본문 이미지 삽입'}
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              disabled={disabledUpload}
              onChange={onInsertImages}
            />
          </label>
        </div>
        <textarea
          ref={textareaRef}
          required
          rows={rows}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            onSelectionChange(e.currentTarget);
          }}
          onSelect={(e) => onSelectionChange(e.currentTarget)}
          onClick={(e) => onSelectionChange(e.currentTarget)}
          onKeyUp={(e) => onSelectionChange(e.currentTarget)}
          onBlur={(e) => onSelectionChange(e.currentTarget)}
          placeholder={placeholder}
          className="w-full px-4 py-3 text-sm focus:outline-none leading-relaxed block resize-y rounded-b-xl"
        />
      </div>
    </div>
  );
};

interface ColumnFormState {
  editingSlug: string | null;
  editingStatus: ContentStatus | null;
  title: string;
  slug: string;
  slugTouched: boolean;
  category: string;
  author: string;
  excerpt: string;
  content: string;
  image_url: string;
  faqs: FaqItem[];
}

interface PortfolioFormState {
  editingSlug: string | null;
  editingStatus: ContentStatus | null;
  title: string;
  slug: string;
  slugTouched: boolean;
  category: string;
  client_name: string;
  project_url: string;
  summary: string;
  content: string;
  thumbnail_url: string;
  gallery_urls: string[];
}

interface ColumnLocalDraft {
  title: string;
  slug: string;
  slugTouched: boolean;
  category: string;
  author: string;
  excerpt: string;
  content: string;
  image_url: string;
  faqs: FaqItem[];
  savedAt: string;
}

interface PortfolioLocalDraft {
  title: string;
  slug: string;
  slugTouched: boolean;
  category: string;
  client_name: string;
  project_url: string;
  summary: string;
  content: string;
  thumbnail_url: string;
  gallery_urls: string[];
  savedAt: string;
}

const initialColumnForm = (): ColumnFormState => ({
  editingSlug: null,
  editingStatus: null,
  title: '',
  slug: '',
  slugTouched: false,
  category: '마케팅 전략',
  author: 'NeGen',
  excerpt: '',
  content: '',
  image_url: '',
  faqs: [],
});

const initialPortfolioForm = (): PortfolioFormState => ({
  editingSlug: null,
  editingStatus: null,
  title: '',
  slug: '',
  slugTouched: false,
  category: 'Website',
  client_name: '',
  project_url: '',
  summary: '',
  content: '',
  thumbnail_url: '',
  gallery_urls: [],
});

function hasColumnDraftContent(
  draft: Pick<
    ColumnFormState,
    'title' | 'slug' | 'excerpt' | 'content' | 'image_url' | 'faqs'
  >
): boolean {
  return Boolean(
    draft.title.trim() ||
      draft.slug.trim() ||
      draft.excerpt.trim() ||
      draft.content.trim() ||
      draft.image_url.trim() ||
      draft.faqs.some((faq) => faq.question.trim() || faq.answer.trim())
  );
}

function hasPortfolioDraftContent(
  draft: Pick<
    PortfolioFormState,
    | 'title'
    | 'slug'
    | 'client_name'
    | 'project_url'
    | 'summary'
    | 'content'
    | 'thumbnail_url'
    | 'gallery_urls'
  >
): boolean {
  return Boolean(
    draft.title.trim() ||
      draft.slug.trim() ||
      draft.client_name.trim() ||
      draft.project_url.trim() ||
      draft.summary.trim() ||
      draft.content.trim() ||
      draft.thumbnail_url.trim() ||
      draft.gallery_urls.some((url) => url.trim().length > 0)
  );
}

function readLocalDraft<T>(key: string, validator: (value: T) => boolean): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as T;
    if (!parsed || typeof parsed !== 'object' || !validator(parsed)) {
      localStorage.removeItem(key);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeLocalDraft<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

function removeLocalDraft(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

function formatAutoSaveTime(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

const AdminPage = () => {
  const [adminPassword, setAdminPassword] = useState<string>(() => {
    return sessionStorage.getItem(ADMIN_SESSION_KEY) || '';
  });
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [loginInput, setLoginInput] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [authChecking, setAuthChecking] = useState(false);

  const [activeTab, setActiveTab] = useState<TabKey>('columns');
  const [columns, setColumns] = useState<ColumnItem[]>([]);
  const [portfolios, setPortfolios] = useState<PortfolioItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  const [columnForm, setColumnForm] = useState<ColumnFormState>(initialColumnForm);
  const [portfolioForm, setPortfolioForm] = useState<PortfolioFormState>(initialPortfolioForm);
  const [galleryUrlDraft, setGalleryUrlDraft] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submittingAction, setSubmittingAction] = useState<ContentStatus | null>(null);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [uploadPhase, setUploadPhase] = useState<UploadPhase | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const [pendingColumnDraft, setPendingColumnDraft] = useState<ColumnLocalDraft | null>(() =>
    readLocalDraft<ColumnLocalDraft>(COLUMN_DRAFT_STORAGE_KEY, hasColumnDraftContent)
  );
  const [pendingPortfolioDraft, setPendingPortfolioDraft] = useState<PortfolioLocalDraft | null>(
    () => readLocalDraft<PortfolioLocalDraft>(PORTFOLIO_DRAFT_STORAGE_KEY, hasPortfolioDraftContent)
  );
  const [columnAutoSavedAt, setColumnAutoSavedAt] = useState<string | null>(null);
  const [portfolioAutoSavedAt, setPortfolioAutoSavedAt] = useState<string | null>(null);

  const columnDraftDirtyRef = useRef(false);
  const portfolioDraftDirtyRef = useRef(false);

  const columnContentRef = useRef<HTMLTextAreaElement | null>(null);
  const portfolioContentRef = useRef<HTMLTextAreaElement | null>(null);
  const selectionByTargetRef = useRef<
    Record<ContentTarget, { start: number; end: number } | null>
  >({
    column: null,
    portfolio: null,
  });

  const recordSelection = useCallback((target: ContentTarget, el: HTMLTextAreaElement) => {
    selectionByTargetRef.current[target] = {
      start: el.selectionStart ?? el.value.length,
      end: el.selectionEnd ?? el.value.length,
    };
  }, []);

  const loadAll = useCallback(
    async (passwordOverride?: string) => {
      const passwordToUse = passwordOverride ?? adminPassword;
      if (!passwordToUse) return;
      setLoadingList(true);
      try {
        const [cols, ports] = await Promise.all([
          fetchAdminColumns(passwordToUse),
          fetchAdminPortfolios(passwordToUse),
        ]);
        setColumns(cols);
        setPortfolios(ports);
      } catch (err) {
        setNotice({
          type: 'error',
          message: err instanceof Error ? err.message : '데이터를 불러오지 못했습니다.',
        });
      } finally {
        setLoadingList(false);
      }
    },
    [adminPassword]
  );

  useEffect(() => {
    if (!adminPassword) return;
    let cancelled = false;
    setAuthChecking(true);
    verifyAdminPassword(adminPassword)
      .then((ok) => {
        if (!cancelled && ok) {
          setIsAuthenticated(true);
          loadAll(adminPassword);
        }
      })
      .catch(() => {
        if (!cancelled) {
          sessionStorage.removeItem(ADMIN_SESSION_KEY);
          setAdminPassword('');
          setIsAuthenticated(false);
        }
      })
      .finally(() => {
        if (!cancelled) setAuthChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [adminPassword, loadAll]);

  // 새 칼럼 작성 중 실시간 localStorage 자동 백업
  useEffect(() => {
    if (columnForm.editingSlug !== null) return;

    if (hasColumnDraftContent(columnForm)) {
      columnDraftDirtyRef.current = true;
      const nowIso = new Date().toISOString();
      const backup: ColumnLocalDraft = {
        title: columnForm.title,
        slug: columnForm.slug,
        slugTouched: columnForm.slugTouched,
        category: columnForm.category,
        author: columnForm.author,
        excerpt: columnForm.excerpt,
        content: columnForm.content,
        image_url: columnForm.image_url,
        faqs: columnForm.faqs,
        savedAt: nowIso,
      };
      writeLocalDraft(COLUMN_DRAFT_STORAGE_KEY, backup);
      setColumnAutoSavedAt(formatAutoSaveTime(nowIso));
      setPendingColumnDraft(null);
    } else if (columnDraftDirtyRef.current) {
      removeLocalDraft(COLUMN_DRAFT_STORAGE_KEY);
      setColumnAutoSavedAt(null);
    }
  }, [columnForm]);

  // 새 포트폴리오 작성 중 실시간 localStorage 자동 백업
  useEffect(() => {
    if (portfolioForm.editingSlug !== null) return;

    if (hasPortfolioDraftContent(portfolioForm)) {
      portfolioDraftDirtyRef.current = true;
      const nowIso = new Date().toISOString();
      const backup: PortfolioLocalDraft = {
        title: portfolioForm.title,
        slug: portfolioForm.slug,
        slugTouched: portfolioForm.slugTouched,
        category: portfolioForm.category,
        client_name: portfolioForm.client_name,
        project_url: portfolioForm.project_url,
        summary: portfolioForm.summary,
        content: portfolioForm.content,
        thumbnail_url: portfolioForm.thumbnail_url,
        gallery_urls: portfolioForm.gallery_urls,
        savedAt: nowIso,
      };
      writeLocalDraft(PORTFOLIO_DRAFT_STORAGE_KEY, backup);
      setPortfolioAutoSavedAt(formatAutoSaveTime(nowIso));
      setPendingPortfolioDraft(null);
    } else if (portfolioDraftDirtyRef.current) {
      removeLocalDraft(PORTFOLIO_DRAFT_STORAGE_KEY);
      setPortfolioAutoSavedAt(null);
    }
  }, [portfolioForm]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    const trimmed = loginInput.trim();
    if (!trimmed) {
      setLoginError('비밀번호를 입력해 주세요.');
      return;
    }

    setAuthChecking(true);
    try {
      const ok = await verifyAdminPassword(trimmed);
      if (ok) {
        sessionStorage.setItem(ADMIN_SESSION_KEY, trimmed);
        setAdminPassword(trimmed);
        setIsAuthenticated(true);
        setLoginInput('');
      }
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : '인증에 실패했습니다.');
    } finally {
      setAuthChecking(false);
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem(ADMIN_SESSION_KEY);
    setAdminPassword('');
    setIsAuthenticated(false);
    setNotice(null);
  };

  const getUploadButtonLabel = (fieldKey: string, idleLabel: string): string => {
    if (uploadingField !== fieldKey) return idleLabel;
    return uploadPhase === 'optimizing' ? '이미지 최적화 중...' : '업로드 중...';
  };

  const optimizeAndUploadFiles = async (
    fieldKey: string,
    files: File[]
  ): Promise<{ url: string; originalName: string }[]> => {
    setUploadingField(fieldKey);
    setUploadPhase('optimizing');
    const optimizedFiles: { file: File; originalName: string }[] = [];
    for (const file of files) {
      const optimized = await optimizeImageFile(file);
      optimizedFiles.push({ file: optimized, originalName: file.name });
    }

    setUploadPhase('uploading');
    const results: { url: string; originalName: string }[] = [];
    for (const item of optimizedFiles) {
      const url = await uploadImage(item.file, adminPassword);
      results.push({ url, originalName: item.originalName });
    }
    return results;
  };

  const handleColumnFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setNotice(null);
    try {
      const [{ url }] = await optimizeAndUploadFiles('column-image', [file]);
      setColumnForm((prev) => ({ ...prev, image_url: url }));
      setNotice({ type: 'success', message: '대표 이미지가 R2에 업로드되었습니다.' });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : '이미지 업로드에 실패했습니다.',
      });
    } finally {
      setUploadingField(null);
      setUploadPhase(null);
    }
  };

  const handlePortfolioThumbnailUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setNotice(null);
    try {
      const [{ url }] = await optimizeAndUploadFiles('portfolio-thumb', [file]);
      setPortfolioForm((prev) => ({ ...prev, thumbnail_url: url }));
      setNotice({ type: 'success', message: '썸네일 이미지가 R2에 업로드되었습니다.' });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : '썸네일 업로드에 실패했습니다.',
      });
    } finally {
      setUploadingField(null);
      setUploadPhase(null);
    }
  };

  const handlePortfolioGalleryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files: File[] = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    setNotice(null);
    try {
      const uploaded = await optimizeAndUploadFiles('portfolio-gallery', files);
      const uploadedUrls = uploaded.map((item) => item.url);
      setPortfolioForm((prev) => ({
        ...prev,
        gallery_urls: [...prev.gallery_urls, ...uploadedUrls],
      }));
      setNotice({
        type: 'success',
        message: `갤러리 이미지 ${uploadedUrls.length}건이 업로드되었습니다.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : '갤러리 업로드에 실패했습니다.',
      });
    } finally {
      setUploadingField(null);
      setUploadPhase(null);
    }
  };

  const handleContentImageUpload = async (
    target: ContentTarget,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files: File[] = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    const fieldKey = `${target}-content-image`;
    const textareaEl =
      target === 'column' ? columnContentRef.current : portfolioContentRef.current;
    const savedSelection = selectionByTargetRef.current[target];

    setNotice(null);

    try {
      const uploaded = await optimizeAndUploadFiles(fieldKey, files);
      const markdownSnippets = uploaded.map(({ url, originalName }) => {
        const alt = getAltFromFilename(originalName);
        return `![${alt}](${url})`;
      });

      const combinedSnippet = markdownSnippets.join('\n\n');
      const currentValue =
        textareaEl?.value ?? (target === 'column' ? columnForm.content : portfolioForm.content);
      const start = savedSelection?.start ?? currentValue.length;
      const end = savedSelection?.end ?? currentValue.length;
      const { nextCursor } = insertMarkdownAtCursor(currentValue, combinedSnippet, start, end);

      if (target === 'column') {
        setColumnForm((prev) => ({
          ...prev,
          content: insertMarkdownAtCursor(prev.content, combinedSnippet, start, end).nextText,
        }));
      } else {
        setPortfolioForm((prev) => ({
          ...prev,
          content: insertMarkdownAtCursor(prev.content, combinedSnippet, start, end).nextText,
        }));
      }

      selectionByTargetRef.current[target] = { start: nextCursor, end: nextCursor };
      requestAnimationFrame(() => {
        if (textareaEl) {
          textareaEl.focus();
          textareaEl.setSelectionRange(nextCursor, nextCursor);
        }
      });

      setNotice({
        type: 'success',
        message: `본문 이미지 ${markdownSnippets.length}건이 업로드 및 삽입되었습니다.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : '본문 이미지 업로드에 실패했습니다.',
      });
    } finally {
      setUploadingField(null);
      setUploadPhase(null);
    }
  };

  const clearColumnLocalBackup = useCallback(() => {
    removeLocalDraft(COLUMN_DRAFT_STORAGE_KEY);
    columnDraftDirtyRef.current = false;
    setColumnAutoSavedAt(null);
    setPendingColumnDraft(null);
  }, []);

  const clearPortfolioLocalBackup = useCallback(() => {
    removeLocalDraft(PORTFOLIO_DRAFT_STORAGE_KEY);
    portfolioDraftDirtyRef.current = false;
    setPortfolioAutoSavedAt(null);
    setPendingPortfolioDraft(null);
  }, []);

  const handleRestoreColumnDraft = () => {
    if (!pendingColumnDraft) return;
    columnDraftDirtyRef.current = true;
    setActiveTab('columns');
    setColumnForm({
      editingSlug: null,
      editingStatus: null,
      title: pendingColumnDraft.title || '',
      slug: pendingColumnDraft.slug || '',
      slugTouched: Boolean(pendingColumnDraft.slugTouched),
      category: pendingColumnDraft.category || '마케팅 전략',
      author: pendingColumnDraft.author || 'NeGen',
      excerpt: pendingColumnDraft.excerpt || '',
      content: pendingColumnDraft.content || '',
      image_url: pendingColumnDraft.image_url || '',
      faqs: Array.isArray(pendingColumnDraft.faqs) ? pendingColumnDraft.faqs : [],
    });
    setColumnAutoSavedAt(formatAutoSaveTime(pendingColumnDraft.savedAt) || null);
    setPendingColumnDraft(null);
    selectionByTargetRef.current.column = null;
    setNotice({ type: 'success', message: '작성 중이던 칼럼 임시저장 내용을 불러왔습니다.' });
  };

  const handleDiscardColumnDraft = () => {
    clearColumnLocalBackup();
    setNotice(null);
  };

  const handleRestorePortfolioDraft = () => {
    if (!pendingPortfolioDraft) return;
    portfolioDraftDirtyRef.current = true;
    setActiveTab('portfolios');
    setPortfolioForm({
      editingSlug: null,
      editingStatus: null,
      title: pendingPortfolioDraft.title || '',
      slug: pendingPortfolioDraft.slug || '',
      slugTouched: Boolean(pendingPortfolioDraft.slugTouched),
      category: pendingPortfolioDraft.category || 'Website',
      client_name: pendingPortfolioDraft.client_name || '',
      project_url: pendingPortfolioDraft.project_url || '',
      summary: pendingPortfolioDraft.summary || '',
      content: pendingPortfolioDraft.content || '',
      thumbnail_url: pendingPortfolioDraft.thumbnail_url || '',
      gallery_urls: Array.isArray(pendingPortfolioDraft.gallery_urls)
        ? pendingPortfolioDraft.gallery_urls
        : [],
    });
    setPortfolioAutoSavedAt(formatAutoSaveTime(pendingPortfolioDraft.savedAt) || null);
    setPendingPortfolioDraft(null);
    selectionByTargetRef.current.portfolio = null;
    setNotice({ type: 'success', message: '작성 중이던 포트폴리오 임시저장 내용을 불러왔습니다.' });
  };

  const handleDiscardPortfolioDraft = () => {
    clearPortfolioLocalBackup();
    setNotice(null);
  };

  const handleResetColumnForm = () => {
    clearColumnLocalBackup();
    setColumnForm(initialColumnForm());
    selectionByTargetRef.current.column = null;
  };

  const handleResetPortfolioForm = () => {
    clearPortfolioLocalBackup();
    setPortfolioForm(initialPortfolioForm());
    setGalleryUrlDraft('');
    selectionByTargetRef.current.portfolio = null;
  };

  const submitColumn = async (targetStatus: ContentStatus) => {
    const trimmedTitle = columnForm.title.trim();
    if (!trimmedTitle) {
      setNotice({
        type: 'error',
        message:
          targetStatus === 'draft'
            ? '임시저장을 위해 최소한 제목을 입력해 주세요.'
            : '제목을 입력해 주세요.',
      });
      return;
    }

    const generatedSlug = columnForm.slug.trim() || createSlug(trimmedTitle);
    const finalSlug =
      generatedSlug || (targetStatus === 'draft' ? `draft-${Date.now()}` : '');

    if (targetStatus === 'published') {
      if (
        !finalSlug ||
        !columnForm.category.trim() ||
        !columnForm.excerpt.trim() ||
        !columnForm.content.trim()
      ) {
        setNotice({
          type: 'error',
          message: '발행을 위해 제목, Slug, 카테고리, 요약, 본문을 모두 입력해 주세요.',
        });
        return;
      }
    }

    setSubmitting(true);
    setSubmittingAction(targetStatus);
    setNotice(null);

    try {
      const payload = {
        slug: finalSlug,
        title: trimmedTitle,
        excerpt: columnForm.excerpt.trim(),
        content: columnForm.content.trim(),
        category: columnForm.category.trim(),
        author: columnForm.author.trim() || 'NeGen',
        image_url: columnForm.image_url.trim() || null,
        faq_json: columnForm.faqs.filter((f) => f.question.trim() && f.answer.trim()),
        status: targetStatus,
      };

      const wasEditing = Boolean(columnForm.editingSlug);
      const wasDraft = columnForm.editingStatus === 'draft';

      if (columnForm.editingSlug) {
        await updateColumn(columnForm.editingSlug, payload, adminPassword);
      } else {
        await createColumn(payload, adminPassword);
      }

      if (!wasEditing) {
        clearColumnLocalBackup();
      }

      if (targetStatus === 'draft') {
        setNotice({
          type: 'success',
          message: '칼럼이 임시저장되었습니다. 외부 공개 페이지에는 노출되지 않습니다.',
        });
      } else if (wasEditing && !wasDraft) {
        setNotice({ type: 'success', message: '칼럼 수정 내용이 발행되었습니다.' });
      } else {
        setNotice({
          type: 'success',
          message: '칼럼이 발행되어 공개 페이지에 즉시 노출됩니다.',
        });
      }

      setColumnForm(initialColumnForm());
      selectionByTargetRef.current.column = null;
      await loadAll(adminPassword);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : '칼럼 저장에 실패했습니다.',
      });
    } finally {
      setSubmitting(false);
      setSubmittingAction(null);
    }
  };

  const handleColumnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitColumn('published');
  };

  const handleEditColumn = (item: ColumnItem) => {
    setColumnForm({
      editingSlug: item.slug,
      editingStatus: item.status === 'draft' ? 'draft' : 'published',
      title: item.title,
      slug: item.slug,
      slugTouched: true,
      category: item.category,
      author: item.author || 'NeGen',
      excerpt: item.excerpt,
      content: item.content,
      image_url: item.image_url || '',
      faqs: parseFaqList(item.faq_json),
    });
    selectionByTargetRef.current.column = null;
    setNotice(null);
  };

  const handleDeleteColumn = async (slug: string, title: string) => {
    if (!window.confirm(`"${title}" 칼럼을 삭제하시겠습니까?`)) return;
    setNotice(null);
    try {
      await deleteColumn(slug, adminPassword);
      if (columnForm.editingSlug === slug) {
        setColumnForm(initialColumnForm());
      }
      setNotice({ type: 'success', message: '칼럼이 삭제되었습니다.' });
      await loadAll(adminPassword);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : '칼럼 삭제에 실패했습니다.',
      });
    }
  };

  const submitPortfolio = async (targetStatus: ContentStatus) => {
    const trimmedTitle = portfolioForm.title.trim();
    if (!trimmedTitle) {
      setNotice({
        type: 'error',
        message:
          targetStatus === 'draft'
            ? '임시저장을 위해 최소한 프로젝트명을 입력해 주세요.'
            : '프로젝트명을 입력해 주세요.',
      });
      return;
    }

    const generatedSlug = portfolioForm.slug.trim() || createSlug(trimmedTitle);
    const finalSlug =
      generatedSlug || (targetStatus === 'draft' ? `draft-${Date.now()}` : '');

    if (targetStatus === 'published') {
      if (
        !finalSlug ||
        !portfolioForm.category.trim() ||
        !portfolioForm.summary.trim() ||
        !portfolioForm.content.trim()
      ) {
        setNotice({
          type: 'error',
          message: '발행을 위해 프로젝트명, Slug, 카테고리, 요약, 본문을 모두 입력해 주세요.',
        });
        return;
      }
    }

    setSubmitting(true);
    setSubmittingAction(targetStatus);
    setNotice(null);

    try {
      const payload = {
        slug: finalSlug,
        title: trimmedTitle,
        category: portfolioForm.category.trim(),
        client_name: portfolioForm.client_name.trim() || null,
        project_url: portfolioForm.project_url.trim() || null,
        summary: portfolioForm.summary.trim(),
        content: portfolioForm.content.trim(),
        thumbnail_url: portfolioForm.thumbnail_url.trim() || null,
        gallery_urls: portfolioForm.gallery_urls.filter((u) => u.trim().length > 0),
        status: targetStatus,
      };

      const wasEditing = Boolean(portfolioForm.editingSlug);
      const wasDraft = portfolioForm.editingStatus === 'draft';

      if (portfolioForm.editingSlug) {
        await updatePortfolio(portfolioForm.editingSlug, payload, adminPassword);
      } else {
        await createPortfolio(payload, adminPassword);
      }

      if (!wasEditing) {
        clearPortfolioLocalBackup();
      }

      if (targetStatus === 'draft') {
        setNotice({
          type: 'success',
          message: '포트폴리오가 임시저장되었습니다. 외부 공개 페이지에는 노출되지 않습니다.',
        });
      } else if (wasEditing && !wasDraft) {
        setNotice({ type: 'success', message: '포트폴리오 수정 내용이 발행되었습니다.' });
      } else {
        setNotice({
          type: 'success',
          message: '포트폴리오가 발행되어 공개 페이지에 즉시 노출됩니다.',
        });
      }

      setPortfolioForm(initialPortfolioForm());
      selectionByTargetRef.current.portfolio = null;
      setGalleryUrlDraft('');
      await loadAll(adminPassword);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : '포트폴리오 저장에 실패했습니다.',
      });
    } finally {
      setSubmitting(false);
      setSubmittingAction(null);
    }
  };

  const handlePortfolioSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitPortfolio('published');
  };

  const handleEditPortfolio = (item: PortfolioItem) => {
    setPortfolioForm({
      editingSlug: item.slug,
      editingStatus: item.status === 'draft' ? 'draft' : 'published',
      title: item.title,
      slug: item.slug,
      slugTouched: true,
      category: item.category,
      client_name: item.client_name || '',
      project_url: item.project_url || '',
      summary: item.summary,
      content: item.content,
      thumbnail_url: item.thumbnail_url || '',
      gallery_urls: parseGalleryList(item.gallery_urls),
    });
    selectionByTargetRef.current.portfolio = null;
    setNotice(null);
  };

  const handleDeletePortfolio = async (slug: string, title: string) => {
    if (!window.confirm(`"${title}" 포트폴리오를 삭제하시겠습니까?`)) return;
    setNotice(null);
    try {
      await deletePortfolio(slug, adminPassword);
      if (portfolioForm.editingSlug === slug) {
        setPortfolioForm(initialPortfolioForm());
      }
      setNotice({ type: 'success', message: '포트폴리오가 삭제되었습니다.' });
      await loadAll(adminPassword);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : '포트폴리오 삭제에 실패했습니다.',
      });
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-6 font-sans">
        <SEO title="관리자 로그인" noindex={true} />
        <div className="w-full max-w-md bg-white border border-gray-200 rounded-3xl p-10 shadow-xl space-y-8">
          <div className="space-y-2 text-center">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-black text-white flex items-center justify-center mb-4">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-black">NeGen Admin</h1>
            <p className="text-sm text-gray-500">
              관리자 비밀번호를 입력해 콘텐츠를 관리하세요.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">
                Admin Password
              </label>
              <input
                type="password"
                value={loginInput}
                onChange={(e) => setLoginInput(e.target.value)}
                placeholder="비밀번호 입력"
                autoFocus
                className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:border-black transition-colors text-sm"
              />
            </div>

            {loginError && (
              <p className="text-xs font-medium text-red-600 bg-red-50 px-3 py-2 rounded-lg">
                {loginError}
              </p>
            )}

            <button
              type="submit"
              disabled={authChecking}
              className="w-full py-3.5 bg-black text-white rounded-xl font-bold text-sm hover:bg-neutral-800 transition-colors disabled:opacity-50"
            >
              {authChecking ? '확인 중...' : '로그인'}
            </button>
          </form>

          <div className="text-center">
            <Link to="/" className="text-xs text-gray-400 hover:text-black transition-colors">
              홈페이지로 돌아가기
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 font-sans text-gray-900">
      <SEO title="관리자" noindex={true} />

      {/* Top Admin Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link to="/" className="text-xl font-bold tracking-tighter text-black">
              NeGen
            </Link>
            <span className="px-2.5 py-1 bg-black text-white text-[10px] font-bold rounded-full uppercase tracking-widest">
              Admin
            </span>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="px-4 py-2 text-xs font-bold text-gray-600 hover:text-black border border-gray-200 rounded-lg transition-colors flex items-center gap-1.5"
            >
              사이트 보기 <ExternalLink className="w-3.5 h-3.5" />
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="px-4 py-2 text-xs font-bold text-gray-600 hover:text-red-600 border border-gray-200 rounded-lg transition-colors flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              로그아웃
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-10 space-y-8">
        {/* Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="inline-flex bg-white p-1.5 rounded-2xl border border-gray-200 shadow-sm">
            <button
              type="button"
              onClick={() => {
                setActiveTab('columns');
                setNotice(null);
              }}
              className={`px-6 py-2.5 rounded-xl text-sm font-bold flex items-center gap-2 transition-all ${
                activeTab === 'columns'
                  ? 'bg-black text-white shadow-sm'
                  : 'text-gray-500 hover:text-black'
              }`}
            >
              <FileText className="w-4 h-4" />
              칼럼 관리 ({columns.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('portfolios');
                setNotice(null);
              }}
              className={`px-6 py-2.5 rounded-xl text-sm font-bold flex items-center gap-2 transition-all ${
                activeTab === 'portfolios'
                  ? 'bg-black text-white shadow-sm'
                  : 'text-gray-500 hover:text-black'
              }`}
            >
              <FolderKanban className="w-4 h-4" />
              포트폴리오 관리 ({portfolios.length})
            </button>
          </div>
        </div>

        {notice && (
          <div
            className={`px-5 py-3.5 rounded-xl text-sm font-medium border flex items-center justify-between ${
              notice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            <span>{notice.message}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="p-1 hover:opacity-70"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {(pendingColumnDraft || pendingPortfolioDraft) && (
          <div className="space-y-3">
            {pendingColumnDraft && (
              <div className="px-5 py-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 flex flex-wrap items-center justify-between gap-3 shadow-sm">
                <div className="flex items-center gap-2.5 text-sm">
                  <RotateCcw className="w-4 h-4 text-amber-600 shrink-0" />
                  <div>
                    <span className="font-bold">작성 중이던 임시저장 글이 있습니다.</span>
                    <span className="ml-2 text-xs text-amber-700 font-medium">
                      [칼럼{pendingColumnDraft.title ? ` · ${pendingColumnDraft.title}` : ''}]
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRestoreColumnDraft}
                    className="px-3.5 py-1.5 bg-amber-600 text-white rounded-lg text-xs font-bold hover:bg-amber-700 transition-colors"
                  >
                    불러오기
                  </button>
                  <button
                    type="button"
                    onClick={handleDiscardColumnDraft}
                    className="px-3.5 py-1.5 bg-white text-amber-900 border border-amber-300 rounded-lg text-xs font-bold hover:bg-amber-100 transition-colors"
                  >
                    삭제
                  </button>
                </div>
              </div>
            )}
            {pendingPortfolioDraft && (
              <div className="px-5 py-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 flex flex-wrap items-center justify-between gap-3 shadow-sm">
                <div className="flex items-center gap-2.5 text-sm">
                  <RotateCcw className="w-4 h-4 text-amber-600 shrink-0" />
                  <div>
                    <span className="font-bold">작성 중이던 임시저장 글이 있습니다.</span>
                    <span className="ml-2 text-xs text-amber-700 font-medium">
                      [포트폴리오
                      {pendingPortfolioDraft.title ? ` · ${pendingPortfolioDraft.title}` : ''}]
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRestorePortfolioDraft}
                    className="px-3.5 py-1.5 bg-amber-600 text-white rounded-lg text-xs font-bold hover:bg-amber-700 transition-colors"
                  >
                    불러오기
                  </button>
                  <button
                    type="button"
                    onClick={handleDiscardPortfolioDraft}
                    className="px-3.5 py-1.5 bg-white text-amber-900 border border-amber-300 rounded-lg text-xs font-bold hover:bg-amber-100 transition-colors"
                  >
                    삭제
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'columns' ? (
          <div className="grid lg:grid-cols-12 gap-8 items-start">
            {/* Column Form */}
            <section className="lg:col-span-7 bg-white rounded-3xl border border-gray-200 p-8 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-xl font-bold text-black">
                    {columnForm.editingSlug ? '칼럼 수정' : '새 칼럼 작성'}
                  </h2>
                  {columnForm.editingSlug && columnForm.editingStatus && (
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                        columnForm.editingStatus === 'draft'
                          ? 'bg-amber-100 text-amber-800 border-amber-200'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      {columnForm.editingStatus === 'draft' ? '임시저장' : '발행됨'}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {!columnForm.editingSlug && columnAutoSavedAt && (
                    <span className="text-[11px] text-gray-400 font-medium">
                      브라우저 자동 백업됨 · {columnAutoSavedAt}
                    </span>
                  )}
                  {columnForm.editingSlug && (
                    <button
                      type="button"
                      onClick={() => {
                        setColumnForm(initialColumnForm());
                        selectionByTargetRef.current.column = null;
                        setPendingColumnDraft(
                          readLocalDraft<ColumnLocalDraft>(
                            COLUMN_DRAFT_STORAGE_KEY,
                            hasColumnDraftContent
                          )
                        );
                      }}
                      className="text-xs font-bold text-gray-500 hover:text-black"
                    >
                      + 새 글 작성으로 전환
                    </button>
                  )}
                </div>
              </div>

              <form onSubmit={handleColumnSubmit} className="space-y-5">
                <div className="grid md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-600 mb-1.5">
                      제목 *
                    </label>
                    <input
                      type="text"
                      required
                      value={columnForm.title}
                      onChange={(e) => {
                        const title = e.target.value;
                        setColumnForm((prev) => ({
                          ...prev,
                          title,
                          slug: prev.slugTouched ? prev.slug : createSlug(title),
                        }));
                      }}
                      placeholder="예: 스마트 플레이스 상위 노출 전략"
                      className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-black"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-600 mb-1.5">
                      Slug (URL 경로) *
                    </label>
                    <input
                      type="text"
                      required
                      value={columnForm.slug}
                      onChange={(e) =>
                        setColumnForm((prev) => ({
                          ...prev,
                          slug: e.target.value,
                          slugTouched: true,
                        }))
                      }
                      placeholder="예: smart-place-strategy"
                      className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-black"
                    />
                  </div>
                </div>

                <div className="grid md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-600 mb-1.5">
                      카테고리 *
                    </label>
                    <input
                      type="text"
                      required
                      value={columnForm.category}
                      onChange={(e) =>
                        setColumnForm((prev) => ({ ...prev, category: e.target.value }))
                      }
                      placeholder="예: 마케팅 전략"
                      className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-black"
                    />
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {['마케팅 전략', '콘텐츠', '브랜딩', 'AEO/GEO'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() =>
                            setColumnForm((prev) => ({ ...prev, category: preset }))
                          }
                          className="px-2.5 py-1 text-[11px] font-medium bg-gray-100 hover:bg-gray-200 rounded-md text-gray-700"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-600 mb-1.5">
                      작성자
                    </label>
                    <input
                      type="text"
                      value={columnForm.author}
                      onChange={(e) =>
                        setColumnForm((prev) => ({ ...prev, author: e.target.value }))
                      }
                      placeholder="NeGen"
                      className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-black"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-600 mb-1.5">
                    요약 (Meta Description / Excerpt) *
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={columnForm.excerpt}
                    onChange={(e) =>
                      setColumnForm((prev) => ({ ...prev, excerpt: e.target.value }))
                    }
                    placeholder="검색엔진과 AI 요약에 노출될 핵심 요약문"
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-black"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-600 mb-1.5">
                    대표 이미지 URL (R2 업로드)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={columnForm.image_url}
                      onChange={(e) =>
                        setColumnForm((prev) => ({ ...prev, image_url: e.target.value }))
                      }
                      placeholder="파일 업로드 시 자동 입력됩니다"
                      className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-black"
                    />
                    <label
                      className={`px-4 py-2.5 bg-gray-900 text-white rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 shrink-0 ${
                        uploadingField !== null
                          ? 'opacity-60 cursor-not-allowed'
                          : 'cursor-pointer hover:bg-black'
                      }`}
                    >
                      <Upload className="w-4 h-4" />
                      {getUploadButtonLabel('column-image', '이미지 선택')}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploadingField !== null}
                        onChange={handleColumnFileUpload}
                      />
                    </label>
                  </div>
                  {columnForm.image_url && (
                    <div className="mt-3 relative w-48 aspect-[16/10] rounded-xl overflow-hidden border border-gray-200">
                      <img
                        src={columnForm.image_url}
                        alt="Preview"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                </div>

                <ContentEditorField
                  label="본문 *"
                  placeholder="칼럼 본문을 입력하세요."
                  rows={10}
                  value={columnForm.content}
                  textareaRef={columnContentRef}
                  uploading={uploadingField === 'column-content-image'}
                  uploadPhase={uploadPhase}
                  disabledUpload={uploadingField !== null}
                  onChange={(nextValue) =>
                    setColumnForm((prev) => ({ ...prev, content: nextValue }))
                  }
                  onSelectionChange={(el) => recordSelection('column', el)}
                  onInsertImages={(e) => handleContentImageUpload('column', e)}
                />

                {/* AEO FAQ Builder */}
                <div className="pt-4 border-t border-gray-100 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-black">
                        AEO 구조화 FAQ (FAQPage JSON-LD)
                      </h3>
                      <p className="text-xs text-gray-400">
                        질문과 답변 쌍을 추가하면 상세 페이지와 서버 HTML에 자동 반영됩니다.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setColumnForm((prev) => ({
                          ...prev,
                          faqs: [...prev.faqs, { question: '', answer: '' }],
                        }))
                      }
                      className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-xs font-bold rounded-lg flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> FAQ 추가
                    </button>
                  </div>

                  {columnForm.faqs.map((faq, idx) => (
                    <div
                      key={idx}
                      className="p-4 rounded-2xl bg-gray-50 border border-gray-200 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-gray-500">FAQ #{idx + 1}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setColumnForm((prev) => ({
                              ...prev,
                              faqs: prev.faqs.filter((_, i) => i !== idx),
                            }))
                          }
                          className="text-xs text-red-500 hover:text-red-700 flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> 삭제
                        </button>
                      </div>
                      <input
                        type="text"
                        value={faq.question}
                        onChange={(e) => {
                          const value = e.target.value;
                          setColumnForm((prev) => ({
                            ...prev,
                            faqs: prev.faqs.map((item, i) =>
                              i === idx ? { ...item, question: value } : item
                            ),
                          }));
                        }}
                        placeholder="질문을 입력하세요"
                        className="w-full px-3.5 py-2 bg-white rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-black"
                      />
                      <textarea
                        rows={2}
                        value={faq.answer}
                        onChange={(e) => {
                          const value = e.target.value;
                          setColumnForm((prev) => ({
                            ...prev,
                            faqs: prev.faqs.map((item, i) =>
                              i === idx ? { ...item, answer: value } : item
                            ),
                          }));
                        }}
                        placeholder="답변을 입력하세요"
                        className="w-full px-3.5 py-2 bg-white rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-black"
                      />
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => submitColumn('draft')}
                    className="px-5 py-3 bg-amber-50 text-amber-800 border border-amber-200 rounded-xl text-sm font-bold hover:bg-amber-100 transition-colors disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    <Save className="w-4 h-4" />
                    {submitting && submittingAction === 'draft' ? '임시저장 중...' : '임시저장'}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-6 py-3 bg-black text-white rounded-xl text-sm font-bold hover:bg-neutral-800 transition-colors disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    <Send className="w-4 h-4" />
                    {submitting && submittingAction === 'published' ? '발행 중...' : '발행하기'}
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleResetColumnForm}
                    className="px-5 py-3 bg-gray-100 text-gray-700 rounded-xl text-sm font-bold hover:bg-gray-200 transition-colors disabled:opacity-50"
                  >
                    초기화
                  </button>
                </div>
              </form>
            </section>

            {/* Column List */}
            <section className="lg:col-span-5 bg-white rounded-3xl border border-gray-200 p-8 shadow-sm space-y-5">
              <h2 className="text-xl font-bold text-black">등록된 칼럼</h2>
              {loadingList ? (
                <p className="text-sm text-gray-400">불러오는 중...</p>
              ) : columns.length === 0 ? (
                <p className="text-sm text-gray-400 py-8 text-center bg-gray-50 rounded-2xl">
                  아직 등록된 칼럼이 없습니다.
                </p>
              ) : (
                <div className="space-y-3">
                  {columns.map((item) => {
                    const isDraft = item.status === 'draft';
                    const isEditing = columnForm.editingSlug === item.slug;
                    return (
                      <div
                        key={item.id}
                        onClick={() => handleEditColumn(item)}
                        className={`p-4 rounded-2xl border transition-colors space-y-2 cursor-pointer ${
                          isEditing
                            ? 'border-black bg-gray-50/80'
                            : 'border-gray-200 hover:border-gray-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-gray-500">
                              <span
                                className={`px-2 py-0.5 rounded border ${
                                  isDraft
                                    ? 'bg-amber-100 text-amber-800 border-amber-200'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}
                              >
                                {isDraft ? '임시저장' : '발행됨'}
                              </span>
                              {item.category && (
                                <span className="px-2 py-0.5 bg-gray-100 rounded text-black">
                                  {item.category}
                                </span>
                              )}
                              <span>{item.author || 'NeGen'}</span>
                              <span>{formatDisplayDate(item.created_at)}</span>
                            </div>
                            <h3 className="font-bold text-black text-sm truncate">{item.title}</h3>
                            <p className="text-xs text-gray-400 truncate">/columns/{item.slug}</p>
                          </div>
                          <div
                            className="flex items-center gap-1.5 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {!isDraft && (
                              <Link
                                to={`/columns/${encodeURIComponent(item.slug)}`}
                                target="_blank"
                                className="p-2 text-gray-400 hover:text-black rounded-lg hover:bg-gray-100"
                                title="새 창으로 보기"
                              >
                                <ExternalLink className="w-4 h-4" />
                              </Link>
                            )}
                            <button
                              type="button"
                              onClick={() => handleEditColumn(item)}
                              className="p-2 text-gray-500 hover:text-black rounded-lg hover:bg-gray-100"
                              title="수정"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteColumn(item.slug, item.title)}
                              className="p-2 text-gray-400 hover:text-red-600 rounded-lg hover:bg-red-50"
                              title="삭제"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        ) : (
          <div className="grid lg:grid-cols-12 gap-8 items-start">
            {/* Portfolio Form */}
            <section className="lg:col-span-7 bg-white rounded-3xl border border-gray-200 p-8 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-xl font-bold text-black">
                    {portfolioForm.editingSlug ? '포트폴리오 수정' : '새 포트폴리오 등록'}
                  </h2>
                  {portfolioForm.editingSlug && portfolioForm.editingStatus && (
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                        portfolioForm.editingStatus === 'draft'
                          ? 'bg-amber-100 text-amber-800 border-amber-200'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      {portfolioForm.editingStatus === 'draft' ? '임시저장' : '발행됨'}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {!portfolioForm.editingSlug && portfolioAutoSavedAt && (
                    <span className="text-[11px] text-gray-400 font-medium">
                      브라우저 자동 백업됨 · {portfolioAutoSavedAt}
                    </span>
                  )}
                  {portfolioForm.editingSlug && (
                    <button
                      type="button"
                      onClick={() => {
                        setPortfolioForm(initialPortfolioForm());
                        selectionByTargetRef.current.portfolio = null;
                        setPendingPortfolioDraft(
                          readLocalDraft<PortfolioLocalDraft>(
                            PORTFOLIO_DRAFT_STORAGE_KEY,
                            hasPortfolioDraftContent
                          )
                        );
                      }}
                      className="text-xs font-bold text-gray-500 hover:text-black"
                    >
                      + 새 포트폴리오 등록으로 전환
                    </button>
                  )}
                </div>
              </div>

              <form onSubmit={handlePortfolioSubmit} className="space-y-5">
                <div className="grid md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-600 mb-1.5">
                      프로젝트명 *
                    </label>
                    <input
                      type="text"
                      required
                      value={portfolioForm.title}
                      onChange={(e) => {
                        const title = e.target.value;
                        setPortfolioForm((prev) => ({
                          ...prev,
                          title,
                          slug: prev.slugTouched ? prev.slug : createSlug(title),
                        }));
                      }}
                      placeholder="예: 하이엔드 브랜드 웹사이트 구축"
                      className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-black"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-600 mb-1.5">
                      Slug (URL 경로) *
                    </label>
                    <input
                      type="text"
                      required
                      value={portfolioForm.slug}
                      onChange={(e) =>
                        setPortfolioForm((prev) => ({
                          ...prev,
                          slug: e.target.value,
                          slugTouched: true,
                        }))
                      }
                      placeholder="예: brand-website-case"
                      className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-black"
                    />
                  </div>
                </div>

                <div className="grid md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-600 mb-1.5">
                      카테고리 *
                    </label>
                    <input
                      type="text"
                      required
                      value={portfolioForm.category}
                      onChange={(e) =>
                        setPortfolioForm((prev) => ({ ...prev, category: e.target.value }))
                      }
                      placeholder="예: Website"
                      className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-black"
                    />
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {['Brand Blog', 'Smart Place', 'Website', 'Logo/Design', 'Promotion'].map(
                        (preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() =>
                              setPortfolioForm((prev) => ({ ...prev, category: preset }))
                            }
                            className="px-2.5 py-1 text-[11px] font-medium bg-gray-100 hover:bg-gray-200 rounded-md text-gray-700"
                          >
                            {preset}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-600 mb-1.5">
                      클라이언트명
                    </label>
                    <input
                      type="text"
                      value={portfolioForm.client_name}
                      onChange={(e) =>
                        setPortfolioForm((prev) => ({ ...prev, client_name: e.target.value }))
                      }
                      placeholder="예: NeGen Client"
                      className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-black"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-600 mb-1.5">
                    프로젝트 URL (선택)
                  </label>
                  <input
                    type="url"
                    value={portfolioForm.project_url}
                    onChange={(e) =>
                      setPortfolioForm((prev) => ({ ...prev, project_url: e.target.value }))
                    }
                    placeholder="https://example.com"
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-black"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-600 mb-1.5">
                    요약 (Summary) *
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={portfolioForm.summary}
                    onChange={(e) =>
                      setPortfolioForm((prev) => ({ ...prev, summary: e.target.value }))
                    }
                    placeholder="프로젝트 핵심 성과 및 설명"
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-black"
                  />
                </div>

                <ContentEditorField
                  label="본문 (상세 설명) *"
                  placeholder="프로젝트 배경, 전략, 결과 등을 입력하세요."
                  rows={6}
                  value={portfolioForm.content}
                  textareaRef={portfolioContentRef}
                  uploading={uploadingField === 'portfolio-content-image'}
                  uploadPhase={uploadPhase}
                  disabledUpload={uploadingField !== null}
                  onChange={(nextValue) =>
                    setPortfolioForm((prev) => ({ ...prev, content: nextValue }))
                  }
                  onSelectionChange={(el) => recordSelection('portfolio', el)}
                  onInsertImages={(e) => handleContentImageUpload('portfolio', e)}
                />

                <div>
                  <label className="block text-xs font-bold text-gray-600 mb-1.5">
                    썸네일 이미지 (R2 업로드)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={portfolioForm.thumbnail_url}
                      onChange={(e) =>
                        setPortfolioForm((prev) => ({ ...prev, thumbnail_url: e.target.value }))
                      }
                      placeholder="파일 업로드 시 자동 입력됩니다"
                      className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-black"
                    />
                    <label
                      className={`px-4 py-2.5 bg-gray-900 text-white rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 shrink-0 ${
                        uploadingField !== null
                          ? 'opacity-60 cursor-not-allowed'
                          : 'cursor-pointer hover:bg-black'
                      }`}
                    >
                      <Upload className="w-4 h-4" />
                      {getUploadButtonLabel('portfolio-thumb', '썸네일 선택')}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploadingField !== null}
                        onChange={handlePortfolioThumbnailUpload}
                      />
                    </label>
                  </div>
                  {portfolioForm.thumbnail_url && (
                    <div className="mt-3 w-48 aspect-[4/3] rounded-xl overflow-hidden border border-gray-200">
                      <img
                        src={portfolioForm.thumbnail_url}
                        alt="Thumbnail Preview"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                </div>

                {/* Gallery Images */}
                <div className="pt-4 border-t border-gray-100 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-gray-600">
                      갤러리 이미지 목록
                    </label>
                    <label
                      className={`px-3.5 py-2 bg-gray-100 text-black rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 ${
                        uploadingField !== null
                          ? 'opacity-60 cursor-not-allowed'
                          : 'hover:bg-gray-200 cursor-pointer'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {getUploadButtonLabel('portfolio-gallery', '다중 이미지 업로드')}
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        disabled={uploadingField !== null}
                        onChange={handlePortfolioGalleryUpload}
                      />
                    </label>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={galleryUrlDraft}
                      onChange={(e) => setGalleryUrlDraft(e.target.value)}
                      placeholder="이미지 URL 직접 추가"
                      className="flex-1 px-3.5 py-2 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-black"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const trimmed = galleryUrlDraft.trim();
                        if (!trimmed) return;
                        setPortfolioForm((prev) => ({
                          ...prev,
                          gallery_urls: [...prev.gallery_urls, trimmed],
                        }));
                        setGalleryUrlDraft('');
                      }}
                      className="px-4 py-2 bg-gray-100 hover:bg-gray-200 rounded-xl text-xs font-bold"
                    >
                      추가
                    </button>
                  </div>

                  {portfolioForm.gallery_urls.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
                      {portfolioForm.gallery_urls.map((url, idx) => (
                        <div
                          key={idx}
                          className="relative group rounded-xl overflow-hidden border border-gray-200 aspect-[4/3] bg-gray-50"
                        >
                          <img src={url} alt={`Gallery ${idx + 1}`} className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() =>
                              setPortfolioForm((prev) => ({
                                ...prev,
                                gallery_urls: prev.gallery_urls.filter((_, i) => i !== idx),
                              }))
                            }
                            className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-red-600 transition-colors"
                            title="제거"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => submitPortfolio('draft')}
                    className="px-5 py-3 bg-amber-50 text-amber-800 border border-amber-200 rounded-xl text-sm font-bold hover:bg-amber-100 transition-colors disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    <Save className="w-4 h-4" />
                    {submitting && submittingAction === 'draft' ? '임시저장 중...' : '임시저장'}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-6 py-3 bg-black text-white rounded-xl text-sm font-bold hover:bg-neutral-800 transition-colors disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    <Send className="w-4 h-4" />
                    {submitting && submittingAction === 'published' ? '발행 중...' : '발행하기'}
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleResetPortfolioForm}
                    className="px-5 py-3 bg-gray-100 text-gray-700 rounded-xl text-sm font-bold hover:bg-gray-200 transition-colors disabled:opacity-50"
                  >
                    초기화
                  </button>
                </div>
              </form>
            </section>

            {/* Portfolio List */}
            <section className="lg:col-span-5 bg-white rounded-3xl border border-gray-200 p-8 shadow-sm space-y-5">
              <h2 className="text-xl font-bold text-black">등록된 포트폴리오</h2>
              {loadingList ? (
                <p className="text-sm text-gray-400">불러오는 중...</p>
              ) : portfolios.length === 0 ? (
                <p className="text-sm text-gray-400 py-8 text-center bg-gray-50 rounded-2xl">
                  아직 등록된 포트폴리오가 없습니다.
                </p>
              ) : (
                <div className="space-y-3">
                  {portfolios.map((item) => {
                    const isDraft = item.status === 'draft';
                    const isEditing = portfolioForm.editingSlug === item.slug;
                    return (
                      <div
                        key={item.id}
                        onClick={() => handleEditPortfolio(item)}
                        className={`p-4 rounded-2xl border transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                          isEditing
                            ? 'border-black bg-gray-50/80'
                            : 'border-gray-200 hover:border-gray-300'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {item.thumbnail_url && (
                            <img
                              src={item.thumbnail_url}
                              alt={item.title}
                              className="w-12 h-12 rounded-xl object-cover shrink-0 bg-gray-100"
                            />
                          )}
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-gray-500">
                              <span
                                className={`px-2 py-0.5 rounded border ${
                                  isDraft
                                    ? 'bg-amber-100 text-amber-800 border-amber-200'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}
                              >
                                {isDraft ? '임시저장' : '발행됨'}
                              </span>
                              {item.category && (
                                <span className="px-2 py-0.5 bg-gray-100 rounded text-black">
                                  {item.category}
                                </span>
                              )}
                              {item.client_name && <span>{item.client_name}</span>}
                            </div>
                            <h3 className="font-bold text-black text-sm truncate">{item.title}</h3>
                            <p className="text-xs text-gray-400 truncate">
                              /portfolio/{item.slug}
                            </p>
                          </div>
                        </div>
                        <div
                          className="flex items-center gap-1.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {!isDraft && (
                            <Link
                              to={`/portfolio/${encodeURIComponent(item.slug)}`}
                              target="_blank"
                              className="p-2 text-gray-400 hover:text-black rounded-lg hover:bg-gray-100"
                              title="새 창으로 보기"
                            >
                              <ExternalLink className="w-4 h-4" />
                            </Link>
                          )}
                          <button
                            type="button"
                            onClick={() => handleEditPortfolio(item)}
                            className="p-2 text-gray-500 hover:text-black rounded-lg hover:bg-gray-100"
                            title="수정"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePortfolio(item.slug, item.title)}
                            className="p-2 text-gray-400 hover:text-red-600 rounded-lg hover:bg-red-50"
                            title="삭제"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
};

export default AdminPage;
