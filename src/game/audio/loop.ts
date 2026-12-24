/** Soften codec-edge discontinuities after decoding, without padding the loop with silence. */
export function softenLoopBoundary(buffer: AudioBuffer) {
  const frames = Math.min(Math.round(buffer.sampleRate * 0.005), Math.floor(buffer.length / 4));
  if (frames < 2) return;
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < frames; i++) {
      const gain = 0.5 - 0.5 * Math.cos(Math.PI * i / (frames - 1));
      data[i] *= gain;
      data[data.length - 1 - i] *= gain;
    }
  }
}
