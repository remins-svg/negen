import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Edit3,
  ExternalLink,
  FileText,
  FolderKanban,
  ImagePlus,
  Lock,
  LogOut,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import SEO from './SEO';
import {
  createColumn,
  createPortfolio,
  deleteColumn,
  deletePortfolio,
  fetchColumns,
  fetchPortfolios,
  updateColumn,
  updatePortfolio,
  uploadImage,
  verifyAdminPassword,
} from '../lib/api';
import {
  ColumnItem,
  FaqItem,
  PortfolioItem,
  createSlug,
  formatDisplayDate,
  parseFaqList,
  parseGalleryList,
} from '../types/content';

const ADMIN_SESSION_KEY = 'negen_admin_password';

type TabKey = 'columns' | 'portfolios';
type ContentTarget = 'column' | 'portfolio';

function getAltFromFilename(filename: string): string {
  const normalized = filename.normalize('NFC').trim();
  const withoutExt = normalized.replace(/\.[^/.]+$/, '').trim();
  return withoutExt || '이미지 설명을 입력하세요';
}

function insertMarkdownAtCursor(
  currentText: string,
  snippet: string,
  start: number,
  end: number
): { nextText: string; nextCursor: number } {
  const safeStart = Math.max(0, Math.min(start, currentText.length));
  const safeEnd = Math.max(safeStart, Math.min(end, currentText.length));
  const before = currentText.slice(0, safeStart);
  const after = currentText.slice(safeEnd);

  const leadingBreak =
    before.length === 0
      ? ''
      : before.endsWith('\n\n')
        ? ''
        : before.endsWith('\n')
          ? '\n'
          : '\n\n';

  const trailingBreak =
    after.length === 0
      ? ''
      : after.startsWith('\n\n')
        ? ''
        : after.startsWith('\n')
          ? '\n'
          : '\n\n';

  const inserted = `${leadingBreak}${snippet}${trailingBreak}`;
  const nextText = `${before}${inserted}${after}`;
  const nextCursor = before.length + leadingBreak.length + snippet.length;
  return { nextText, nextCursor };
}

