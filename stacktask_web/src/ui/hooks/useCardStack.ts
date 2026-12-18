import { useEffect, useMemo, useRef, useState } from 'react';
import type { TaskCard } from '../../core/models';

const SLOT_HEIGHT = 92;
const HOLD_DELAY_MS = 280;

export function computeStackTargetIndex(from: number, dy: number, count: number, slot = SLOT_HEIGHT) {
  if (count <= 0) return 0;
  const raw = from + Math.round(dy / slot);
  return Math.max(0, Math.min(count - 1, raw));
}

interface DragState {
  id: string;
  pointerId: number;
  startY: number;
  dy: number;
  fromIndex: number;
}

export function useCardStack(tasks: TaskCard[], onCommitMove: (from: number, to: number) => void) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const [announce, setAnnounce] = useState('');
  const holdTimer = useRef<number | null>(null);
  const holdArmedId = useRef<string | null>(null);
  const suppressClick = useRef(false);

  const maxVisible = Math.min(tasks.length, 4);

  useEffect(() => () => { if (holdTimer.current) window.clearTimeout(holdTimer.current); }, []);

  function clearHold() {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    holdTimer.current = null;
    holdArmedId.current = null;
  }

  function startHold(taskId: string, pointerId: number, startY: number, fromIndex: number, target: HTMLElement) {
    clearHold();
    holdArmedId.current = taskId;
    holdTimer.current = window.setTimeout(() => {
      if (holdArmedId.current !== taskId) return;
      target.setPointerCapture?.(pointerId);
      suppressClick.current = true;
      setDrag({ id: taskId, pointerId, startY, dy: 0, fromIndex });
      setAnnounce('Reorder mode. Drag up or down, release to place.');
    }, HOLD_DELAY_MS);
  }

  function isInteractive(target: EventTarget | null) {
    const el = target as HTMLElement | null;
    return !!el?.closest?.('button, input, select, textarea, a, [data-no-drag]');
  }

  function onPointerDown(taskId: string, index: number, e: React.PointerEvent) {
    if (e.button !== 0) return;
    if (isInteractive(e.target)) return;
    startHold(taskId, e.pointerId, e.clientY, index, e.currentTarget as HTMLElement);
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!drag) {
      if (holdArmedId.current && Math.abs(e.movementY) > 8) clearHold();
      return;
    }
    if (e.pointerId !== drag.pointerId) return;
    setDrag({ ...drag, dy: e.clientY - drag.startY });
  }

  function onPointerUp(e: React.PointerEvent) {
    clearHold();
    if (!drag || e.pointerId !== drag.pointerId) return;
    const to = computeStackTargetIndex(drag.fromIndex, drag.dy, tasks.length);
    const from = drag.fromIndex;
    setDrag(null);
    if (to !== from) {
      onCommitMove(from, to);
      setAnnounce(`Moved task to position ${to + 1}.`);
    } else {
      setAnnounce('');
    }
  }

  function onPointerCancel() {
    clearHold();
    if (drag) setDrag(null);
  }

  function moveByKeyboard(from: number, to: number) {
    if (to < 0 || to >= tasks.length || from === to) return;
    onCommitMove(from, to);
    setAnnounce(`Moved task to position ${to + 1}.`);
  }

  function consumeClick() {
    const ignore = suppressClick.current;
    suppressClick.current = false;
    return ignore;
  }

  const dragTarget = drag ? computeStackTargetIndex(drag.fromIndex, drag.dy, tasks.length) : null;

  const visual = useMemo(() => {
    return tasks.map((task, index) => {
      let y = Math.min(index, maxVisible - 1) * 14;
      let opacity = index === 0 ? 1 : Math.max(0.45, 0.9 - index * 0.12);
      let z = 40 - index;
      const dragging = drag?.id === task.id;
      if (dragging) {
        y += drag.dy;
        opacity = 1;
        z = 100;
      } else if (drag && dragTarget !== null) {
        const from = drag.fromIndex;
        const to = dragTarget;
        if (from < to && index > from && index <= to) y -= 18;
        if (from > to && index >= to && index < from) y += 18;
        if (index === to && index !== from) opacity = Math.min(opacity, 0.55);
      }
      return { task, index, y, opacity, z, dragging };
    });
  }, [tasks, drag, dragTarget, maxVisible]);

  return {
    visual,
    drag,
    dragTarget,
    announce,
    maxVisible,
    handlers: { onPointerMove, onPointerUp, onPointerCancel },
    startPointerDrag: onPointerDown,
    moveByKeyboard,
    consumeClick,
  };
}
