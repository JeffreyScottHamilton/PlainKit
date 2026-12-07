import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * Keeps a tool tab in step with `?view=` so sidebar entries like "Compress PDF" open the right tab, and the
 * sidebar highlights the entry for the tab that is open. The URL wins on arrival; later tab changes rewrite it.
 */
export function useViewParam<V extends string>(value: V, set: (v: V) => void, valid: readonly V[]) {
  const [params, setParams] = useSearchParams();
  const view = params.get('view');
  const ok = view !== null && (valid as readonly string[]).includes(view);
  const lastView = useRef<string | null>(null);
  const lastValue = useRef<V | null>(null);
  useEffect(() => {
    if (ok && view !== lastView.current && view !== value) set(view as V);
    lastView.current = view;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);
  useEffect(() => {
    const first = lastValue.current === null;
    lastValue.current = value;
    if (first && ok) return;
    if (view !== value)
      setParams(
        (p) => {
          p.set('view', value);
          return p;
        },
        { replace: true },
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
}
