import { useEffect } from 'react';

export function useDocumentTitle(pageTitle: string): void {
  useEffect(() => {
    const base = 'AWS Student Builder Group';
    document.title = pageTitle ? `${pageTitle} — ${base}` : base;
  }, [pageTitle]);
}
