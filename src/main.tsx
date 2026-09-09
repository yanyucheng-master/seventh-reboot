import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './game/effects/ambient.css';
import './game/effects/interaction-feedback.css';
import './game/effects/motion.css';
import App from './App.tsx';
import { initCapacitor } from './capacitor';
import { storyNodeMap } from './game/story';
import { applyMobileStoryPatches } from './game/storyPatches';

applyMobileStoryPatches(storyNodeMap);
void initCapacitor();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
