export type AmbientStar = { x: number; y: number; speed: number; radius: number; opacity: number; phase: number; frequency: number; warm: boolean };

export function starPosition(star: AmbientStar, seconds: number) {
  return { x: star.x, y: (star.y + seconds * star.speed) % 1 };
}

export function starCount(width: number, height: number, menu: boolean) {
  return Math.round(Math.max(40, Math.min(menu ? 150 : 100, width * height / (menu ? 6500 : 9500))));
}

export function createStars(count: number, random = Math.random): AmbientStar[] {
  return Array.from({ length: count }, () => ({
    x: random(), y: random(), speed: 0.0007 + random() * 0.0022,
    radius: 0.35 + random() * 1.05, opacity: 0.2 + random() * 0.55,
    phase: random() * Math.PI * 2, frequency: 0.3 + random() * 0.7, warm: random() > 0.88,
  }));
}

export function gasFlowStrength(pressureDelta: number) {
  if (!Number.isFinite(pressureDelta)) return 0;
  return Math.min(1, Math.abs(pressureDelta) / 18);
}

export function gasParticleOpacity(lifeRatio: number, depth: number, reducedMotion: boolean) {
  const envelope = reducedMotion ? 0.85 : Math.sin(Math.PI * Math.max(0, Math.min(1, lifeRatio)));
  return envelope * (0.08 + depth * 0.2);
}
