import GameApp from './game/GameApp';
import { NativeStartupSequence } from './game/components/NativeStartupSequence';
import { I18nProvider } from './i18n';
import { EffectsProvider } from './game/effects/EffectsProvider';
import { MusicProvider } from './game/audio/MusicProvider';

export default function App() {
  return (
    <I18nProvider>
      <EffectsProvider>
        <MusicProvider>
          <GameApp />
          <NativeStartupSequence />
        </MusicProvider>
      </EffectsProvider>
    </I18nProvider>
  );
}
