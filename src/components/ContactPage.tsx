import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ExternalLink, MessageCircle } from 'lucide-react';
import Navbar from './Navbar';
import Footer from './Footer';
import SEO from './SEO';
import CommitmentBanner from './CommitmentBanner';
import KakaoFloatingButton, { KAKAO_OPEN_CHAT_URL } from './KakaoFloatingButton';

declare global {
  interface Window {
    Tally?: {
      loadEmbeds: () => void;
    };
  }
}

const TALLY_WIDGET_SCRIPT = 'https://tally.so/widgets/embed.js';
const TALLY_EMBED_URL =
  'https://tally.so/embed/RGB8Rv?alignLeft=1&hideTitle=1&transparentBackground=1&dynamicHeight=1';

const ContactPage = () => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [iframeHeight, setIframeHeight] = useState<number>(1100);

  useEffect(() => {
    const loadTallyEmbeds = () => {
      if (typeof window.Tally !== 'undefined') {
        window.Tally.loadEmbeds();
      }
    };

    const fallbackLoad = () => {
      const iframe = iframeRef.current;
      if (!iframe || iframe.getAttribute('src')) return;
      const tallySrc = iframe.dataset.tallySrc;
      if (tallySrc) {
        iframe.src = tallySrc;
      }
    };

    const handleMessage = (event: MessageEvent) => {
      if (!event.origin.includes('tally.so')) return;
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (data?.event === 'Tally.FormHeight' && typeof data?.payload?.height === 'number') {
          setIframeHeight(Math.max(data.payload.height, 400));
        }
      } catch {
        // Ignore non-JSON messages
      }
    };

    window.addEventListener('message', handleMessage);

    if (typeof window.Tally !== 'undefined') {
      loadTallyEmbeds();
      return () => {
        window.removeEventListener('message', handleMessage);
      };
    }

    let script = document.querySelector<HTMLScriptElement>(
      `script[src="${TALLY_WIDGET_SCRIPT}"]`
    );

    if (!script) {
      script = document.createElement('script');
      script.src = TALLY_WIDGET_SCRIPT;
      script.async = true;
      document.body.appendChild(script);
    }

    script.addEventListener('load', loadTallyEmbeds);
    script.addEventListener('error', fallbackLoad);

    return () => {
      window.removeEventListener('message', handleMessage);
      script?.removeEventListener('load', loadTallyEmbeds);
      script?.removeEventListener('error', fallbackLoad);
    };
  }, []);

  return (
    <div className="min-h-screen bg-white font-sans text-gray-900">
      <SEO
        title="제작문의"
        description="NeGen 프로젝트 제작문의 페이지입니다. 브랜드 블로그, 스마트 플레이스 최적화, 웹사이트 제작 상담을 신청하세요."
        canonical="/contact"
      />
      <Navbar />

      {/* Header Section */}
      <div className="relative h-[400px] flex items-center px-6 overflow-hidden bg-black">
        <img
          src="https://images.unsplash.com/photo-1497366811353-6870744d04b2?q=80&w=2069&auto=format&fit=crop"
          alt="Contact Header Background"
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
            CONTACT
          </span>
          <h1 className="text-5xl font-bold text-white mb-4">제작문의</h1>
        </div>
      </div>

      <CommitmentBanner />

      {/* KakaoTalk & Tally Embed Section */}
      <main className="max-w-4xl mx-auto py-24 px-6 space-y-10">
        <div className="space-y-4">
          <h2 className="text-4xl font-bold text-black tracking-tight">Contact Us</h2>
          <p className="text-gray-500 leading-relaxed">
            프로젝트의 방향성과 목표를 남겨주시면, NeGen이 검토 후 순차적으로 연락드리겠습니다.
          </p>
        </div>

        {/* KakaoTalk Open Chat Card */}
        <div className="rounded-3xl border border-yellow-300/70 bg-yellow-50/70 p-6 md:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-yellow-400 flex items-center justify-center shrink-0 shadow-sm">
              <MessageCircle className="w-6 h-6 text-black fill-black" />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-black">카카오톡 실시간 상담</h3>
              <p className="text-sm text-gray-600">
                빠른 상담이나 간단한 문의는 카카오톡 오픈채팅으로 바로 연결됩니다.
              </p>
            </div>
          </div>
          <a
            href={KAKAO_OPEN_CHAT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="px-6 py-3.5 bg-yellow-400 hover:bg-yellow-300 text-black font-bold text-sm rounded-xl transition-colors inline-flex items-center justify-center gap-2 shrink-0 shadow-sm"
          >
            <MessageCircle className="w-4 h-4 fill-black" />
            카카오톡 문의하기
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>

        <div className="rounded-3xl border border-gray-200 bg-gray-50/60 p-6 md:p-10 shadow-sm">
          <iframe
            ref={iframeRef}
            data-tally-src={TALLY_EMBED_URL}
            width="100%"
            height={iframeHeight}
            frameBorder={0}
            marginHeight={0}
            marginWidth={0}
            title="contact."
            className="w-full block"
            style={{ minHeight: `${iframeHeight}px` }}
          />
        </div>
      </main>

      <Footer />
      <KakaoFloatingButton />
    </div>
  );
};

export default ContactPage;
