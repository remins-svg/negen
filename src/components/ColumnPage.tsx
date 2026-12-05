import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, Calendar, User } from 'lucide-react';
import { Link } from 'react-router-dom';
import Navbar from './Navbar';
import Footer from './Footer';
import SEO from './SEO';
import CommitmentBanner from './CommitmentBanner';
import KakaoFloatingButton from './KakaoFloatingButton';
import { fetchColumns } from '../lib/api';
import { ColumnItem, formatDisplayDate, toIsoDateTime } from '../types/content';

const DEFAULT_COLUMN_IMAGE =
  'https://images.unsplash.com/photo-1515378791036-0648a3ef77b2?q=80&w=2070&auto=format&fit=crop';

const ColumnPage = () => {
  const [columns, setColumns] = useState<ColumnItem[]>([]);
  const [activeCategory, setActiveCategory] = useState('전체보기');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchColumns()
      .then((items) => {
        if (!cancelled) {
          setColumns(items);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '칼럼을 불러오지 못했습니다.');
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
  }, []);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(columns.map((col) => col.category).filter(Boolean)));
    return ['전체보기', ...unique];
  }, [columns]);

  const filteredColumns = useMemo(() => {
    if (activeCategory === '전체보기') return columns;
    return columns.filter((col) => col.category === activeCategory);
  }, [columns, activeCategory]);

  return (
    <div className="min-h-screen bg-white font-sans text-gray-900">
      <SEO
        title="전문가 칼럼"
        description="브랜드 성장을 위한 NeGen의 실전 마케팅 노하우를 공유합니다. 마케팅 전략, 콘텐츠 기획, 브랜딩 인사이트."
        canonical="/columns"
        jsonLd={{
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: '전문가 칼럼 | NeGen',
          description: '브랜드 성장을 위한 NeGen의 실전 마케팅 노하우를 공유합니다.',
          publisher: {
            '@type': 'Organization',
            name: 'NeGen',
            logo: {
              '@type': 'ImageObject',
              url: 'https://negen.kr/og-image.png',
            },
          },
          mainEntity: {
            '@type': 'ItemList',
            itemListElement: columns.map((col, index) => ({
              '@type': 'ListItem',
              position: index + 1,
              item: {
                '@type': 'BlogPosting',
                headline: col.title,
                description: col.excerpt,
                ...(col.image_url ? { image: col.image_url } : {}),
                url: `https://negen.kr/columns/${encodeURIComponent(col.slug)}`,
                author: {
                  '@type': 'Organization',
                  name: col.author || 'NeGen',
                },
                datePublished: toIsoDateTime(col.created_at),
              },
            })),
          },
        }}
      />
      <Navbar />

      {/* Header Section - Subpage style */}
      <div className="relative h-[400px] flex items-center px-6 overflow-hidden bg-black">
        <img
          src="https://images.unsplash.com/photo-1455390582262-044cdead277a?q=80&w=2046&auto=format&fit=crop"
          alt="Column Header Background"
          className="absolute inset-0 w-full h-full object-cover opacity-40 shadow-inner"
        />
        <div className="max-w-7xl mx-auto w-full relative z-10 pt-16">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-gray-300 hover:text-white mb-6 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>메인으로</span>
          </Link>
          <span className="text-sm font-bold tracking-widest text-gray-400 uppercase mb-2 block">
            COLUMN
          </span>
          <h1 className="text-5xl font-bold text-white mb-4">전문가 칼럼</h1>
        </div>
      </div>

      <CommitmentBanner />

      {/* Column Content */}
      <div className="max-w-7xl mx-auto py-24 px-6">
        <div className="flex flex-col md:flex-row justify-between items-end mb-16 gap-4 text-left">
          <div className="space-y-4">
            <h2 className="text-4xl font-bold text-black tracking-tight">Insight & Strategy</h2>
            <p className="text-gray-500">
              브랜드 성장을 위한 NeGen의 실전 마케팅 노하우를 공유합니다.
            </p>
          </div>
          <div className="flex flex-wrap gap-4 text-sm font-bold text-gray-400">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`pb-2 px-1 cursor-pointer transition-colors ${
                  activeCategory === cat
                    ? 'text-black border-b-2 border-black'
                    : 'hover:text-black border-b-2 border-transparent hover:border-gray-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-12">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="animate-pulse space-y-4">
                <div className="aspect-[16/10] bg-gray-100 rounded-2xl" />
                <div className="h-4 bg-gray-100 rounded w-1/3" />
                <div className="h-6 bg-gray-100 rounded w-3/4" />
                <div className="h-4 bg-gray-100 rounded w-full" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="py-20 text-center bg-gray-50 rounded-2xl border border-gray-100 px-6">
            <p className="text-gray-600 font-medium mb-2">칼럼 목록을 불러올 수 없습니다.</p>
            <p className="text-sm text-gray-400">{error}</p>
          </div>
        ) : filteredColumns.length === 0 ? (
          <div className="py-20 text-center bg-gray-50 rounded-2xl border border-gray-100 px-6">
            <p className="text-gray-500 font-medium">등록된 칼럼이 없습니다.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-12 text-left">
            {filteredColumns.map((column, i) => (
              <motion.article
                key={column.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
                className="group"
              >
                <Link to={`/columns/${encodeURIComponent(column.slug)}`} className="block">
                  <header>
                    <div className="aspect-[16/10] bg-gray-100 rounded-2xl overflow-hidden mb-6 relative">
                      <img
                        src={column.image_url || DEFAULT_COLUMN_IMAGE}
                        alt={column.title}
                        className="w-full h-full object-cover grayscale group-hover:grayscale-0 group-hover:scale-105 transition-all duration-500"
                      />
                      <div className="absolute top-4 left-4">
                        <span className="px-3 py-1 bg-white/90 backdrop-blur-md text-[10px] font-bold text-black rounded uppercase tracking-wider">
                          {column.category}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-gray-400 font-medium mb-4">
                      <span className="flex items-center gap-1">
                        <User className="w-3 h-3" /> {column.author || 'NeGen'}
                      </span>
                      <time
                        className="flex items-center gap-1"
                        dateTime={toIsoDateTime(column.created_at)}
                      >
                        <Calendar className="w-3 h-3" /> {formatDisplayDate(column.created_at)}
                      </time>
                    </div>
                    <h3 className="text-xl font-bold text-black group-hover:text-blue-600 transition-colors leading-snug">
                      {column.title}
                    </h3>
                  </header>
                  <div className="space-y-4 mt-4">
                    <p className="text-sm text-gray-500 leading-relaxed line-clamp-2">
                      {column.excerpt}
                    </p>
                    <div className="pt-2 flex items-center text-xs font-bold text-black gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      자세히 보기 <ArrowLeft className="w-3 h-3 rotate-180" />
                    </div>
                  </div>
                </Link>
              </motion.article>
            ))}
          </div>
        )}
      </div>

      <Footer />
      <KakaoFloatingButton />
    </div>
  );
};

export default ColumnPage;
