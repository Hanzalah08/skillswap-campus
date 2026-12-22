import { useEffect, useRef } from 'react';

export function HoneycombBackdrop() {
  const glow = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const layer = glow.current!;
    const enabled = window.matchMedia('(any-pointer: fine) and (prefers-reduced-motion: no-preference)');
    let frame = 0;
    let x = 0;
    let y = 0;

    function hide() {
      cancelAnimationFrame(frame);
      frame = 0;
      layer.style.opacity = '0';
    }

    function move(event: PointerEvent) {
      if (event.pointerType === 'touch') return;
      x = event.clientX;
      y = event.clientY;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        layer.style.backgroundPosition = (x - 180) + 'px ' + (y - 180) + 'px';
        layer.style.opacity = '1';
      });
    }

    function sync() {
      if (enabled.matches) window.addEventListener('pointermove', move, { passive: true });
      else {
        window.removeEventListener('pointermove', move);
        hide();
      }
    }

    sync();
    enabled.addEventListener('change', sync);
    document.documentElement.addEventListener('pointerleave', hide);
    window.addEventListener('blur', hide);
    return () => {
      hide();
      enabled.removeEventListener('change', sync);
      window.removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('pointerleave', hide);
      window.removeEventListener('blur', hide);
    };
  }, []);

  return (
    <div className="honeycomb" aria-hidden="true">
      <div ref={glow} className="honeycomb-glow" />
    </div>
  );
}
