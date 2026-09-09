import { useEffect, useRef } from 'react';
import { useEffects } from '../effects/EffectsProvider';
import { createStars, starCount, starPosition, type AmbientStar } from '../effects/ambient';

type StarBackgroundProps = { variant?: 'default' | 'menu'; suspended?: boolean };

export function StarBackground({ variant = 'default', suspended = false }: StarBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const elapsedRef = useRef(0);
  const starsRef = useRef<AmbientStar[]>([]);
  const { reducedMotion, pageVisible } = useEffects();

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    let width = 1;
    let height = 1;
    let animationFrame = 0;
    let previousTime = 0;
    let previousPaint = 0;
    const frameInterval = 1000 / (variant === 'menu' ? 30 : 24);
    const animate = !reducedMotion && pageVisible && !suspended;

    function paint() {
      const seconds = elapsedRef.current;
      context!.clearRect(0, 0, width, height);
      for (const star of starsRef.current) {
        const position = starPosition(star, seconds);
        const light = reducedMotion ? 0.7 : 0.52 + Math.sin(seconds * star.frequency + star.phase) * 0.25;
        context!.fillStyle = `rgba(${variant === 'menu' ? '167,211,240' : star.warm ? '214,189,145' : '163,202,209'},${star.opacity * light})`;
        context!.beginPath();
        context!.arc(position.x * width, position.y * height, star.radius, 0, Math.PI * 2);
        context!.fill();
      }
    }

    function resize() {
      const bounds = canvas!.getBoundingClientRect();
      width = Math.max(1, bounds.width);
      height = Math.max(1, bounds.height);
      const ratio = Math.min(width <= 760 || reducedMotion ? 1.5 : 2, window.devicePixelRatio || 1);
      canvas!.width = Math.round(width * ratio);
      canvas!.height = Math.round(height * ratio);
      context!.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = starCount(width, height, variant === 'menu');
      if (starsRef.current.length < count) starsRef.current.push(...createStars(count - starsRef.current.length));
      starsRef.current.length = count;
      paint();
    }

    function frame(now: number) {
      if (previousTime) elapsedRef.current += Math.min(now - previousTime, 100) / 1000;
      previousTime = now;
      if (now - previousPaint >= frameInterval) {
        previousPaint = now - (now - previousPaint) % frameInterval;
        paint();
      }
      animationFrame = requestAnimationFrame(frame);
    }

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    if (animate) animationFrame = requestAnimationFrame(frame);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(animationFrame);
    };
  }, [pageVisible, reducedMotion, suspended, variant]);

  return (
    <>
      <div className={`star-field star-field-${variant}`} data-suspended={suspended || undefined} aria-hidden="true">
        <canvas ref={canvasRef} className="star-canvas" data-static={reducedMotion || suspended || !pageVisible || undefined} />
        <span className="star-field-scan" />
      </div>
      <div className="comm-overlay pointer-events-none" aria-hidden />
    </>
  );
}
