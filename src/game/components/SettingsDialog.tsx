import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useI18n, type Locale } from '../../i18n';
import { useEffects } from '../effects/EffectsProvider';
import { useMusic } from '../audio/MusicProvider';
import type { MotionPreference } from '../effects/motion';

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const { t, locale, setLocale } = useI18n();
  const { preference, setPreference } = useEffects();
  const music = useMusic();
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
          const targets = panelRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex="0"]');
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
        <fieldset>
          <legend>{t('music.title')}</legend>
          <div className="effects-motion-options music-toggle-options">
            <button type="button" aria-pressed={music.enabled} onClick={() => music.setEnabled(true)}>{t('music.on')}</button>
            <button type="button" aria-pressed={!music.enabled} onClick={() => music.setEnabled(false)}>{t('music.off')}</button>
          </div>
          <label className="music-volume-label" htmlFor="music-volume">{t('music.volume')} <output>{Math.round(music.volume * 100)}%</output></label>
          <input id="music-volume" className="music-volume-slider" type="range" min="0" max="100" step="1" value={Math.round(music.volume * 100)} onChange={event => music.setVolume(Number(event.target.value) / 100)} />
          <p aria-live="polite">{!music.enabled || music.volume === 0 ? t('music.muted')
            : music.status === 'error' ? t('music.error')
              : music.status === 'blocked' ? t('music.blocked')
                : music.status === 'loading' ? t('music.loading')
                  : music.status === 'playing' && music.cue ? t('music.playing', { title: t(`music.tracks.${music.cue}`) })
                    : t('music.hint')}</p>
        </fieldset>
        <button type="button" className="menu-settings-close" onClick={onClose}>{t('menu.close')}</button>
      </section>
    </div>
  );
}
