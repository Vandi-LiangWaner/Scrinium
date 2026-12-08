import { useRef, type MouseEvent, type PointerEvent } from "react";

/** A drag out of a card must never become an outside click. */
export function useBackdropDismiss<T extends HTMLElement>(onClose: () => void) {
  const startedOutside = useRef(false);
  const releasedOutside = useRef(false);
  return {
    onPointerDownCapture(event: PointerEvent<T>) {
      startedOutside.current = event.button === 0 && event.target === event.currentTarget;
      releasedOutside.current = false;
    },
    onPointerUpCapture(event: PointerEvent<T>) {
      releasedOutside.current = startedOutside.current && event.target === event.currentTarget;
    },
    onPointerCancelCapture() {
      startedOutside.current = releasedOutside.current = false;
    },
    onClick(event: MouseEvent<T>) {
      const dismiss = startedOutside.current && releasedOutside.current && event.target === event.currentTarget;
      startedOutside.current = releasedOutside.current = false;
      if (dismiss) onClose();
    },
  };
}
