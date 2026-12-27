export async function apiRequest(path, options = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export function subscribeEvents(channel, handlers) {
  let stopped = false;
  let pollTimer = null;
  let lastEventId = null;
  let pollingStarted = false;
  let sseErrorCount = 0;

  const es = new EventSource(`/api/events?channel=${encodeURIComponent(channel)}`);

  async function pollOnce() {
    if (stopped) return;
    try {
      const qs =
        lastEventId === null
          ? `channel=${encodeURIComponent(channel)}&mode=poll`
          : `channel=${encodeURIComponent(channel)}&mode=poll&since=${encodeURIComponent(lastEventId)}`;
      const data = await apiRequest(`/api/events?${qs}`);
      if (typeof data.lastEventId === 'number') {
        lastEventId = data.lastEventId;
      }
      if (Array.isArray(data.events)) {
        for (const ev of data.events) {
          const fn = handlers[ev.event];
          if (fn) fn(ev.payload);
        }
      }
    } catch {
      // Retry cleanly on next interval
    }
    if (!stopped) {
      pollTimer = setTimeout(pollOnce, 3500);
    }
  }

  function switchToPolling() {
    if (stopped || pollingStarted) return;
    pollingStarted = true;
    es.close();
    pollOnce();
  }

  es.addEventListener('use_polling', switchToPolling);
  es.onerror = () => {
    sseErrorCount += 1;
    if (sseErrorCount >= 2) {
      switchToPolling();
    }
  };

  for (const [eventName, fn] of Object.entries(handlers)) {
    es.addEventListener(eventName, (ev) => {
      sseErrorCount = 0;
      try {
        fn(JSON.parse(ev.data));
      } catch {
        fn(ev.data);
      }
    });
  }

  return () => {
    stopped = true;
    es.close();
    if (pollTimer) clearTimeout(pollTimer);
  };
}

export function formatINR(amount) {
  const num = Number(amount || 0);
  return `₹${Number.isInteger(num) ? num : num.toFixed(2)}`;
}

export function formatTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit'
  });
}

export function timeAgo(iso) {
  if (!iso) return '';
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m ago`;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

let audioCtx = null;

export function unlockAudio() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  } catch {
    return null;
  }
}

export const BUZZER_PRESETS = {
  swiggy_bell: {
    label: '🔔 Swiggy Ring Bell (Default)',
    type: 'triangle',
    notes: [880, 1174.66, 880, 1174.66, 1396.91],
    step: 0.13,
    dur: 0.14
  },
  urgent_siren: {
    label: '🚨 Loud Kitchen Urgent',
    type: 'sawtooth',
    notes: [987.77, 1318.51, 987.77, 1318.51, 1567.98],
    step: 0.11,
    dur: 0.12
  },
  counter_ding: {
    label: '🛎️ Classic Counter Ding-Dong',
    type: 'sine',
    notes: [1046.5, 783.99, 1046.5],
    step: 0.22,
    dur: 0.26
  },
  soft_chime: {
    label: '✨ Gentle Cafe Chime',
    type: 'sine',
    notes: [659.25, 880, 1174.66],
    step: 0.16,
    dur: 0.22
  },
  rapid_pulse: {
    label: '⚡ Busy-Hour Rapid Beep',
    type: 'square',
    notes: [1200, 1200, 1200, 1480],
    step: 0.09,
    dur: 0.08
  }
};

const BUZZER_KEY = 'freshly_buzzer_config_v1';

export function getBuzzerConfig() {
  try {
    const raw = JSON.parse(localStorage.getItem(BUZZER_KEY) || '{}');
    return {
      preset: BUZZER_PRESETS[raw.preset] ? raw.preset : 'swiggy_bell',
      volume: ['0.12', '0.26', '0.45'].includes(String(raw.volume)) ? String(raw.volume) : '0.26',
      intervalSec: [4, 8, 15].includes(Number(raw.intervalSec)) ? Number(raw.intervalSec) : 8
    };
  } catch {
    return { preset: 'swiggy_bell', volume: '0.26', intervalSec: 8 };
  }
}

export function saveBuzzerConfig(next) {
  const merged = {
    ...getBuzzerConfig(),
    ...next
  };
  localStorage.setItem(BUZZER_KEY, JSON.stringify(merged));
  return merged;
}

export function playKitchenBuzzer(overridePreset = null, overrideVolume = null) {
  const ctx = unlockAudio();
  if (!ctx) return;
  const cfg = getBuzzerConfig();
  const preset = BUZZER_PRESETS[overridePreset || cfg.preset] || BUZZER_PRESETS.swiggy_bell;
  const peakGain = Math.min(0.5, Math.max(0.05, Number(overrideVolume || cfg.volume || 0.26)));
  const now = ctx.currentTime;
  preset.notes.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = preset.type;
    osc.frequency.setValueAtTime(freq, now + i * preset.step);
    gain.gain.setValueAtTime(0.001, now + i * preset.step);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + i * preset.step + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + i * preset.step + preset.dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + i * preset.step);
    osc.stop(now + i * preset.step + preset.dur + 0.01);
  });
}

export function playOrderChime() {
  const ctx = unlockAudio();
  if (!ctx) return;
  const now = ctx.currentTime;
  [659.25, 987.77].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + i * 0.16);
    gain.gain.setValueAtTime(0.001, now + i * 0.16);
    gain.gain.exponentialRampToValueAtTime(0.2, now + i * 0.16 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.16 + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + i * 0.16);
    osc.stop(now + i * 0.16 + 0.25);
  });
}

export function sendDesktopNotification(title, body) {
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body, icon: '/images/logo.png' });
    }
  } catch {
    // Ignore unsupported environments
  }
}
