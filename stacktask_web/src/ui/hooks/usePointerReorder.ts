import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';

const DRAG_THRESHOLD = 6;

interface DragState {
  index: number;
  pointerId: number;
  startX: number;
  startY: number;
  el: HTMLElement;
  rect: DOMRect;
  dragging: boolean;
  over: number | null;
}

export function usePointerReorder(options: {
  containerRef: RefObject<HTMLElement | null>;
  itemSelector: string;
  indexAttr: string;
  dragClass: string;
  dropClass: string;
  onReorder: (from: number, to: number) => void;
}) {
  const { containerRef, itemSelector, indexAttr, dragClass, dropClass, onReorder } = options;
  const dragRef = useRef<DragState | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || dragRef.current) return;
    const container = containerRef.current;
    if (!container) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, textarea, select, label')) return;
    const el = target.closest<HTMLElement>(itemSelector);
    if (!el || !container.contains(el)) return;
    const index = Number(el.getAttribute(indexAttr));
    if (!Number.isInteger(index) || index < 0) return;

    dragRef.current = { index, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, el, rect: el.getBoundingClientRect(), dragging: false, over: null };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      const drag = dragRef.current;
      if (drag) {
        drag.el.classList.remove(dragClass);
        drag.el.style.removeProperty('transform');
      }
      document.body.classList.remove('dragging-card');
      setDragIndex(null);
      setOverIndex(null);
      dragRef.current = null;
    };

    const onMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.dragging) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        drag.dragging = true;
        drag.el.classList.add(dragClass);
        document.body.classList.add('dragging-card');
        setDragIndex(drag.index);
      }
      drag.el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;

      let closest: number | null = null;
      let best = Infinity;
      const r = drag.rect;
      const insideOwnCard = event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom;
      if (!insideOwnCard) {
        const cards = container.querySelectorAll<HTMLElement>(itemSelector);
        cards.forEach((card, i) => {
          if (i === drag.index) return;
          const rect = card.getBoundingClientRect();
          const dist = Math.hypot(event.clientX - (rect.left + rect.width / 2), event.clientY - (rect.top + rect.height / 2));
          if (dist < best) {
            best = dist;
            closest = i;
          }
        });
      }
      if (closest !== drag.over) {
        drag.over = closest;
        setOverIndex(closest === drag.index ? null : closest);
      }
    };

    const onUp = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      const shouldReorder = drag.dragging && drag.over !== null && drag.over !== drag.index;
      const from = drag.index;
      const to = drag.over;
      cleanup();
      if (shouldReorder) onReorder(from, to!);
    };

    const onCancel = (event: PointerEvent) => {
      if (dragRef.current?.pointerId === event.pointerId) cleanup();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  return { dragIndex, overIndex, onPointerDown };
}
