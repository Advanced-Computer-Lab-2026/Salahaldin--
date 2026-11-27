import { useLayoutEffect } from 'react';

/* Caps a scroll box at `max` rows: the rest scroll inside it. Re-measures when deps change or the window resizes. */
export default function useFitRows(ref, deps, max = 5) {
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return undefined;
    const fit = () => {
      box.style.maxHeight = 'none';
      const rows = box.children;
      if (rows.length <= max) return;
      box.style.maxHeight = `${rows[max].offsetTop - rows[0].offsetTop}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
