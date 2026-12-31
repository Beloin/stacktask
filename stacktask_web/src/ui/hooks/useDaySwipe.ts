import { useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';

const SWIPE_THRESHOLD = 48;
const AXIS_RATIO = 1.5;
const SWIPE_MAX_DRAG = 80;

interface SwipeState {
  pointerId: number;
  startX: number;
  startY: number;
  dragging: boolean;
  listEl: HTMLElement | null;
}

export function useDaySwipe(options: {
  panelRef: RefObject<HTMLElement | null>;
  listRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  onPrev: () => void;
  onNext: () => void;
}) {
  const { panelRef, listRef, enabled, onPrev, onNext } = options;
  const swipeRef = useRef<SwipeState | null>(null);

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (!enabled || e.button !== 0 || swipeRef.current) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, textarea, select, label')) return;
    if (!panelRef.current?.contains(target)) return;

    const state: SwipeState = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      dragging: false,
      listEl: listRef.current,
    };
    swipeRef.current = state;

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      if (state.listEl) {
        state.listEl.style.removeProperty('transform');
        state.listEl.style.removeProperty('transition');
      }
      swipeRef.current = null;
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerId !== state.pointerId) return;
      const dx = event.clientX - state.startX;
      const dy = event.clientY - state.startY;
      if (!state.dragging) {
        if (Math.abs(dx) <= SWIPE_THRESHOLD || Math.abs(dx) <= Math.abs(dy) * AXIS_RATIO) return;
        state.dragging = true;
      }
      if (state.listEl) {
        const clamped = Math.max(-SWIPE_MAX_DRAG, Math.min(SWIPE_MAX_DRAG, dx));
        state.listEl.style.transition = 'none';
        state.listEl.style.transform = `translate3d(${clamped}px, 0, 0)`;
      }
    };

    const onUp = (event: PointerEvent) => {
      if (event.pointerId !== state.pointerId) return;
      const dx = event.clientX - state.startX;
      const engaged = state.dragging;
      cleanup();
      if (!engaged) return;
      if (dx < 0) onNext();
      else onPrev();
    };

    const onCancel = (event: PointerEvent) => {
      if (event.pointerId === state.pointerId) cleanup();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  return { onPointerDown };
}
