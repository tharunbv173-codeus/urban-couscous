/**
 * MODULE 8: NOTIFICATION SYSTEM & AUDIO SYNTHESIZER
 * Implements Web Audio API alert tones, Web Speech synthesis voice prompts,
 * and high-priority visual toast alerts.
 */

class NotificationManager {
  constructor() {
    this.soundEnabled = true;
    this.audioCtx = null;
    this.speechSynth = window.speechSynthesis || null;
    this.lastSpokenText = "";
    this.lastSpokenTime = 0;

    this.initAudioContext();
    this.bindEvents();
  }

  initAudioContext() {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new AudioContext();
    } catch (e) {
      console.warn("Web Audio API not supported:", e);
    }
  }

  ensureAudioReady() {
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
  }

  bindEvents() {
    const btnSound = document.getElementById('btn-sound-toggle');
    if (btnSound) {
      btnSound.addEventListener('click', () => {
        this.soundEnabled = !this.soundEnabled;
        btnSound.classList.toggle('muted', !this.soundEnabled);
        btnSound.querySelector('i').className = this.soundEnabled 
          ? 'fa-solid fa-volume-high' 
          : 'fa-solid fa-volume-xmark';
        
        this.showToast(
          'info',
          'Audio Settings',
          `Sound and voice notifications ${this.soundEnabled ? 'Enabled' : 'Muted'}`
        );
        if (this.soundEnabled) {
          this.playRerouteChime();
        }
      });
    }

    // Initialize audio on first user touch / click
    document.addEventListener('click', () => this.ensureAudioReady(), { once: true });
  }

  // Synthesize warning chime (dual FM beep)
  playWarningChime() {
    if (!this.soundEnabled || !this.audioCtx) return;
    this.ensureAudioReady();

    const now = this.audioCtx.currentTime;
    const osc1 = this.audioCtx.createOscillator();
    const osc2 = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(880, now); // A5
    osc1.frequency.exponentialRampToValueAtTime(440, now + 0.35);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(660, now + 0.1);
    osc2.frequency.exponentialRampToValueAtTime(330, now + 0.4);

    gain.gain.setValueAtTime(0.25, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.45);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(this.audioCtx.destination);

    osc1.start(now);
    osc2.start(now + 0.1);
    osc1.stop(now + 0.45);
    osc2.stop(now + 0.45);
  }

  // Synthesize pleasant ascending reroute recommendation chime
  playRerouteChime() {
    if (!this.soundEnabled || !this.audioCtx) return;
    this.ensureAudioReady();

    const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6
    notes.forEach((freq, idx) => {
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      const startTime = this.audioCtx.currentTime + (idx * 0.08);

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, startTime);

      gain.gain.setValueAtTime(0.18, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.28);

      osc.connect(gain);
      gain.connect(this.audioCtx.destination);

      osc.start(startTime);
      osc.stop(startTime + 0.28);
    });
  }

  // Text-to-Speech voice alert (Web Speech API)
  speak(text, priority = false) {
    if (!this.soundEnabled || !this.speechSynth) return;

    // Prevent spamming the same speech within 8 seconds unless high priority
    const now = Date.now();
    if (!priority && text === this.lastSpokenText && (now - this.lastSpokenTime < 8000)) {
      return;
    }

    this.lastSpokenText = text;
    this.lastSpokenTime = now;

    try {
      this.speechSynth.cancel(); // Cancel any lingering speech
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.05;
      utterance.pitch = 1.0;
      utterance.volume = 0.9;
      this.speechSynth.speak(utterance);
    } catch (e) {
      console.warn("Speech synthesis error:", e);
    }
  }

  // Display Toast Notification in the UI
  showToast(type, title, message, duration = 4500) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;

    let iconClass = 'fa-solid fa-circle-info';
    if (type === 'danger') iconClass = 'fa-solid fa-triangle-exclamation';
    if (type === 'warning') iconClass = 'fa-solid fa-triangle-exclamation';
    if (type === 'success') iconClass = 'fa-solid fa-circle-check';

    toast.innerHTML = `
      <div class="toast-icon"><i class="${iconClass}"></i></div>
      <div class="toast-body">
        <div class="toast-title">${title}</div>
        <div class="toast-msg">${message}</div>
      </div>
    `;

    container.appendChild(toast);

    setTimeout(() => {
      toast.style.transition = 'all 0.4s ease';
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(100%)';
      setTimeout(() => toast.remove(), 400);
    }, duration);
  }
}

// Global instance
window.notifier = new NotificationManager();
