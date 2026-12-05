import React, { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import Navbar from './Navbar';
import Footer from './Footer';
import SEO from './SEO';
import CommitmentBanner from './CommitmentBanner';
import RichContent from './RichContent';
import KakaoFloatingButton from './KakaoFloatingButton';
import {
  ArrowLeft,
  Calendar,
  User,
  Tag,
  Share2,
  ExternalLink,
} from 'lucide-react';
import { fetchPortfolioBySlug } from '../lib/api';
import {
  PortfolioItem,
  formatDisplayDate,
  parseGalleryList,
  toIsoDateTime,
} from '../types/content';

const PortfolioDetailPage = () => {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [item, setItem] = useState<PortfolioItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!slug) {
      setLoading(false);
      setError('잘못된 포트폴리오 경로입니다.');
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchPortfolioBySlug(slug)
      .then((data) => {
        if (!cancelled) {
          setItem(data);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '포트폴리오를 찾을 수 없습니다.');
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
        </main>
        <Footer />
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="min-h-screen bg-white font-sans flex flex-col">
        <Navbar />
        <main className="flex-1 flex items-center justify-center px-6 pt-20">
          <div className="text-center space-y-4">
            <h1 className="text-2xl font-bold">포트폴리오를 찾을 수 없습니다.</h1>
            <p className="text-sm text-gray-500">{error}</p>
            <Link
              to="/portfolio"
              className="inline-flex items-center gap-2 text-blue-600 hover:underline font-medium"
            >
              목록으로 돌아가기
            </Link>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const galleryImages = parseGalleryList(item.gallery_urls);
  const displayImages =
    galleryImages.length > 0
      ? galleryImages
      : item.thumbnail_url
        ? [item.thumbnail_url]
        : [];
  const canonicalPath = `/portfolio/${encodeURIComponent(item.slug)}`;

  return (
    <div className="min-h-screen bg-white font-sans">
      <SEO
        title={item.title}
        description={item.summary}
        ogType="article"
        ogImage={item.thumbnail_url || undefined}
        canonical={canonicalPath}
        jsonLd={{
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: item.title,
          description: item.summary,
          ...(displayImages.length > 0 ? { image: displayImages } : {}),
          datePublished: toIsoDateTime(item.created_at),
          author: {
            '@type': 'Organization',
            name: 'NeGen',
          },
          publisher: {
            '@type': 'Organization',
            name: 'NeGen',
            logo: {
              '@type': 'ImageObject',
              url: 'https://negen.kr/og-image.png',
            },
          },
        }}
      />
      <Navbar />
      <div className="pt-16">
        <CommitmentBanner />
      </div>

      <main className="pt-16 pb-32">
        <article className="max-w-4xl mx-auto px-6">
          {/* Back Button */}
          <button
            type="button"
            onClick={() => navigate('/portfolio')}
            className="inline-flex items-center gap-2 text-gray-500 hover:text-black mb-12 transition-colors group"
          >
            <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
            <span>목록으로</span>
          </button>

          {/* Header */}
          <header className="space-y-6 mb-16">
            <div className="flex flex-wrap gap-3">
              <span className="px-3 py-1 bg-gray-100 text-[10px] font-bold text-gray-600 rounded uppercase tracking-wider">
                {item.category}
              </span>
            </div>
            <h1 className="text-4xl md:text-5xl font-bold text-black leading-tight">
              {item.title}
            </h1>

            <div className="flex flex-wrap items-center gap-8 pt-4 border-t border-gray-100">
              {item.client_name && (
                <div className="flex items-center gap-2 text-sm text-gray-500">
                  <User className="w-4 h-4" />
                  <span className="font-medium text-gray-700">Client:</span>
                  <span>{item.client_name}</span>
                </div>
              )}
              <div className="flex items-center gap-2 text-sm text-gray-500">
                <Calendar className="w-4 h-4" />
                <span className="font-medium text-gray-700">Date:</span>
                <time dateTime={toIsoDateTime(item.created_at)}>
                  {formatDisplayDate(item.created_at)}
                </time>
              </div>
              <div className="flex items-center gap-2 text-sm text-gray-500">
                <Tag className="w-4 h-4" />
                <span className="font-medium text-gray-700">Category:</span>
                <span>{item.category}</span>
              </div>
              {item.project_url && (
                <a
                  href={item.project_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-bold text-black hover:underline"
                >
                  프로젝트 바로가기 <ExternalLink className="w-4 h-4" />
                </a>
              )}
            </div>
          </header>

          {/* Content Description */}
          <section className="mb-20 space-y-6">
            <p className="text-xl text-gray-800 font-medium leading-relaxed">{item.summary}</p>
            <RichContent content={item.content} />
          </section>

          {/* Images Grid */}
          {displayImages.length > 0 && (
            <section className="space-y-12">
              {displayImages.map((img, idx) => (
                <motion.figure
                  key={idx}
                  initial={{ opacity: 0, y: 30 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.6, delay: idx * 0.1 }}
                  className="rounded-2xl overflow-hidden shadow-2xl bg-gray-50"
                >
                  <img
                    src={img}
                    alt={`${item.title} capture ${idx + 1}`}
                    className="w-full h-auto"
                  />
                </motion.figure>
              ))}
            </section>
          )}

          {/* Bottom Actions */}
          <footer className="mt-24 pt-12 border-t border-gray-100 flex flex-wrap items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => navigate('/portfolio')}
              className="px-8 py-3 bg-gray-100 text-black rounded-lg font-bold hover:bg-gray-200 transition-all flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              목록으로
            </button>
            <div className="flex gap-4">
              <button
                type="button"
                onClick={handleShare}
                className="px-4 py-3 border border-gray-200 rounded-lg hover:bg-gray-50 transition-all flex items-center gap-2 text-sm font-medium text-gray-600"
                aria-label="Share"
              >
                <Share2 className="w-4 h-4" />
                {copied ? '복사됨' : '공유'}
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

      {/* Floating Chat Button */}
      <KakaoFloatingButton />
    </div>
  );
};

export default PortfolioDetailPage;
