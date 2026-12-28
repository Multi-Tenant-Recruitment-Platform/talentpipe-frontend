import { useEffect, useRef, type RefObject } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';

/** The frame around the item a link points at. */
export const linkedItemClass = 'ring-2 ring-primary-600 ring-offset-2 outline-none';

/** Changes each time a link with `?param=id` is followed, the same one again included; '' without one. */
export function useLinkedVisit(param: string): { id: string | null; visit: string } {
  const [params] = useSearchParams();
  const { key } = useLocation();
  const id = params.get(param);
  return { id, visit: id ? key : '' };
}

/**
 * Brings the list item named in the address into view and moves focus to it,
 * once it is on the page. Put the returned ref on that item.
 *
 * @param found whether the list on screen has it
 */
export function useScrollToLinked(visit: string, found: boolean): RefObject<HTMLLIElement> {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!visit || !found) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    ref.current?.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
    ref.current?.focus({ preventScroll: true });
  }, [visit, found]);
  return ref;
}
