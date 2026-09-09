import GameApp from './game/GameApp';
import { NativeStartupSequence } from './game/components/NativeStartupSequence';
import { I18nProvider } from './i18n';
import { EffectsProvider } from './game/effects/EffectsProvider';

export default function App() {
  return (
    <I18nProvider>
      <EffectsProvider>
        <GameApp />
        <NativeStartupSequence />
      </EffectsProvider>
    </I18nProvider>
  );
}
