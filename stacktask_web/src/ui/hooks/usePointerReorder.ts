import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';

const DRAG_THRESHOLD = 6;

interface DragState {
  index: number;
  pointerId: number;
  startX: number;
  startY: number;
  cards: HTMLElement[];
  slots: DOMRect[];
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
    const cards = Array.from(container.querySelectorAll<HTMLElement>(itemSelector));
    if (!Number.isInteger(index) || index < 0 || index >= cards.length) return;

    const slots = cards.map((card) => card.getBoundingClientRect());
    dragRef.current = { index, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, cards, slots, dragging: false, over: index };

    const resetVisuals = () => {
      drag.cards.forEach((card) => {
        card.classList.remove(dragClass, 'reorder-shift');
        card.style.removeProperty('transform');
      });
      document.body.classList.remove('dragging-card');
    };

    const drag = dragRef.current;

    const onMove = (event: PointerEvent) => {
      const current = dragRef.current;
      if (!current || event.pointerId !== current.pointerId) return;
      const dx = event.clientX - current.startX;
      const dy = event.clientY - current.startY;
      if (!current.dragging) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        current.dragging = true;
        current.cards[current.index].classList.add(dragClass);
        current.cards.forEach((card, i) => { if (i !== current.index) card.classList.add('reorder-shift'); });
        document.body.classList.add('dragging-card');
        setDragIndex(current.index);
      }

      let to = current.index;
      let best = Infinity;
      current.slots.forEach((slot, i) => {
        const dist = Math.hypot(event.clientX - (slot.left + slot.width / 2), event.clientY - (slot.top + slot.height / 2));
        if (dist < best) {
          best = dist;
          to = i;
        }
      });
      if (to !== current.over) {
        current.over = to;
        setOverIndex(to === current.index ? null : to);
      }

      current.cards.forEach((card, i) => {
        if (i === current.index) {
          card.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
          return;
        }
        let targetSlot = i;
        if (current.index < to && i > current.index && i <= to) targetSlot = i - 1;
        else if (current.index > to && i >= to && i < current.index) targetSlot = i + 1;
        const shiftX = current.slots[targetSlot].left - current.slots[i].left;
        const shiftY = current.slots[targetSlot].top - current.slots[i].top;
        card.style.transform = shiftX || shiftY ? `translate3d(${shiftX}px, ${shiftY}px, 0)` : '';
      });
    };

    const onUp = (event: PointerEvent) => {
      const current = dragRef.current;
      if (!current || event.pointerId !== current.pointerId) return;
      const shouldReorder = current.dragging && current.over !== null && current.over !== current.index;
      const from = current.index;
      const to = current.over;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      dragRef.current = null;
      setDragIndex(null);
      setOverIndex(null);
      if (shouldReorder) {
        onReorder(from, to!);
        requestAnimationFrame(resetVisuals);
      } else {
        resetVisuals();
      }
    };

    const onCancel = (event: PointerEvent) => {
      if (dragRef.current?.pointerId === event.pointerId) {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        dragRef.current = null;
        setDragIndex(null);
        setOverIndex(null);
        resetVisuals();
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  return { dragIndex, overIndex, onPointerDown };
}
