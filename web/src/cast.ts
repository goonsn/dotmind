import { type MouseEvent, type PointerEvent, useCallback, useRef } from "react";

export type Cast = (el: HTMLElement | null, of?: (i: number) => boolean, wait?: number) => void;
/** Rest on a name in a list, or hold a finger on it, and lightning goes out to all of its dots. */
export function useCast(cast?: Cast) {
  const now = useRef({ x: 0, y: 0, at: 0, held: false });
  return useCallback((of: (i: number) => boolean) => !cast ? {} : {
    onPointerEnter: (e: PointerEvent<HTMLElement>) => { if (e.pointerType !== "touch") cast(e.currentTarget, of, 320); },
    onPointerLeave: () => cast(null),
    onPointerDown: (e: PointerEvent<HTMLElement>) => { now.current = { x: e.clientX, y: e.clientY, at: e.button ? Infinity : performance.now(), held: false }; if (e.pointerType === "touch") cast(e.currentTarget, of, 260); },
    onPointerMove: (e: PointerEvent<HTMLElement>) => { if (e.pointerType === "touch" && Math.hypot(e.clientX - now.current.x, e.clientY - now.current.y) > 9) cast(null); },
    onPointerUp: (e: PointerEvent<HTMLElement>) => { now.current.held = performance.now() - now.current.at > 400; if (e.pointerType === "touch") cast(null); },
    onPointerCancel: () => cast(null),
    onContextMenu: (e: MouseEvent) => e.preventDefault(),
    // Letting go after a hold is not a click.
    onClickCapture: (e: MouseEvent) => { if (now.current.held) { now.current.held = false; e.preventDefault(); e.stopPropagation(); } else cast(null); },
  }, [cast]);
}
