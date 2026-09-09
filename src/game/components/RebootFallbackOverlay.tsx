import { useEffect, useState, type CSSProperties } from 'react';
import { useI18n } from '../../i18n';
import { REBOOT_RECOVERY_DURATION_MS } from '../effects/signalCues';

const BINARY_ROWS = [
  '00111000 00110111 00111000 00110111 00111000 00110111',
  'REBOOT 08 // FRAME LOSS // EXTERNAL HANDSHAKE PRESENT',
  '01001100 01001001 01010110 01000101 00101101 00110000 00110111',
  'CACHE 0001 // LAST STABLE FRAME // READ ONLY',
  '00111000 00111000 00110111 00110111 00111000 00110111',
  'PHASE INDEX 08 > 07-DAMAGED // CRC MISMATCH',
];

type RebootFallbackOverlayProps = {
  statusText: string;
  transitionLabel: string;
};

export function RebootFallbackOverlay({ statusText, transitionLabel }: RebootFallbackOverlayProps) {
  const { t } = useI18n();
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    const startedAt = performance.now();
    const update = () => {
      const elapsed = performance.now() - startedAt;
      setPhase(elapsed >= 2800 ? 2 : elapsed >= 1100 ? 1 : 0);
    };
    const timers = [1100, 2800].map(delay => window.setTimeout(update, delay));
    return () => timers.forEach(timer => window.clearTimeout(timer));
  }, []);

  return (
    <div className="reboot-fallback-overlay" data-recovery-phase={phase} style={{ '--recovery-duration': `${REBOOT_RECOVERY_DURATION_MS}ms` } as CSSProperties} role="status" aria-live="polite">
      <div className="reboot-fallback-binary" aria-hidden="true">
        {BINARY_ROWS.map((row, index) => (
          <span key={row} style={{ '--fallback-row': index } as CSSProperties}>{row}</span>
        ))}
      </div>
      <div className="reboot-fallback-scan" aria-hidden="true" />
      <section className="reboot-fallback-core">
        <span className="reboot-fallback-kicker">AURORA / EXTERNAL CACHE RECOVERY</span>
        <div className="reboot-fallback-index" aria-label={transitionLabel}>
          <strong>08</strong>
          <i aria-hidden="true" />
          <strong>07</strong>
        </div>
        <p>{statusText}</p>
        <ol className="reboot-recovery-steps">
          {(['recoverySearch', 'recoveryLock', 'recoveryRestore'] as const).map((key, index) => (
            <li className="reboot-recovery-step" key={key} data-active={phase === index || undefined} data-complete={phase > index || undefined}>
              <span aria-hidden="true">{phase > index ? '✓' : `0${index + 1}`}</span>{t(`effects.${key}`)}
            </li>
          ))}
        </ol>
        <div className="reboot-fallback-progress" aria-hidden="true"><span /></div>
        <small>ONE-TIME HANDSHAKE CACHE / CONSUMING</small>
      </section>
      <div className="reboot-fallback-fragments" aria-hidden="true">
        <span>LIVE-07</span>
        <span>NOVA / FRAME 071</span>
        <span>RECORD DAMAGED</span>
        <span>AUTH 06 / INVALID</span>
      </div>
    </div>
  );
}
