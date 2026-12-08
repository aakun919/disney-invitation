/**
 * 開封時の音。音声ファイルを使わず WebAudio で合成する。
 * 紙のこすれる音（フィルタを通したノイズ）と、小さな鐘の音（減衰する倍音）。
 * ユーザーのタップ（ジェスチャ）の中で呼ぶこと。失敗しても演出は続く。
 */
export function playOpeningSound(): void {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    if (ctx.state === "suspended") void ctx.resume();
    const now = ctx.currentTime;

    // 紙の音: 短いノイズにローパスをかけ、開きながら明るくなる
    const noiseLen = Math.floor(ctx.sampleRate * 0.4);
    const buffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / noiseLen);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(600, now);
    filter.frequency.exponentialRampToValueAtTime(2400, now + 0.3);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.05, now + 0.06);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
    noise.connect(filter).connect(noiseGain).connect(ctx.destination);
    noise.start(now);

    // 小さな鐘: E6 と B6 の倍音が静かに減衰する
    const chimeAt = now + 0.18;
    [1318.5, 1975.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      const peak = i === 0 ? 0.045 : 0.02;
      gain.gain.setValueAtTime(0.0001, chimeAt);
      gain.gain.exponentialRampToValueAtTime(peak, chimeAt + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, chimeAt + 1.6);
      osc.connect(gain).connect(ctx.destination);
      osc.start(chimeAt);
      osc.stop(chimeAt + 1.7);
    });

    window.setTimeout(() => void ctx.close().catch(() => {}), 2400);
  } catch {
    /* 音が出なくても開封演出はそのまま続く */
  }
}
