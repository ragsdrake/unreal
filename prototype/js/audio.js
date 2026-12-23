// Sound in two interchangeable sets: synthesized from the recipes in DT_Sounds, or recorded (ElevenLabs).
// Presentation only: nothing here touches the game rules. Unreal would look up a USoundBase by the same row names.
(function (root) {
  'use strict';

  const STORAGE_KEY = 'sib.audio.v1';
  const SILENT = 0.0001;

  function noiseBuffer(ctx) {
    if (!ctx.sibNoise) {
      ctx.sibNoise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const samples = ctx.sibNoise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    return ctx.sibNoise;
  }

  function glide(param, [from, to], start, end) {
    param.setValueAtTime(from, start);
    if (to !== from) param.exponentialRampToValueAtTime(to, end);
  }

  // Plays the layers of a recipe into `out`. With `sustain` they hold until stopped (loops).
  function renderRecipe(ctx, out, layers, when, sustain) {
    const sources = [];
    for (const layer of layers) {
      const start = when + layer.at;
      const end = start + layer.dur;
      let source;
      if (layer.wave === 'noise') {
        source = ctx.createBufferSource();
        source.buffer = noiseBuffer(ctx);
        source.loop = true;
      } else {
        source = ctx.createOscillator();
        source.type = layer.wave;
        glide(source.frequency, layer.freq, start, end);
      }
      let node = source;
      if (layer.filter) {
        const filter = ctx.createBiquadFilter();
        filter.type = layer.filter.type;
        filter.Q.value = layer.filter.q;
        glide(filter.frequency, layer.filter.freq, start, end);
        node = node.connect(filter);
      }
      const envelope = ctx.createGain();
      envelope.gain.setValueAtTime(SILENT, start);
      envelope.gain.linearRampToValueAtTime(layer.gain, start + Math.min(layer.attack || 0.008, layer.dur * 0.9));
      if (!sustain) envelope.gain.exponentialRampToValueAtTime(SILENT, end);
      node = node.connect(envelope);
      if (layer.tremolo) {
        const tremolo = ctx.createGain();
        const swing = ctx.createGain();
        const lfo = ctx.createOscillator();
        tremolo.gain.value = 1 - layer.tremolo.depth / 2;
        swing.gain.value = layer.tremolo.depth / 2;
        lfo.frequency.value = layer.tremolo.rate;
        lfo.connect(swing).connect(tremolo.gain);
        lfo.start(start);
        if (!sustain) lfo.stop(end);
        sources.push(lfo);
        node = node.connect(tremolo);
      }
      node.connect(out);
      source.start(start);
      if (!sustain) source.stop(end + 0.02);
      sources.push(source);
    }
    return sources;
  }

  // MP3 files start and end with a little silence that would be heard as a gap in a loop.
  function loopBounds(buffer) {
    const samples = buffer.getChannelData(0);
    let first = 0;
    let last = samples.length - 1;
    while (first < last && Math.abs(samples[first]) < SILENT) first++;
    while (last > first && Math.abs(samples[last]) < SILENT) last--;
    return [first / buffer.sampleRate, (last + 1) / buffer.sampleRate];
  }

  function createAudio(sounds, samples) {
    const settings = { on: true, ambience: true, volume: 0.7, set: 'synth' };
    try { Object.assign(settings, JSON.parse(localStorage.getItem(STORAGE_KEY))); } catch (error) { /* defaults */ }
    const buffers = {};
    const played = [];
    let ctx = null;
    let output = null;
    let wanted = null;
    let loop = null;

    const applyVolume = () => { if (output) output.gain.value = settings.on ? settings.volume : 0; };

    function start(id, set, sustain) {
      const sound = sounds[id];
      const level = ctx.createGain();
      level.connect(output);
      if (set === 'recorded' && buffers[id]) {
        const node = ctx.createBufferSource();
        node.buffer = buffers[id];
        level.gain.value = sound.volume * sound.sampleGain;
        node.connect(level);
        if (sustain) {
          const [from, to] = loopBounds(node.buffer);
          Object.assign(node, { loop: true, loopStart: from, loopEnd: to });
          node.start(0, from);
        } else {
          node.start();
        }
        return { level, sources: [node] };
      }
      level.gain.value = sound.volume;
      return { level, sources: renderRecipe(ctx, level, sound.synth, ctx.currentTime + 0.005, sustain) };
    }

    function stopLoop() {
      if (!loop) return;
      const { level, sources } = loop;
      level.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
      for (const node of sources) node.stop(ctx.currentTime + 0.8);
      loop = null;
    }

    // Keeps the one background loop in step with the place, the settings and the chosen set.
    function updateLoop() {
      if (!ctx) return;
      const id = settings.on && settings.ambience ? wanted : null;
      const set = settings.set === 'recorded' && buffers[id] ? 'recorded' : 'synth';
      if (loop && loop.id === id && loop.set === set) return;
      stopLoop();
      if (!id) return;
      loop = Object.assign(start(id, set, true), { id, set });
      const target = loop.level.gain.value;
      loop.level.gain.setValueAtTime(0, ctx.currentTime);
      loop.level.gain.linearRampToValueAtTime(target, ctx.currentTime + 1);
    }

    function decode(id, text) {
      const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
      ctx.decodeAudioData(bytes.buffer).then((buffer) => {
        buffers[id] = buffer;
        updateLoop();
      }, () => { /* the synth version still plays */ });
    }

    // Browsers only allow sound after the player has touched the page.
    function unlock() {
      const Context = root.AudioContext || root.webkitAudioContext;
      if (!Context) return;
      if (!ctx) {
        ctx = new Context();
        output = ctx.createGain();
        // A limiter only: the sounds are already balanced against each other.
        const limiter = ctx.createDynamicsCompressor();
        Object.entries({ threshold: -4, knee: 4, ratio: 12, attack: 0.003, release: 0.15 })
          .forEach(([key, value]) => { limiter[key].value = value; });
        output.connect(limiter).connect(ctx.destination);
        applyVolume();
        for (const [id, text] of Object.entries(samples)) decode(id, text);
      }
      if (ctx.state === 'suspended' && !document.hidden) ctx.resume();
      updateLoop();
    }

    document.addEventListener('visibilitychange', () => {
      if (ctx) document.hidden ? ctx.suspend() : ctx.resume();
    });

    // `played`, `ready` and `SIB_AUDIO.current` let the headless checks see what the player would hear.
    const api = {
      settings,
      unlock,
      played,
      recorded: (id) => id in samples,
      ready: (id) => !!buffers[id],
      play(id, set) {
        // Nothing is queued for a hidden tab; it would all play at once on return.
        if (!ctx || !settings.on || !sounds[id] || document.hidden) return;
        played.push(id);
        if (played.length > 200) played.shift();
        start(id, set || settings.set, false);
      },
      loop(id) {
        wanted = id;
        updateLoop();
      },
      set(key, value) {
        settings[key] = value;
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch (error) { /* not saved */ }
        applyVolume();
        updateLoop();
      },
    };
    root.SIB_AUDIO.current = api;
    return api;
  }

  root.SIB_AUDIO = { createAudio, renderRecipe };
})(this);
