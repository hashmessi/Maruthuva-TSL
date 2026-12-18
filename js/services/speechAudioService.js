// Bilingual Speech Audio Service (Tamil தமிழ் & English)
// Server TTS (/api/tts/synthesize) played through Web Audio, then browser Web Speech when the server returns 503.
// Guaranteed Zero-Overlap Single-Stream Audio Engine with Monotonic Session Tokens

export class SpeechAudioService {
  constructor() {
    this.synthesis = window.speechSynthesis || null;
    this.voices = [];
    this.tamilVoice = null;
    this.englishVoice = null;
    this.isMuted = false;
    this.speechRate = 0.95;
    this.speechPitch = 1.0;
    this.languageMode = 'both'; // 'ta' (Tamil only), 'en' (English only), 'both' (Bilingual)
    this.audioElement = new Audio(); // Fallback streaming audio
    this.speaker = 'kavya'; // sent to /api/tts/synthesize; server reports speaker_applied
    this.lastSpeech = null; // { engine, ms, cached } of the most recent utterance
    this.speechInfoListeners = [];

    // Web Audio API Engine & Strict Session Generation Counter (Prevents All Audio Overlaps)
    this.audioCtx = null;
    this.currentSourceNode = null;
    this.bilingualTimer = null;
    this.activeSessionId = 0;

    // Speech Recognition (STT for Doctor Voice Input)
    this.recognition = null;
    this.isListening = false;
    this.recognitionLanguage = 'ta-IN';
    this.sttAvailable = false; // server STT (Sarvam) configured; else browser recognition
    this.rec = null; // active server-STT recording: { recorder, stream, timer, stopRequested }
    fetch('/api/health').then((r) => r.json()).then((h) => { this.sttAvailable = h && h.stt === true; }).catch(() => {});

    this.initVoices();
    this.initSpeechRecognition();

    // Unlock Web Audio API & Audio Elements on ANY user interaction
    const userUnlocker = () => this.unlockAudio();
    ['click', 'touchstart', 'keydown', 'pointerdown'].forEach(evt => {
      document.addEventListener(evt, userUnlocker, { passive: true });
    });
  }

  initVoices() {
    if (!this.synthesis) return;

    const loadVoices = () => {
      this.voices = this.synthesis.getVoices();

      // Find Tamil voice
      this.tamilVoice = this.voices.find(v => {
        const lang = (v.lang || '').toLowerCase();
        const name = (v.name || '').toLowerCase();
        return lang === 'ta-in' || lang === 'ta_in' || lang === 'ta-lk' || lang === 'ta-sg' || lang.startsWith('ta') ||
               name.includes('tamil') || name.includes('தமிழ்') || name.includes('vani') || name.includes('valluvar');
      }) || null;

      // Find English voice
      this.englishVoice = this.voices.find(v => v.lang === 'en-IN') ||
                          this.voices.find(v => v.lang === 'en-GB') ||
                          this.voices.find(v => v.lang.startsWith('en')) || null;
    };

    loadVoices();
    if (this.synthesis.onvoiceschanged !== undefined) {
      this.synthesis.onvoiceschanged = loadVoices;
    }
  }

  initSpeechRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      this.recognition = new SpeechRecognition();
      this.recognition.continuous = false;
      this.recognition.interimResults = true;
      this.recognition.lang = this.recognitionLanguage;
    }
  }

  setLanguageMode(mode) {
    if (mode === 'ta' || mode === 'en' || mode === 'both') {
      this.languageMode = mode;
    }
  }

  setSpeaker(id) {
    if (typeof id === 'string' && id.trim()) this.speaker = id.trim().toLowerCase();
  }

  // cb({ engine: 'sarvam'|'google_translate_tts'|'indicf5_local'|'os_voice'|'cache'|'browser'|'none', ms, cached })
  onSpeechInfo(cb) {
    if (typeof cb === 'function') this.speechInfoListeners.push(cb);
  }

  _reportSpeech(engine, t0, cached = false) {
    this.lastSpeech = { engine, ms: Math.round(performance.now() - t0), cached: !!cached };
    this.speechInfoListeners.forEach((cb) => {
      try { cb(this.lastSpeech); } catch (e) { console.warn('[SpeechAudioService] onSpeechInfo listener failed:', e); }
    });
  }

  // Ensure AudioContext is instantiated and running (Audio Autoplay Policy Unblocker)
  initAudioContext() {
    if (!this.audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.audioCtx = new AudioCtx();
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  // Explicit user-gesture audio unlocker
  unlockAudio() {
    try {
      const ctx = this.initAudioContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      if (this.synthesis && this.synthesis.paused) {
        this.synthesis.resume();
      }
      const master = document.getElementById('masterAudioPlayer') || this.audioElement;
      if (master && master.paused && !master.src) {
        master.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQQAAAAAAA==';
        master.play().then(() => { master.pause(); master.currentTime = 0; master.src = ''; }).catch(() => {});
      }
    } catch (e) {}
  }

  /**
   * Immediately stops and silences all currently playing audio streams.
   * Crucially clears all event listeners and timers so cancelled speech never fires callbacks.
   */
  stopAudio(resetSession = false) {
    if (this.bilingualTimer) {
      clearTimeout(this.bilingualTimer);
      this.bilingualTimer = null;
    }

    if (resetSession) {
      this.activeSessionId++;
    }

    // Silence Web Audio source node without triggering its onended handler!
    if (this.currentSourceNode) {
      try {
        this.currentSourceNode.onended = null; // Detach before stop to prevent cascading callback!
        this.currentSourceNode.stop(0);
        this.currentSourceNode.disconnect();
      } catch (e) {}
      this.currentSourceNode = null;
    }

    // Silence DOM audio elements
    const master = document.getElementById('masterAudioPlayer');
    if (master) {
      try {
        master.onended = null;
        master.onerror = null;
        master.pause();
        master.currentTime = 0;
      } catch (e) {}
    }

    if (this.audioElement) {
      try {
        this.audioElement.onended = null;
        this.audioElement.onerror = null;
        this.audioElement.pause();
        this.audioElement.currentTime = 0;
      } catch (e) {}
    }

    // Silence Web Speech API
    if (window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch (e) {}
    }

  }

  /**
   * Play audio data (Base64 WAV / MP3 or data URI) with Web Audio API.
   * Protected against stale session overwrites and overlap races.
   * Returns true if audio playback succeeded, false otherwise.
   */
  async playAudioBufferOrUri(audioPayload, onEndCallback = null, session = null) {
    if (this.isMuted || !audioPayload) {
      if (onEndCallback) onEndCallback();
      return false;
    }

    // Check session freshness
    if (session && session !== this.activeSessionId) {
      return false; // Stale session, discard!
    }

    this.unlockAudio();
    this.stopAudio(false); // Silence previous audio without bumping current session

    let finished = false;
    const finish = () => {
      if (!finished) {
        finished = true;
        if (session && session !== this.activeSessionId) {
          return; // Superseded by a newer session, do not trigger chained callbacks!
        }
        if (onEndCallback) onEndCallback();
      }
    };

    // Clean base64 string
    let base64 = audioPayload;
    if (base64.startsWith('data:')) {
      const commaIdx = base64.indexOf(',');
      if (commaIdx !== -1) {
        base64 = base64.substring(commaIdx + 1);
      }
    }

    // MIME type detection
    let mimeType = 'audio/wav';
    if (audioPayload.startsWith('data:audio/mpeg') || audioPayload.startsWith('data:audio/mp3')) {
      mimeType = 'audio/mpeg';
    } else if (
      base64.startsWith('//u') ||
      base64.startsWith('//v') ||
      base64.startsWith('//w') ||
      base64.startsWith('SUQz') ||
      base64.startsWith('/+M') ||
      base64.startsWith('//O')
    ) {
      mimeType = 'audio/mpeg';
    } else if (base64.startsWith('UklGR')) {
      mimeType = 'audio/wav';
    }

    // TIER A: Web Audio API (Primary - Zero latency, immune to transient gesture timeouts)
    try {
      const ctx = this.initAudioContext();
      if (ctx) {
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }

        if (session && session !== this.activeSessionId) {
          return false; // Abort if invalidated while resuming context
        }

        const binaryString = window.atob(base64);
        const len = binaryString.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          bytes[i] = binaryString.charCodeAt(i);
        }

        // decodeAudioData seamlessly parses WAV / MP3 array buffers
        const audioBuffer = await new Promise((resolve, reject) => {
          ctx.decodeAudioData(bytes.buffer.slice(0), resolve, reject);
        });

        if (session && session !== this.activeSessionId) {
          return false; // Abort if superseded while decoding audio
        }

        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(ctx.destination);
        this.currentSourceNode = source;

        source.onended = () => {
          if (session && session !== this.activeSessionId) {
            return;
          }
          this.currentSourceNode = null;
          finish();
        };

        source.start(0);
        return true;
      }
    } catch (webAudioErr) {
      console.warn('[SpeechAudioService] Web Audio decode error, trying HTMLAudio fallback:', webAudioErr);
    }

    // TIER B: HTMLAudioElement with Data URI
    try {
      if (session && session !== this.activeSessionId) {
        return false;
      }

      const dataUri = audioPayload.startsWith('data:') ? audioPayload : `data:${mimeType};base64,${base64}`;
      const master = document.getElementById('masterAudioPlayer') || this.audioElement;
      if (master) {
        master.pause();
        master.currentTime = 0;
        master.src = dataUri;
        master.onended = () => {
          if (session && session !== this.activeSessionId) return;
          finish();
        };
        master.onerror = (err) => {
          console.warn('[SpeechAudioService] HTMLAudio element playback error:', err);
          finish();
        };
        const playPromise = master.play();
        if (playPromise !== undefined) {
          await playPromise;
        }
        return true;
      }
    } catch (e) {
      console.warn('[SpeechAudioService] HTMLAudio element error:', e);
    }

    finish();
    return false;
  }

  // Alias for backward compatibility
  playAudioUri(uri, onEndCallback = null) {
    return this.playAudioBufferOrUri(uri, onEndCallback);
  }

  _cleanText(text) {
    const clean = (text || '').replace(/<[^>]*>/g, '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
    if (clean.length <= 490) return clean;
    const head = clean.slice(0, 490);
    if (clean[490] === ' ') return head;
    const lastSpace = head.lastIndexOf(' ');
    return lastSpace > 0 ? head.slice(0, lastSpace) : head; // never cut mid-word
  }

  // One path for both languages: server TTS, then browser voice on 503/failure.
  async _speak(text, lang, onEndCallback = null, session = null) {
    if (this.isMuted || !text) {
      if (onEndCallback) onEndCallback();
      return;
    }
    const mySession = session || ++this.activeSessionId;
    this.unlockAudio();
    this.stopAudio(false);

    const clean = this._cleanText(text);
    if (!clean) {
      if (onEndCallback) onEndCallback();
      return;
    }

    const t0 = performance.now();
    try {
      const resp = await fetch('/api/tts/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: clean, lang, speaker: this.speaker })
      });
      if (mySession !== this.activeSessionId) return; // superseded during fetch
      if (resp.ok) {
        const data = await resp.json();
        const payload = data && (data.audio_base64 || data.audio_data_uri);
        if (payload && await this.playAudioBufferOrUri(payload, onEndCallback, mySession)) {
          this._reportSpeech(data.engine, t0, data.cached);
          return;
        }
      } // 503 = no server voice: fall through to the browser voice
    } catch (apiErr) {
      console.warn('[SpeechAudioService] Server TTS error:', apiErr);
    }
    if (mySession !== this.activeSessionId) return;
    this._speakBrowser(clean, lang, onEndCallback, mySession, t0);
  }

  _findVoice(lang) {
    if (!this.synthesis) return null;
    if (lang === 'ta' ? !this.tamilVoice : !this.englishVoice) this.initVoices();
    return lang === 'ta' ? this.tamilVoice : this.englishVoice;
  }

  // Web Speech fallback. Reports engine 'none' when this device has no voice for the language.
  _speakBrowser(clean, lang, onEndCallback, session, t0) {
    const voice = this._findVoice(lang);
    if (!this.synthesis || !voice) {
      this._reportSpeech('none', t0);
      if (onEndCallback) onEndCallback();
      return;
    }
    try {
      if (this.synthesis.paused) this.synthesis.resume();
      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.lang = lang === 'ta' ? 'ta-IN' : 'en-IN';
      utterance.rate = lang === 'ta' ? 0.90 : (this.speechRate || 0.95);
      utterance.voice = voice;
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        if (session && session !== this.activeSessionId) return;
        if (onEndCallback) onEndCallback();
      };
      utterance.onstart = () => this._reportSpeech('browser', t0);
      utterance.onend = done;
      utterance.onerror = done;
      this.synthesis.speak(utterance);
    } catch (e) {
      console.warn('[SpeechAudioService] Web Speech error:', e);
      this._reportSpeech('none', t0);
      if (onEndCallback) onEndCallback();
    }
  }

  speakTamil(text, onEndCallback = null, session = null) {
    return this._speak(text, 'ta', onEndCallback, session);
  }

  speakEnglish(text, onEndCallback = null, session = null) {
    return this._speak(text, 'en', onEndCallback, session);
  }

  // Smart Bilingual Audio Controller: Zero-Overlap, Monotonically Sequenced
  speakBilingual(tamilText, englishText) {
    if (this.isMuted) return;

    // Increment session ID to completely invalidate any previously running speech or pending timers
    const session = ++this.activeSessionId;
    this.stopAudio(false);
    this.unlockAudio();

    if (this.languageMode === 'ta') {
      // Tamil Only
      this.speakTamil(tamilText, null, session);
    } else if (this.languageMode === 'en') {
      // English Only
      this.speakEnglish(englishText, null, session);
    } else {
      // Both: Speaks Tamil first, then English sequentially with guaranteed session safety
      if (tamilText) {
        this.speakTamil(tamilText, () => {
          // Check if user has clicked something else during Tamil playback
          if (session !== this.activeSessionId || this.isMuted) {
            return;
          }
          if (englishText) {
            this.bilingualTimer = setTimeout(() => {
              if (session !== this.activeSessionId || this.isMuted) {
                return;
              }
              this.speakEnglish(englishText, null, session);
            }, 260);
          }
        }, session);
      } else if (englishText) {
        this.speakEnglish(englishText, null, session);
      }
    }
  }

  // Start Doctor Speech-to-Text
  startListening(language = 'ta-IN', onResultCallback, onEndCallback, onErrorCallback) {
    if (this.sttAvailable && window.MediaRecorder && navigator.mediaDevices?.getUserMedia) {
      return this._startServerStt(language, onResultCallback, onEndCallback, onErrorCallback);
    }
    // Re-initialize recognition instance to clear any stalled internal states
    this.initSpeechRecognition();

    if (!this.recognition) {
      if (onErrorCallback) onErrorCallback('Speech recognition is not supported in this browser.');
      return false;
    }

    if (this.isListening) {
      this.stopListening();
    }

    this.recognitionLanguage = language;
    this.recognition.lang = language;

    // Proactively request microphone access if supported
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
        stream.getTracks().forEach((track) => track.stop());
      }).catch((e) => {
        console.warn('[SpeechAudioService] getUserMedia mic check:', e);
      });
    }

    this.recognition.onresult = (event) => {
      let finalTranscript = '';
      let interimTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        } else {
          interimTranscript += event.results[i][0].transcript;
        }
      }

      if (onResultCallback) {
        onResultCallback({
          final: finalTranscript.trim(),
          interim: interimTranscript.trim(),
          isFinal: finalTranscript.trim().length > 0
        });
      }
    };

    this.recognition.onerror = (event) => {
      this.isListening = false;
      if (event.error === 'aborted') return; // our own restart, not a failure
      if (onErrorCallback) onErrorCallback(event.error);
    };

    this.recognition.onend = () => {
      this.isListening = false;
      if (onEndCallback) onEndCallback();
    };

    try {
      this.recognition.start();
      this.isListening = true;
      return true;
    } catch (e) {
      console.error('Speech recognition start failed:', e);
      this.isListening = false;
      if (onErrorCallback) onErrorCallback(e.message || 'start_failed');
      return false;
    }
  }

  // Record up to 15 s (or until stopListening), POST the audio to /api/stt, always release the mic.
  _startServerStt(language, onResult, onEnd, onError) {
    if (this.isListening) this.stopListening();
    const rec = { recorder: null, stream: null, timer: null, stopRequested: false };
    this.rec = rec;
    this.isListening = true;
    const release = () => {
      clearTimeout(rec.timer);
      rec.stream?.getTracks().forEach((t) => t.stop());
      if (this.rec === rec) { this.rec = null; this.isListening = false; }
    };
    const fail = (code) => { release(); if (onError) onError(code); if (onEnd) onEnd(); };
    navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
      rec.stream = stream;
      if (rec.stopRequested) return fail('no-speech');
      const chunks = [];
      const recorder = new MediaRecorder(stream);
      rec.recorder = recorder;
      recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      recorder.onerror = () => fail('stt_failed');
      recorder.onstop = async () => {
        release();
        if (!chunks.length) { if (onError) onError('no-speech'); if (onEnd) onEnd(); return; }
        try {
          const type = (recorder.mimeType || 'audio/webm').split(';')[0];
          const resp = await fetch(`/api/stt?lang=${encodeURIComponent(language)}`, {
            method: 'POST', headers: { 'Content-Type': type }, body: new Blob(chunks, { type })
          });
          const data = resp.ok ? await resp.json() : null;
          if (!data || data.success !== true) throw new Error('stt_failed');
          if (!data.transcript) { if (onError) onError('no-speech'); }
          else if (onResult) onResult({ final: data.transcript, interim: '', isFinal: true });
        } catch (e) {
          if (onError) onError('stt_failed');
        }
        if (onEnd) onEnd();
      };
      recorder.start();
      rec.timer = setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, 15000);
    }).catch((e) => fail(e && e.name === 'NotAllowedError' ? 'not-allowed' : 'stt_failed'));
    return true;
  }

  stopListening() {
    if (this.rec) {
      this.rec.stopRequested = true;
      if (this.rec.recorder?.state === 'recording') this.rec.recorder.stop();
      return;
    }
    if (this.recognition) {
      try { // stop() (not abort()) so the last words still produce a final result
        this.recognition.stop();
      } catch (e) {}
      this.isListening = false;
    }
  }

  toggleMute() {
    this.isMuted = !this.isMuted;
    if (this.isMuted) {
      this.stopAudio(true);
    }
    return this.isMuted;
  }

  setSpeechRate(rate) {
    this.speechRate = Math.max(0.5, Math.min(2.0, rate));
  }
}
