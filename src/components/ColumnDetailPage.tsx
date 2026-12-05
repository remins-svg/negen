import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import * as Accordion from '@radix-ui/react-accordion';
import { ArrowLeft, Calendar, ChevronDown, Share2, User } from 'lucide-react';
import Navbar from './Navbar';
import Footer from './Footer';
import SEO from './SEO';
import CommitmentBanner from './CommitmentBanner';
import RichContent from './RichContent';
import KakaoFloatingButton from './KakaoFloatingButton';
import { fetchColumnBySlug } from '../lib/api';
import {
  ColumnItem,
  formatDisplayDate,
  parseFaqList,
  toIsoDateTime,
} from '../types/content';

const ColumnDetailPage = () => {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [column, setColumn] = useState<ColumnItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!slug) {
      setLoading(false);
      setError('잘못된 칼럼 경로입니다.');
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchColumnBySlug(slug)
      .then((item) => {
        if (!cancelled) {
          setColumn(item);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '칼럼을 찾을 수 없습니다.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white font-sans">
        <Navbar />
        <main className="max-w-4xl mx-auto px-6 pt-32 pb-24 animate-pulse space-y-6">
          <div className="h-5 bg-gray-100 rounded w-24" />
          <div className="h-12 bg-gray-100 rounded w-3/4" />
          <div className="aspect-[16/9] bg-gray-100 rounded-2xl" />
          <div className="space-y-3">
            <div className="h-4 bg-gray-100 rounded w-full" />
            <div className="h-4 bg-gray-100 rounded w-5/6" />
            <div className="h-4 bg-gray-100 rounded w-4/5" />
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (error || !column) {
    return (
      <div className="min-h-screen bg-white font-sans flex flex-col">
        <Navbar />
        <main className="flex-1 flex items-center justify-center px-6 pt-20">
          <div className="text-center space-y-4">
            <h1 className="text-2xl font-bold text-black">칼럼을 찾을 수 없습니다.</h1>
            <p className="text-sm text-gray-500">{error}</p>
            <Link
              to="/columns"
              className="inline-flex items-center gap-2 px-6 py-3 bg-black text-white rounded-full text-sm font-bold hover:bg-neutral-800 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              칼럼 목록으로 돌아가기
            </Link>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const faqs = parseFaqList(column.faq_json);
  const canonicalPath = `/columns/${encodeURIComponent(column.slug)}`;
  const canonicalUrl = `https://negen.kr${canonicalPath}`;

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: column.title,
    description: column.excerpt,
    ...(column.image_url ? { image: [column.image_url] } : {}),
    datePublished: toIsoDateTime(column.created_at),
    dateModified: toIsoDateTime(column.updated_at || column.created_at),
    author: {
      '@type': 'Organization',
      name: column.author || 'NeGen',
    },
    publisher: {
      '@type': 'Organization',
      name: 'NeGen',
      logo: {
        '@type': 'ImageObject',
        url: 'https://negen.kr/og-image.png',
      },
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': canonicalUrl,
    },
  };

  const faqSchema =
    faqs.length > 0
      ? {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: faqs.map((faq) => ({
            '@type': 'Question',
            name: faq.question,
            acceptedAnswer: {
              '@type': 'Answer',
              text: faq.answer,
            },
          })),
        }
      : null;

  const jsonLdList = faqSchema ? [articleSchema, faqSchema] : [articleSchema];

  return (
    <div className="min-h-screen bg-white font-sans text-gray-900">
      <SEO
        title={column.title}
        description={column.excerpt}
        ogType="article"
        ogImage={column.image_url || undefined}
        canonical={canonicalPath}
        jsonLd={jsonLdList}
      />
      <Navbar />
      <div className="pt-16">
        <CommitmentBanner />
      </div>

      <main className="pt-16 pb-32">
        <article className="max-w-4xl mx-auto px-6">
          <button
            type="button"
            onClick={() => navigate('/columns')}
            className="inline-flex items-center gap-2 text-gray-500 hover:text-black mb-10 transition-colors group"
          >
            <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
            <span>목록으로</span>
          </button>

          <header className="space-y-6 mb-12">
            <div>
              <span className="px-3 py-1 bg-gray-100 text-[11px] font-bold text-gray-700 rounded uppercase tracking-wider">
                {column.category}
              </span>
            </div>
            <h1 className="text-3xl md:text-5xl font-bold text-black leading-tight tracking-tight">
              {column.title}
            </h1>
            <p className="text-lg md:text-xl text-gray-500 leading-relaxed">{column.excerpt}</p>

            <div className="flex flex-wrap items-center gap-6 pt-4 border-t border-gray-100 text-sm text-gray-500">
              <div className="flex items-center gap-2">
                <User className="w-4 h-4" />
                <span>{column.author || 'NeGen'}</span>
              </div>
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4" />
                <time dateTime={toIsoDateTime(column.created_at)}>
                  {formatDisplayDate(column.created_at)}
                </time>
              </div>
            </div>
          </header>

          {column.image_url && (
            <figure className="rounded-2xl overflow-hidden shadow-xl bg-gray-50 mb-14">
              <img
                src={column.image_url}
                alt={column.title}
                className="w-full h-auto max-h-[540px] object-cover"
              />
            </figure>
          )}

          <section aria-label="칼럼 본문" className="mb-20">
            <RichContent content={column.content} />
          </section>

          {faqs.length > 0 && (
            <section
              aria-label="자주 묻는 질문"
              className="mt-16 pt-12 border-t border-gray-200 space-y-6"
            >
              <div className="space-y-2">
                <span className="text-xs font-bold tracking-widest text-gray-400 uppercase">
                  AEO · FAQ
                </span>
                <h2 className="text-2xl md:text-3xl font-bold text-black tracking-tight">
                  자주 묻는 질문
                </h2>
              </div>

              <Accordion.Root type="multiple" className="space-y-3">
                {faqs.map((faq, idx) => (
                  <Accordion.Item
                    key={idx}
                    value={`faq-${idx}`}
                    className="border border-gray-200 rounded-2xl overflow-hidden bg-gray-50/50"
                  >
                    <Accordion.Header>
                      <Accordion.Trigger className="w-full px-6 py-5 flex items-center justify-between text-left font-bold text-gray-900 hover:bg-gray-100/70 transition-colors group">
                        <span className="pr-4">Q. {faq.question}</span>
                        <ChevronDown className="w-5 h-5 shrink-0 text-gray-500 transition-transform duration-200 group-data-[state=open]:rotate-180" />
                      </Accordion.Trigger>
                    </Accordion.Header>
                    <Accordion.Content className="px-6 pb-5 pt-1 text-sm md:text-base text-gray-600 leading-relaxed">
                      {faq.answer}
                    </Accordion.Content>
                  </Accordion.Item>
                ))}
              </Accordion.Root>
            </section>
          )}

          <footer className="mt-20 pt-10 border-t border-gray-100 flex flex-wrap items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => navigate('/columns')}
              className="px-8 py-3 bg-gray-100 text-black rounded-lg font-bold hover:bg-gray-200 transition-all flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              목록으로
            </button>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleShare}
                className="px-4 py-3 border border-gray-200 rounded-lg hover:bg-gray-50 transition-all flex items-center gap-2 text-sm font-medium text-gray-700"
                aria-label="Share"
              >
                <Share2 className="w-4 h-4" />
                {copied ? '링크 복사됨' : '공유'}
              </button>
              <Link
                to="/contact"
                className="px-8 py-3 bg-black text-white rounded-lg font-bold hover:bg-neutral-800 transition-all text-center"
              >
                프로젝트 문의하기
              </Link>
            </div>
          </footer>
        </article>
      </main>

      <Footer />
      <KakaoFloatingButton />
    </div>
  );
};

export default ColumnDetailPage;
