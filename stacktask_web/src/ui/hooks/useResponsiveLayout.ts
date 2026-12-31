import { useEffect, useState } from 'react';

export const WIDE_LAYOUT_BREAKPOINT = 900;

export function isWideLayout(width: number): boolean {
  return width >= WIDE_LAYOUT_BREAKPOINT;
}

export function useWideLayout(): boolean {
  const [wide, setWide] = useState(() => {
    if (typeof window === 'undefined') return false;
    return isWideLayout(window.innerWidth);
  });

  useEffect(() => {
    const query = window.matchMedia(`(min-width: ${WIDE_LAYOUT_BREAKPOINT}px)`);
    const update = () => setWide(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return wide;
}
