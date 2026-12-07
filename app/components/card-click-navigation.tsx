'use client';

import { useEffect } from 'react';

const CARD_SELECTOR = 'article.news-card, article.inner-news-card, article.shop-product-card';

function isInteractive(target: HTMLElement) {
  return Boolean(target.closest('a,button,input,select,textarea,[role="button"]'));
}

export function CardClickNavigation() {
  useEffect(() => {
    const markCards = () => {
      document.querySelectorAll<HTMLElement>(CARD_SELECTOR).forEach((card) => {
        const link = card.querySelector<HTMLAnchorElement>('a[href]');
        if (!link) return;
        card.dataset.cardHref = link.href;
        card.setAttribute('role', 'link');
        card.tabIndex = 0;
      });
    };

    const onClick = (event: MouseEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      const card = target?.closest<HTMLElement>(CARD_SELECTOR);
      if (!card || !card.dataset.cardHref || !target || isInteractive(target)) return;
      window.location.assign(card.dataset.cardHref);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      const card = target?.closest<HTMLElement>(CARD_SELECTOR);
      if (!card || !card.dataset.cardHref || (target && isInteractive(target))) return;
      event.preventDefault();
      window.location.assign(card.dataset.cardHref);
    };

    markCards();
    const observer = new MutationObserver(markCards);
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      observer.disconnect();
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return null;
}
