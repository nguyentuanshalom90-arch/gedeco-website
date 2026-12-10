'use client';

import { useLayoutEffect, useState } from 'react';
import type { FeaturedNewsItem } from '@/lib/featured-news';
import type { FeaturedProject } from '@/lib/projects';
import HomePage, { type HomeInitialContent } from './home-page';

type HomeLanguageData = {
  content: HomeInitialContent;
  news: FeaturedNewsItem[];
  projects: FeaturedProject[];
};

export default function HomeLanguagePage({ vietnamese, english, initialLanguage }: { vietnamese: HomeLanguageData; english: HomeLanguageData; initialLanguage: 'vi' | 'en' }) {
  const [language, setLanguage] = useState(initialLanguage);
  useLayoutEffect(() => {
    const syncLanguage = () => setLanguage(window.location.pathname === '/en' ? 'en' : 'vi');
    window.addEventListener('popstate', syncLanguage);
    window.addEventListener('gedeco:instant-language', syncLanguage);
    return () => {
      window.removeEventListener('popstate', syncLanguage);
      window.removeEventListener('gedeco:instant-language', syncLanguage);
    };
  }, []);
  const selected = language === 'en' ? english : vietnamese;
  return <HomePage key={language} language={language} initialContent={selected.content} initialNews={selected.news} initialProjects={selected.projects} />;
}
