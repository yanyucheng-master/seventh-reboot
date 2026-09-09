import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useI18n, type Locale } from '../../i18n';
import { useEffects } from '../effects/EffectsProvider';
import type { MotionPreference } from '../effects/motion';

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const { t, locale, setLocale } = useI18n();
  const { preference, setPreference } = useEffects();
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = document.activeElement;
    closeRef.current?.focus();
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);

  return (
    <div className="menu-settings-overlay" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section
        ref={panelRef}
        className="menu-settings-panel effects-settings-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-settings-title"
        onKeyDown={event => {
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); }
          if (event.key !== 'Tab') return;
          const targets = panelRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
          if (!targets?.length) return;
          const first = targets[0];
          const last = targets[targets.length - 1];
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
          if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }}
      >
        <div className="effects-settings-heading">
          <div><span>AURORA / LOCAL SETTINGS</span><h2 id="game-settings-title">{t('menu.settings')}</h2></div>
          <button ref={closeRef} type="button" className="effects-settings-dismiss" onClick={onClose} aria-label={t('menu.close')}><X size={18} aria-hidden /></button>
        </div>
        <fieldset>
          <legend>{t('menu.language')}</legend>
          <div className="menu-settings-languages">
            {(['zh-CN', 'en-US'] as Locale[]).map(code => (
              <button type="button" key={code} onClick={() => setLocale(code)} aria-pressed={locale === code} className={locale === code ? 'menu-settings-language-active' : ''}>
                {t(code === 'zh-CN' ? 'menu.languageZh' : 'menu.languageEn')}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>{t('effects.motion')}</legend>
          <div className="effects-motion-options">
            {(['system', 'full', 'reduced'] as MotionPreference[]).map(mode => (
              <button type="button" key={mode} aria-pressed={preference === mode} onClick={() => setPreference(mode)}>
                {t(`effects.${mode}`)}
              </button>
            ))}
          </div>
          <p>{t('effects.motionHint')}</p>
        </fieldset>
        <button type="button" className="menu-settings-close" onClick={onClose}>{t('menu.close')}</button>
      </section>
    </div>
  );
}
