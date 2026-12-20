import {
  apiRequest,
  escapeHtml,
  formatINR,
  playKitchenBuzzer,
  sendDesktopNotification,
  subscribeEvents,
  unlockAudio
} from './api.js';
import { renderAdminPortal } from './admin.js';

const state = {
  settings: {},
  categories: [],
  menuItems: [],
  admin: null,
  buzzerEnabled: true,
  adminData: {
    tab: 'orders',
    orderFilter: 'active',
    menuSearch: '',
    orders: [],
    analytics: {
      summary: { activeOrders: 0, totalRevenue: 0, totalOrders: 0, avgOrderValue: 0 },
      itemStats: { availableItems: 0, totalItems: 0 },
      fulfillmentMix: [],
      topItems: []
    },
    promos: [],
    inquiries: []
  }
};

let adminSseStop = null;
let buzzerLoop = null;

function toast(msg, isError = false) {
  const root = document.getElementById('toast-root');
  const el = document.createElement('div');
  el.className = `toast ${isError ? 'error' : ''}`;
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

function setModal(html) {
  const root = document.getElementById('modal-root');
  if (!html) {
    root.innerHTML = '';
    return;
  }
  root.innerHTML = `<div class="backdrop" id="modal-backdrop">${html}</div>`;
  root.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.onclick = () => setModal(null);
  });
  const backdrop = document.getElementById('modal-backdrop');
  backdrop.onclick = (e) => {
    if (e.target === backdrop) setModal(null);
  };
}

function startBuzzerLoop() {
  if (buzzerLoop) return;
  buzzerLoop = setInterval(() => {
    if (!state.admin || !state.buzzerEnabled) return;
    const hasPending = state.adminData.orders.some((o) => o.status === 'pending');
    if (hasPending) {
      playKitchenBuzzer();
    }
  }, 8000);
}

function stopBuzzerLoop() {
  if (buzzerLoop) {
    clearInterval(buzzerLoop);
    buzzerLoop = null;
  }
}

function renderTopbar() {
  const topbar = document.getElementById('topbar');
  const logoUrl = state.settings.logoUrl || '';
  const pendingCount = state.adminData.orders.filter((o) => o.status === 'pending').length;

  topbar.innerHTML = `
    <div class="topbar-inner">
      <div class="brand">
        <div class="brand-badge">
          ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="Freshly Cafe" onerror="this.remove();" />` : '☕'}
        </div>
        <div>
          <div class="brand-title">Freshly Cafe — Partner Kitchen Console</div>
          <div class="brand-sub">Live Swiggy-Style Order Queue, KOT & Store Control</div>
        </div>
      </div>

      <nav class="nav-links">
        ${
          state.admin
            ? `
          <button type="button" class="nav-btn ${state.buzzerEnabled ? 'active' : ''}" id="toggle-buzzer-btn">
            ${state.buzzerEnabled ? '🔊 Buzzer ON' : '🔇 Buzzer Muted'}
          </button>
          <button type="button" class="nav-btn" id="test-buzzer-btn">🔔 Test Bell</button>
          ${
            'Notification' in window && Notification.permission !== 'granted'
              ? `<button type="button" class="nav-btn" id="enable-notif-btn">Enable Alerts</button>`
              : ''
          }
          <span class="nav-btn admin-pill">🛠️ ${escapeHtml(state.admin.name)}${pendingCount > 0 ? ` (${pendingCount} NEW)` : ''}</span>
        `
            : `<span class="nav-btn admin-pill">🔐 Staff Sign In Required</span>`
        }
      </nav>
    </div>
  `;

  const toggleBtn = document.getElementById('toggle-buzzer-btn');
  if (toggleBtn) {
    toggleBtn.onclick = () => {
      unlockAudio();
      state.buzzerEnabled = !state.buzzerEnabled;
      if (state.buzzerEnabled) playKitchenBuzzer();
      renderTopbar();
      toast(state.buzzerEnabled ? 'Kitchen order buzzer enabled.' : 'Kitchen order buzzer muted.');
    };
  }

  const testBtn = document.getElementById('test-buzzer-btn');
  if (testBtn) {
    testBtn.onclick = () => {
      unlockAudio();
      playKitchenBuzzer();
      toast('🔔 Kitchen buzzer tested!');
    };
  }

  const notifBtn = document.getElementById('enable-notif-btn');
  if (notifBtn) {
    notifBtn.onclick = async () => {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        sendDesktopNotification('Freshly Cafe Partner', 'Desktop order alerts are now enabled!');
      }
      renderTopbar();
    };
  }
}

async function refreshMenu() {
  const { categories, items } = await apiRequest('/api/menu');
  state.categories = categories;
  state.menuItems = items;
}

function connectAdminSse() {
  if (adminSseStop) adminSseStop();
  if (!state.admin) return;
  startBuzzerLoop();
  adminSseStop = subscribeEvents('admin', {
    order_created: (order) => {
      if (state.buzzerEnabled) playKitchenBuzzer();
      sendDesktopNotification(
        `New Order ${order.orderNumber}!`,
        `${order.fulfillmentType.toUpperCase()} • ${order.customerName} • ${formatINR(order.total)}`
      );
      toast(`🔔 NEW ORDER ${order.orderNumber} (${order.fulfillmentType}) — ${formatINR(order.total)}`);
      renderAdminPortal(state, ctx);
    },
    order_updated: () => {
      renderAdminPortal(state, ctx);
    },
    order_deleted: () => {
      renderAdminPortal(state, ctx);
    },
    orders_cleared: () => {
      renderAdminPortal(state, ctx);
    },
    inquiry_created: (iq) => {
      if (state.buzzerEnabled) playKitchenBuzzer();
      toast(`🎉 New Occasion Inquiry from ${iq.contact_name}`);
      renderAdminPortal(state, ctx);
    }
  });
}

async function afterAdminAuth() {
  unlockAudio();
  await refreshMenu();
  connectAdminSse();
  renderTopbar();
}

function afterAdminLogout() {
  if (adminSseStop) adminSseStop();
  adminSseStop = null;
  stopBuzzerLoop();
  renderTopbar();
}

const ctx = {
  toast,
  setModal,
  renderTopbar,
  refreshMenu,
  afterAdminAuth,
  afterAdminLogout
};

async function init() {
  document.addEventListener('pointerdown', () => unlockAudio(), { once: true });
  window.addEventListener('fc-sw-update', () => {
    toast('✨ New Admin Console version ready — refresh page to update.');
  });
  try {
    const [boot, menu] = await Promise.all([
      apiRequest('/api/admin/bootstrap'),
      apiRequest('/api/menu')
    ]);
    state.settings = boot.settings;
    state.categories = menu.categories;
    state.menuItems = menu.items;
    state.admin = boot.admin;

    connectAdminSse();
    renderTopbar();
    renderAdminPortal(state, ctx);
  } catch (err) {
    document.getElementById('app').innerHTML = `
      <div class="panel" style="max-width:500px;margin:40px auto;text-align:center;">
        <h2>Unable to load Freshly Cafe Admin Portal</h2>
        <p>${escapeHtml(err.message)}</p>
      </div>`;
  }
}

init();