interface ContentEditorFieldProps {
  label: string;
  placeholder: string;
  rows: number;
  value: string;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  uploading: boolean;
  disabledUpload: boolean;
  onChange: (nextValue: string) => void;
  onSelectionChange: (el: HTMLTextAreaElement) => void;
  onInsertImages: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

const ContentEditorField: React.FC<ContentEditorFieldProps> = ({
  label,
  placeholder,
  rows,
  value,
  textareaRef,
  uploading,
  disabledUpload,
  onChange,
  onSelectionChange,
  onInsertImages,
}) => (
  <div>
    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
      <label className="block text-xs font-bold text-gray-600">{label}</label>
      <span className="text-[11px] text-gray-400">
        `## 제목`, `### 소제목`, `- 목록`, `![설명](URL)` 마크다운 지원
      </span>
    </div>
    <div className="rounded-xl border border-gray-200 overflow-hidden focus-within:border-black transition-colors bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-gray-50 border-b border-gray-200">
        <label
          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
            disabledUpload
              ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
              : 'bg-gray-900 text-white hover:bg-black cursor-pointer'
          }`}
        >
          <ImagePlus className="w-3.5 h-3.5" />
          {uploading ? '이미지 업로드 중...' : '본문 이미지 삽입'}
          <input
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            disabled={disabledUpload}
            onChange={onInsertImages}
          />
        </label>
        <span className="text-[11px] text-gray-400">
          다중 선택 가능 · 커서 위치에 자동 삽입
        </span>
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
        className="w-full px-4 py-3 text-sm focus:outline-none leading-relaxed block resize-y"
      />
    </div>
  </div>
);

interface ColumnFormState {
  editingSlug: string | null;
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

const initialColumnForm = (): ColumnFormState => ({
  editingSlug: null,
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
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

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

  const loadAll = useCallback(async () => {
    setLoadingList(true);
    try {
      const [cols, ports] = await Promise.all([fetchColumns(), fetchPortfolios()]);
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
  }, []);

  useEffect(() => {
    if (!adminPassword) return;
    let cancelled = false;
    setAuthChecking(true);
    verifyAdminPassword(adminPassword)
      .then((ok) => {
        if (!cancelled && ok) {
          setIsAuthenticated(true);
          loadAll();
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

  const handleColumnFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadingField('column-image');
    setNotice(null);
    try {
      const url = await uploadImage(file, adminPassword);
      setColumnForm((prev) => ({ ...prev, image_url: url }));
      setNotice({ type: 'success', message: '대표 이미지가 R2에 업로드되었습니다.' });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : '이미지 업로드에 실패했습니다.',
      });
    } finally {
      setUploadingField(null);
    }
  };

  const handlePortfolioThumbnailUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadingField('portfolio-thumb');
    setNotice(null);
    try {
      const url = await uploadImage(file, adminPassword);
      setPortfolioForm((prev) => ({ ...prev, thumbnail_url: url }));
      setNotice({ type: 'success', message: '썸네일 이미지가 R2에 업로드되었습니다.' });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : '썸네일 업로드에 실패했습니다.',
      });
    } finally {
      setUploadingField(null);
    }
  };

  const handlePortfolioGalleryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files: File[] = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    setUploadingField('portfolio-gallery');
    setNotice(null);
    try {
      const uploadedUrls: string[] = [];
      for (const file of files) {
        const url = await uploadImage(file, adminPassword);
        uploadedUrls.push(url);
      }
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

    setUploadingField(fieldKey);
    setNotice(null);

    try {
      const markdownSnippets: string[] = [];
      for (const file of files) {
        const url = await uploadImage(file, adminPassword);
        const alt = getAltFromFilename(file.name);
        markdownSnippets.push(`![${alt}](${url})`);
      }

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
    }
  };

  const handleColumnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setNotice(null);

    try {
      const payload = {
        slug: columnForm.slug.trim() || createSlug(columnForm.title),
        title: columnForm.title.trim(),
        excerpt: columnForm.excerpt.trim(),
        content: columnForm.content.trim(),
        category: columnForm.category.trim(),
        author: columnForm.author.trim() || 'NeGen',
        image_url: columnForm.image_url.trim() || null,
        faq_json: columnForm.faqs.filter((f) => f.question.trim() && f.answer.trim()),
      };

      if (columnForm.editingSlug) {
        await updateColumn(columnForm.editingSlug, payload, adminPassword);
        setNotice({ type: 'success', message: '칼럼이 수정되었습니다.' });
      } else {
        await createColumn(payload, adminPassword);
        setNotice({ type: 'success', message: '새 칼럼이 등록되었습니다.' });
      }

      setColumnForm(initialColumnForm());
      selectionByTargetRef.current.column = null;
      await loadAll();
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : '칼럼 저장에 실패했습니다.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditColumn = (item: ColumnItem) => {
    setColumnForm({
      editingSlug: item.slug,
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
      await loadAll();
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : '칼럼 삭제에 실패했습니다.',
      });
    }
  };

  const handlePortfolioSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setNotice(null);

    try {
      const payload = {
        slug: portfolioForm.slug.trim() || createSlug(portfolioForm.title),
        title: portfolioForm.title.trim(),
        category: portfolioForm.category.trim(),
        client_name: portfolioForm.client_name.trim() || null,
        project_url: portfolioForm.project_url.trim() || null,
        summary: portfolioForm.summary.trim(),
        content: portfolioForm.content.trim(),
        thumbnail_url: portfolioForm.thumbnail_url.trim() || null,
        gallery_urls: portfolioForm.gallery_urls.filter((u) => u.trim().length > 0),
      };

      if (portfolioForm.editingSlug) {
        await updatePortfolio(portfolioForm.editingSlug, payload, adminPassword);
        setNotice({ type: 'success', message: '포트폴리오가 수정되었습니다.' });
      } else {
        await createPortfolio(payload, adminPassword);
        setNotice({ type: 'success', message: '새 포트폴리오가 등록되었습니다.' });
      }

      setPortfolioForm(initialPortfolioForm());
      selectionByTargetRef.current.portfolio = null;
      setGalleryUrlDraft('');
      await loadAll();
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : '포트폴리오 저장에 실패했습니다.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditPortfolio = (item: PortfolioItem) => {
    setPortfolioForm({
      editingSlug: item.slug,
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
      await loadAll();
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

        {activeTab === 'columns' ? (
          <div className="grid lg:grid-cols-12 gap-8 items-start">
            {/* Column Form */}
            <section className="lg:col-span-7 bg-white rounded-3xl border border-gray-200 p-8 shadow-sm">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-bold text-black">
                  {columnForm.editingSlug ? '칼럼 수정' : '새 칼럼 작성'}
                </h2>
                {columnForm.editingSlug && (
                  <button
                    type="button"
                    onClick={() => {
                      setColumnForm(initialColumnForm());
                      selectionByTargetRef.current.column = null;
                    }}
                    className="text-xs font-bold text-gray-500 hover:text-black"
                  >
                    + 새 글 작성으로 전환
                  </button>
                )}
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
                    <label className="px-4 py-2.5 bg-gray-900 text-white rounded-xl text-xs font-bold cursor-pointer hover:bg-black transition-colors flex items-center gap-1.5 shrink-0">
                      <Upload className="w-4 h-4" />
                      {uploadingField === 'column-image' ? '업로드 중...' : '이미지 선택'}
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

                <div className="flex gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-6 py-3 bg-black text-white rounded-xl text-sm font-bold hover:bg-neutral-800 transition-colors disabled:opacity-50"
                  >
                    {submitting
                      ? '저장 중...'
                      : columnForm.editingSlug
                        ? '칼럼 수정 저장'
                        : '칼럼 등록'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setColumnForm(initialColumnForm());
                      selectionByTargetRef.current.column = null;
                    }}
                    className="px-5 py-3 bg-gray-100 text-gray-700 rounded-xl text-sm font-bold hover:bg-gray-200 transition-colors"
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
                  {columns.map((item) => (
                    <div
                      key={item.id}
                      className="p-4 rounded-2xl border border-gray-200 hover:border-gray-300 transition-colors space-y-2"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 text-[11px] font-bold text-gray-500">
                            <span className="px-2 py-0.5 bg-gray-100 rounded text-black">
                              {item.category}
                            </span>
                            <span>{item.author || 'NeGen'}</span>
                            <span>{formatDisplayDate(item.created_at)}</span>
                          </div>
                          <h3 className="font-bold text-black text-sm truncate">{item.title}</h3>
                          <p className="text-xs text-gray-400 truncate">/columns/{item.slug}</p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Link
                            to={`/columns/${encodeURIComponent(item.slug)}`}
                            target="_blank"
                            className="p-2 text-gray-400 hover:text-black rounded-lg hover:bg-gray-100"
                            title="새 창으로 보기"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </Link>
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
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : (
          <div className="grid lg:grid-cols-12 gap-8 items-start">
            {/* Portfolio Form */}
            <section className="lg:col-span-7 bg-white rounded-3xl border border-gray-200 p-8 shadow-sm">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-bold text-black">
                  {portfolioForm.editingSlug ? '포트폴리오 수정' : '새 포트폴리오 등록'}
                </h2>
                {portfolioForm.editingSlug && (
                  <button
                    type="button"
                    onClick={() => {
                      setPortfolioForm(initialPortfolioForm());
                      selectionByTargetRef.current.portfolio = null;
                    }}
                    className="text-xs font-bold text-gray-500 hover:text-black"
                  >
                    + 새 포트폴리오 등록으로 전환
                  </button>
                )}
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
                    <label className="px-4 py-2.5 bg-gray-900 text-white rounded-xl text-xs font-bold cursor-pointer hover:bg-black transition-colors flex items-center gap-1.5 shrink-0">
                      <Upload className="w-4 h-4" />
                      {uploadingField === 'portfolio-thumb' ? '업로드 중...' : '썸네일 선택'}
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
                    <label className="px-3.5 py-2 bg-gray-100 hover:bg-gray-200 text-black rounded-lg text-xs font-bold cursor-pointer transition-colors flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingField === 'portfolio-gallery' ? '업로드 중...' : '다중 이미지 업로드'}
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

                <div className="flex gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-6 py-3 bg-black text-white rounded-xl text-sm font-bold hover:bg-neutral-800 transition-colors disabled:opacity-50"
                  >
                    {submitting
                      ? '저장 중...'
                      : portfolioForm.editingSlug
                        ? '포트폴리오 수정 저장'
                        : '포트폴리오 등록'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPortfolioForm(initialPortfolioForm());
                      selectionByTargetRef.current.portfolio = null;
                    }}
                    className="px-5 py-3 bg-gray-100 text-gray-700 rounded-xl text-sm font-bold hover:bg-gray-200 transition-colors"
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
                  {portfolios.map((item) => (
                    <div
                      key={item.id}
                      className="p-4 rounded-2xl border border-gray-200 hover:border-gray-300 transition-colors flex items-center justify-between gap-3"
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
                          <div className="flex items-center gap-2 text-[11px] font-bold text-gray-500">
                            <span className="px-2 py-0.5 bg-gray-100 rounded text-black">
                              {item.category}
                            </span>
                            {item.client_name && <span>{item.client_name}</span>}
                          </div>
                          <h3 className="font-bold text-black text-sm truncate">{item.title}</h3>
                          <p className="text-xs text-gray-400 truncate">
                            /portfolio/{item.slug}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Link
                          to={`/portfolio/${encodeURIComponent(item.slug)}`}
                          target="_blank"
                          className="p-2 text-gray-400 hover:text-black rounded-lg hover:bg-gray-100"
                          title="새 창으로 보기"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </Link>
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
                  ))}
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
