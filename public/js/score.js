// One transport per page. Only the current voice and its fading predecessor hold decoded audio.
export class Score {
  constructor(context, destination) {
    this.ctx = context;
    this.out = context.createGain();
    this.out.connect(destination);
    this.request = 0;
  }
  volume(value) { this.out.gain.setTargetAtTime(value, this.ctx.currentTime, 0.035); }
  fade(seconds) {
    if (!this.voice) return;
    const { source, gain } = this.voice, now = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, seconds / 5);
    source.stop(now + seconds);
    this.voice = null;
  }
  async play(file, { loop = false, offset = 0, fade = 0.6, level = 1, end = 0 } = {}) {
    const request = ++this.request;
    this.pending?.abort();
    if (!file) { this.fade(fade); return; }
    const controller = this.pending = new AbortController();
    try {
      let buffer = this.voice?.file === file && this.voice.source.buffer;
      if (!buffer) {
        const response = await fetch('/music/' + file + '.mp3', { signal: controller.signal });
        if (!response.ok) throw Error('Missing music');
        buffer = await this.ctx.decodeAudioData(await response.arrayBuffer());
      }
      if (request !== this.request) return;
      const source = this.ctx.createBufferSource(), gain = this.ctx.createGain();
      source.buffer = buffer;
      source.loop = loop;
      if (end) source.loopEnd = end;
      source.connect(gain).connect(this.out);
      const now = this.ctx.currentTime;
      this.fade(fade);
      gain.gain.value = fade ? 0 : level;
      if (fade) gain.gain.setTargetAtTime(level, now, fade / 4);
      source.start(now, offset);
      this.voice = { file, source, gain, now, offset };
      source.onended = () => { if (this.voice?.source === source) this.voice = null; };
      return now;
    } catch {
      if (request === this.request) this.fade(0.3);
    }
  }
}

export function matchCue(joined, report, winner, team, waiting, dead, alive) {
  if (!joined) return '';
  if (report) return report;
  if (winner && team) return winner === team ? 'victory_theme' : 'defeat_theme';
  return waiting || dead && alive ? 'loadout' : '';
}

export class MatchMusic {
  selectKit() {
    const voice = this.score?.voice;
    if (this.cue !== 'loadout' || !voice) return;
    const gain = voice.gain.gain, now = this.score.ctx.currentTime;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(0.7, now, 0.1);
    gain.setTargetAtTime(0.48, now + 0.8, 0.5);
  }

  update(sound, cue) {
    if (!sound.ctx) return;
    if (this.score?.ctx !== sound.ctx) {
      this.score = new Score(sound.ctx, sound.mix);
      this.cue = '';
      this.level = null;
    }
    const score = this.score;
    if (this.level !== sound.level.music) {
      this.level = sound.level.music;
      score.volume(this.level);
    }
    const muted = !this.level || !sound.level.all;
    if (muted) cue = '';
    if (cue === this.cue) return;
    const previous = this.cue;
    this.cue = cue;
    if (cue === 'loadout') {
      score.play('menu_deployment', { loop:true, end:8, level:0.48, fade:0.4 });
    } else if (cue) {
      score.play(cue, { level:cue === 'defeat_theme' ? 0.9 : 0.64, fade:0.32 });
    } else if (previous === 'loadout' && score.voice?.file === 'menu_deployment' && !muted) {
      // The downbeat at eight seconds has a two-second natural tail.
      score.play('menu_deployment', { offset:8, fade:0.035, level:0.6 });
    } else score.play(null, { fade:0.3 });
  }
}
