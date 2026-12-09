import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Link } from 'react-router-dom';
import Navbar from './Navbar';
import Footer from './Footer';
import SEO from './SEO';
import CommitmentBanner from './CommitmentBanner';
import KakaoFloatingButton from './KakaoFloatingButton';
import { ArrowLeft } from 'lucide-react';
import { fetchPortfolios } from '../lib/api';
import { PortfolioItem, formatDisplayDate } from '../types/content';

const DEFAULT_PORTFOLIO_THUMBNAIL =
  'https://images.unsplash.com/photo-1497366216548-37526070297c?q=80&w=2069&auto=format&fit=crop';

const PortfolioPage = () => {
  const [portfolios, setPortfolios] = useState<PortfolioItem[]>([]);
  const [activeCategory, setActiveCategory] = useState('전체');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchPortfolios()
      .then((items) => {
        if (!cancelled) {
          setPortfolios(items);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '포트폴리오를 불러오지 못했습니다.');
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
    const unique = Array.from(new Set(portfolios.map((item) => item.category).filter(Boolean)));
    return ['전체', ...unique];
  }, [portfolios]);

  const filteredPortfolio = useMemo(() => {
    if (activeCategory === '전체') return portfolios;
    return portfolios.filter((item) => item.category === activeCategory);
  }, [portfolios, activeCategory]);

  return (
    <div className="min-h-screen bg-white font-sans">
      <SEO
        title="포트폴리오"
        description="NeGen의 성공 사례를 확인하세요. 브랜드 블로그, 스마트 플레이스 최적화, 웹사이트 제작 성과들."
        canonical="/portfolio"
        jsonLd={{
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: '포트폴리오 | NeGen',
          description: 'NeGen의 성공 사례를 확인하세요.',
          publisher: {
            '@type': 'Organization',
            name: 'NeGen',
          },
          mainEntity: {
            '@type': 'ItemList',
            itemListElement: portfolios.map((item, index) => ({
              '@type': 'ListItem',
              position: index + 1,
              item: {
                '@type': 'CreativeWork',
                name: item.title,
                description: item.summary,
                ...(item.thumbnail_url ? { image: item.thumbnail_url } : {}),
                url: `https://negen.kr/portfolio/${encodeURIComponent(item.slug)}`,
                author: {
                  '@type': 'Organization',
                  name: 'NeGen',
                },
              },
            })),
          },
        }}
      />
      <Navbar />

      {/* Header Section */}
      <div className="relative h-[400px] flex items-center px-6 overflow-hidden bg-black">
        <img
          src="https://images.unsplash.com/photo-1497366216548-37526070297c?q=80&w=2069&auto=format&fit=crop"
          alt="Portfolio Header Background"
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
            PORTFOLIO
          </span>
          <h1 className="text-5xl font-bold text-white mb-4">포트폴리오</h1>
        </div>
      </div>

      <CommitmentBanner />

      {/* Portfolio Content */}
      <div className="max-w-7xl mx-auto py-24 px-6">
        <div className="flex flex-col md:flex-row justify-between items-end mb-16 gap-4 text-left">
          <div className="space-y-4">
            <h2 className="text-4xl font-bold text-black tracking-tight">Work Archives</h2>
            <p className="text-gray-500">
              NeGen의 손끝에서 탄생한 성공적인 프로젝트들을 확인하세요.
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
                {cat === '전체' ? '전체보기' : cat}
              </button>
            ))}
          </div>
        </div>

        {/* Portfolio Grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="animate-pulse space-y-4">
                <div
                  className="w-full aspect-square bg-gray-100 rounded-2xl"
                  style={{ aspectRatio: '1 / 1' }}
                />
                <div className="h-4 bg-gray-100 rounded w-20" />
                <div className="h-5 bg-gray-100 rounded w-3/4" />
                <div className="h-4 bg-gray-100 rounded w-1/2" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="py-20 text-center bg-gray-50 rounded-2xl border border-gray-100 px-6">
            <p className="text-gray-600 font-medium mb-2">포트폴리오를 불러올 수 없습니다.</p>
            <p className="text-sm text-gray-400">{error}</p>
          </div>
        ) : filteredPortfolio.length === 0 ? (
          <div className="py-20 text-center bg-gray-50 rounded-2xl border border-gray-100 px-6">
            <p className="text-gray-500 font-medium">등록된 포트폴리오가 없습니다.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            <AnimatePresence mode="popLayout">
              {filteredPortfolio.map((item) => (
                <motion.article
                  key={item.id}
                  layout
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.3 }}
                  className="group relative"
                >
                  <Link
                    to={`/portfolio/${encodeURIComponent(item.slug)}`}
                    className="block overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-xs transition-shadow duration-300 hover:shadow-md"
                  >
                    <div
                      className="relative w-full aspect-square overflow-hidden bg-gray-100"
                      style={{ aspectRatio: '1 / 1' }}
                    >
                      <img
                        src={item.thumbnail_url || DEFAULT_PORTFOLIO_THUMBNAIL}
                        alt={item.title}
                        className="w-full h-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <div className="bg-white text-black px-6 py-2 rounded-full font-bold text-sm transform translate-y-4 group-hover:translate-y-0 transition-transform">
                          자세히 보기
                        </div>
                      </div>
                    </div>
                    <div className="p-5 sm:p-6 bg-white space-y-2.5">
                      {item.category && (
                        <div>
                          <span className="inline-block px-2.5 py-1 bg-gray-100 text-[10px] font-bold text-gray-700 rounded-md uppercase tracking-wider">
                            {item.category}
                          </span>
                        </div>
                      )}
                      <h3 className="text-lg font-bold text-black group-hover:text-blue-600 transition-colors line-clamp-1">
                        {item.title}
                      </h3>
                      <p className="text-sm text-gray-500 line-clamp-1">
                        {item.client_name ? `${item.client_name} | ` : ''}
                        {formatDisplayDate(item.created_at)}
                      </p>
                    </div>
                  </Link>
                </motion.article>
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>

      <Footer />

      {/* Floating Chat Button */}
      <KakaoFloatingButton />
    </div>
  );
};

export default PortfolioPage;
