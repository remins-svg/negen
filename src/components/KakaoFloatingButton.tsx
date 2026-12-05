import React from 'react';
import { MessageCircle } from 'lucide-react';

export const KAKAO_OPEN_CHAT_URL = 'https://open.kakao.com/o/swLnI85h';

const KakaoFloatingButton: React.FC = () => {
  return (
    <a
      href={KAKAO_OPEN_CHAT_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="카카오톡 오픈채팅 문의"
      className="fixed bottom-8 right-8 w-16 h-16 bg-yellow-400 rounded-full flex items-center justify-center shadow-2xl z-50 hover:scale-110 transition-transform"
    >
      <MessageCircle className="w-8 h-8 text-black fill-black" />
      <span className="absolute -top-2 -right-2 bg-red-500 text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold">
        New
      </span>
    </a>
  );
};

export default KakaoFloatingButton;
