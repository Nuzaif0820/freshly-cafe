import { apiRequest, escapeHtml, formatINR, formatTime, sendDesktopNotification, unlockAudio } from './api.js';

const FOOD_CATEGORIES = new Set(['al-faham', 'shawarma', 'sandwich', 'momo', 'fried-chicken', 'pizza', 'burger', 'french-fries']);
const DRINK_CATEGORIES = new Set(['frappe', 'mocktails', 'mud-shake', 'cold-coffee', 'falooda', 'juice', 'milkshake']);

export function openCustomerAuthModal(state, ctx, initialTab = 'login', onSuccess = null) {
  let tab = initialTab;

  const renderModal = () => {
    ctx.setModal(`
      <div class="modal">
        <div class="modal-header">
          <h2>${tab === 'login' ? 'Customer Sign In' : 'Create Customer Account'}</h2>
          <button class="icon-close" data-close-modal>✕</button>
        </div>
        <div class="choice-group" style="margin-bottom:14px;">
          <button class="choice-pill ${tab === 'login' ? 'active' : ''}" data-auth-tab="login">Sign In</button>
          <button class="choice-pill ${tab === 'register' ? 'active' : ''}" data-auth-tab="register">New Account</button>
        </div>
        ${
          tab === 'login'
            ? `
          <form id="cust-login-form">
            <div class="field">
              <label>Email</label>
              <input type="email" name="email" required placeholder="you@example.com" />
            </div>
            <div class="field">
              <label>Password</label>
              <input type="password" name="password" required placeholder="••••••••" />
            </div>
            <button type="submit" class="btn btn-primary" style="width:100%;">Sign In to Order</button>
          </form>
        `
            : `
          <form id="cust-reg-form">
            <div class="field-row">
              <div class="field">
                <label>Full Name</label>
                <input type="text" name="name" required placeholder="Your full name" />
              </div>
              <div class="field">
                <label>Phone Number</label>
                <input type="tel" name="phone" required placeholder="10-digit mobile number" />
              </div>
            </div>
            <div class="field">
              <label>Email</label>
              <input type="email" name="email" required placeholder="you@example.com" />
            </div>
            <div class="field">
              <label>Password (min 6 chars)</label>
              <input type="password" name="password" required minlength="6" placeholder="Create password" />
            </div>
            <div class="field">
              <label>Default Delivery Address (optional)</label>
              <input type="text" name="defaultAddress" placeholder="Near Zoom Supermarket, Kandlur" />
            </div>
            <button type="submit" class="btn btn-primary" style="width:100%;">Create Account & Continue</button>
          </form>
        `
        }
        <p style="font-size:12px;color:var(--muted);margin:14px 0 0;text-align:center;">
          Freshly Cafe Customer Portal • Order Dine-In, Takeaway, Drive-Thru & Delivery
        </p>
      </div>
    `);

    document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
      btn.onclick = () => {
        tab = btn.dataset.authTab;
        renderModal();
      };
    });

    const loginForm = document.getElementById('cust-login-form');
    if (loginForm) {
      loginForm.onsubmit = async (e) => {
        e.preventDefault();
        try {
          const { user } = await apiRequest('/api/auth/customer/login', {
            method: 'POST',
            body: JSON.stringify({
              email: loginForm.email.value,
              password: loginForm.password.value
            })
          });
          state.customer = user;
          ctx.setModal(null);
          ctx.toast(`Welcome back, ${user.name}!`);
          await ctx.afterCustomerAuth();
          if (onSuccess) onSuccess();
        } catch (err) {
          ctx.toast(err.message, true);
        }
      };
    }

    const regForm = document.getElementById('cust-reg-form');
    if (regForm) {
      regForm.onsubmit = async (e) => {
        e.preventDefault();
        try {
          const { user } = await apiRequest('/api/auth/customer/register', {
            method: 'POST',
            body: JSON.stringify({
              name: regForm.name.value,
              phone: regForm.phone.value,
              email: regForm.email.value,
              password: regForm.password.value,
              defaultAddress: regForm.defaultAddress.value
            })
          });
          state.customer = user;
          ctx.setModal(null);
          ctx.toast(`Account created! Welcome to Freshly Cafe, ${user.name}.`);
          await ctx.afterCustomerAuth();
          if (onSuccess) onSuccess();
        } catch (err) {
          ctx.toast(err.message, true);
        }
      };
    }
  };

  renderModal();
}

function openCustomizeModal(item, state, ctx) {
  let selectedVariant = item.variants && item.variants.length ? item.variants[0].name : '';
  const selectedAddons = new Set();
  const isFood = FOOD_CATEGORIES.has(item.categorySlug);
  const isDrink = DRINK_CATEGORIES.has(item.categorySlug);
  let spiceLevel = isFood ? 'Medium' : '';
  let sweetnessLevel = isDrink ? 'Normal' : '';
  let qty = 1;
  let specialInstructions = '';

  const calcUnit = () => {
    let base = item.price;
    if (item.variants && item.variants.length) {
      const v = item.variants.find((x) => x.name === selectedVariant);
      if (v) base = v.price;
    }
    let addonCost = 0;
    if (item.addons) {
      for (const a of item.addons) {
        if (selectedAddons.has(a.name)) addonCost += a.price;
      }
    }
    return base + addonCost;
  };

  const renderModal = () => {
    const unit = calcUnit();
    ctx.setModal(`
      <div class="modal">
        <div class="modal-header">
          <div>
            <div class="diet-row">
              <span class="${item.isVeg ? 'veg-dot' : 'nonveg-dot'}"></span>
              <span style="font-size:12px;color:var(--muted);">${escapeHtml(item.categoryName)}</span>
            </div>
            <h2 style="margin-top:4px;">${escapeHtml(item.name)}</h2>
          </div>
          <button class="icon-close" data-close-modal>✕</button>
        </div>
        <img class="modal-item-banner" src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(item.name)}" />
        <p style="font-size:13px;color:var(--muted);margin-top:0;">${escapeHtml(item.description)}</p>

        ${
          item.variants && item.variants.length
            ? `
          <div class="field">
            <label>Choose Size / Style</label>
            <div class="choice-group">
              ${item.variants
                .map(
                  (v) => `
                <button type="button" class="choice-pill ${selectedVariant === v.name ? 'active' : ''}" data-variant="${escapeHtml(v.name)}">
                  ${escapeHtml(v.name)} · ${formatINR(v.price)}
                </button>`
                )
                .join('')}
            </div>
          </div>`
            : ''
        }

        ${
          item.addons && item.addons.length
            ? `
          <div class="field">
            <label>Add-ons</label>
            <div class="choice-group">
              ${item.addons
                .map(
                  (a) => `
                <button type="button" class="choice-pill ${selectedAddons.has(a.name) ? 'active' : ''}" data-addon="${escapeHtml(a.name)}">
                  + ${escapeHtml(a.name)} (${formatINR(a.price)})
                </button>`
                )
                .join('')}
            </div>
          </div>`
            : ''
        }

        ${
          isFood
            ? `
          <div class="field">
            <label>Spice Level</label>
            <div class="choice-group">
              ${['Mild', 'Medium', 'Spicy']
                .map(
                  (lvl) => `
                <button type="button" class="choice-pill ${spiceLevel === lvl ? 'active' : ''}" data-spice="${lvl}">${lvl}</button>`
                )
                .join('')}
            </div>
          </div>`
            : ''
        }

        ${
          isDrink
            ? `
          <div class="field">
            <label>Sweetness / Ice Preference</label>
            <div class="choice-group">
              ${['Normal', 'Less Sugar', 'Less Ice', 'Extra Chilled']
                .map(
                  (lvl) => `
                <button type="button" class="choice-pill ${sweetnessLevel === lvl ? 'active' : ''}" data-sweet="${lvl}">${lvl}</button>`
                )
                .join('')}
            </div>
          </div>`
            : ''
        }

        <div class="field">
          <label>Kitchen Note (optional)</label>
          <input type="text" id="cust-item-note" value="${escapeHtml(specialInstructions)}" placeholder="e.g., No onions, extra crispy, pack sauce separate" />
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:16px;">
          <div class="qty-box">
            <button type="button" id="modal-qty-dec">−</button>
            <strong>${qty}</strong>
            <button type="button" id="modal-qty-inc">+</button>
          </div>
          <button type="button" class="btn btn-primary" id="modal-add-cart" style="flex:1;">
            Add to Cart · ${formatINR(unit * qty)}
          </button>
        </div>
      </div>
    `);

    document.querySelectorAll('[data-variant]').forEach((b) => {
      b.onclick = () => {
        selectedVariant = b.dataset.variant;
        renderModal();
      };
    });
    document.querySelectorAll('[data-addon]').forEach((b) => {
      b.onclick = () => {
        const name = b.dataset.addon;
        if (selectedAddons.has(name)) selectedAddons.delete(name);
        else selectedAddons.add(name);
        renderModal();
      };
    });
    document.querySelectorAll('[data-spice]').forEach((b) => {
      b.onclick = () => {
        spiceLevel = b.dataset.spice;
        renderModal();
      };
    });
    document.querySelectorAll('[data-sweet]').forEach((b) => {
      b.onclick = () => {
        sweetnessLevel = b.dataset.sweet;
        renderModal();
      };
    });
    document.getElementById('cust-item-note').oninput = (e) => {
      specialInstructions = e.target.value;
    };
    document.getElementById('modal-qty-dec').onclick = () => {
      if (qty > 1) {
        qty -= 1;
        renderModal();
      }
    };
    document.getElementById('modal-qty-inc').onclick = () => {
      if (qty < 20) {
        qty += 1;
        renderModal();
      }
    };
    document.getElementById('modal-add-cart').onclick = () => {
      ctx.addToCart({
        menuItemId: item.id,
        itemName: item.name,
        isVeg: item.isVeg,
        variantName: selectedVariant,
        addons: Array.from(selectedAddons),
        spiceLevel,
        sweetnessLevel,
        specialInstructions: specialInstructions.trim(),
        unitPrice: unit,
        quantity: qty
      });
      ctx.setModal(null);
      ctx.toast(`Added ${qty} × ${item.name} to cart`);
    };
  };

  renderModal();
}

export async function openCartDrawer(state, ctx) {
  let quote = null;
  let quoteError = '';
  let confirmClear = false;

  const refreshQuote = async () => {
    if (state.cart.length === 0) {
      quote = null;
      quoteError = '';
      return;
    }
    try {
      quote = await apiRequest('/api/orders/quote', {
        method: 'POST',
        body: JSON.stringify({
          items: state.cart,
          fulfillmentType: state.checkout.fulfillmentType,
          promoCode: state.checkout.promoCode
        })
      });
      quoteError = '';
    } catch (err) {
      quote = null;
      quoteError = err.message;
    }
  };

  await refreshQuote();

  const renderDrawer = () => {
    const c = state.checkout;
    const customer = state.customer;
    const customerName = c.customerName || customer?.name || '';
    const customerPhone = c.customerPhone || customer?.phone || '';
    const deliveryAddress = c.deliveryAddress || customer?.defaultAddress || '';

    const freeAbove = Number(state.settings.freeDeliveryAbove || 500);
    const rawSubtotal = state.cart.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
    const remainingForFree = Math.max(0, freeAbove - rawSubtotal);
    const progressPct = Math.min(100, Math.round((rawSubtotal / freeAbove) * 100));

    ctx.setDrawer(`
      <div class="drawer">
        <div class="drawer-head">
          <h3 style="margin:0;">Your Order Cart (${state.cart.reduce((s, i) => s + i.quantity, 0)})</h3>
          <div style="display:flex;align-items:center;gap:8px;">
            ${
              state.cart.length > 0 && !confirmClear
                ? `<button type="button" class="btn btn-secondary" id="clear-cart-ask" style="padding:4px 10px;font-size:12px;">Clear cart</button>`
                : ''
            }
            <button class="icon-close" data-close-drawer>✕</button>
          </div>
        </div>
        <div class="drawer-body">
          ${
            confirmClear
              ? `<div class="status-alert warning" style="margin-bottom:12px;">
                  <span>Remove all items from cart?</span>
                  <div style="display:flex;gap:6px;">
                    <button type="button" class="btn btn-secondary" id="clear-cart-cancel" style="padding:4px 10px;font-size:12px;">Cancel</button>
                    <button type="button" class="btn btn-primary" id="clear-cart-confirm" style="padding:4px 10px;font-size:12px;">Yes, clear</button>
                  </div>
                </div>`
              : ''
          }
          ${
            state.cart.length > 0 && c.fulfillmentType === 'delivery'
              ? `<div class="delivery-progress-box">
                  ${
                    remainingForFree > 0
                      ? `Add <strong>${formatINR(remainingForFree)}</strong> more for <strong>FREE delivery</strong> (free above ${formatINR(freeAbove)})`
                      : `🎉 You've unlocked <strong>FREE home delivery</strong>!`
                  }
                  <div class="delivery-progress-track">
                    <div class="delivery-progress-fill" style="width:${progressPct}%;"></div>
                  </div>
                </div>`
              : ''
          }
          ${
            state.cart.length === 0
              ? `<div style="text-align:center;padding:40px 10px;color:var(--muted);">
                  <div style="font-size:40px;">☕</div>
                  <p>Your cart is empty. Add pizzas, burgers, momos, falooda, or Ishara Kafi!</p>
                </div>`
              : `
            <div style="margin-bottom:14px;">
              ${state.cart
                .map(
                  (line, idx) => `
                <div class="cart-line">
                  <div>
                    <div style="font-weight:700;font-size:14px;">
                      <span class="${line.isVeg ? 'veg-dot' : 'nonveg-dot'}" style="vertical-align:middle;margin-right:4px;"></span>
                      ${escapeHtml(line.itemName)}
                    </div>
                    <div style="font-size:12px;color:var(--muted);">
                      ${[
                        line.variantName,
                        ...(line.addons || []),
                        line.spiceLevel ? `Spice: ${line.spiceLevel}` : '',
                        line.sweetnessLevel ? line.sweetnessLevel : '',
                        line.specialInstructions ? `"${line.specialInstructions}"` : ''
                      ]
                        .filter(Boolean)
                        .map(escapeHtml)
                        .join(' • ')}
                    </div>
                  </div>
                  <div style="text-align:right;">
                    <div class="qty-box" style="margin-bottom:4px;">
                      <button type="button" data-cart-dec="${idx}">−</button>
                      <span>${line.quantity}</span>
                      <button type="button" data-cart-inc="${idx}">+</button>
                    </div>
                    <div style="font-weight:700;font-size:13px;">${formatINR(line.unitPrice * line.quantity)}</div>
                  </div>
                </div>`
                )
                .join('')}
            </div>

            <div class="field">
              <label>Promo Code</label>
              <div style="display:flex;gap:8px;">
                <input type="text" id="promo-input" value="${escapeHtml(c.promoCode)}" placeholder="FRESHLY10 or FALOODA20" />
                <button type="button" class="btn btn-secondary" id="apply-promo-btn">Apply</button>
              </div>
              ${quoteError ? `<div style="color:var(--red);font-size:12px;margin-top:4px;">${escapeHtml(quoteError)}</div>` : ''}
            </div>

            <div class="field">
              <label>Fulfillment Mode</label>
              <div class="choice-group">
                ${[
                  ['takeaway', '🛍️ Takeaway'],
                  ['dine-in', '🍽️ Dine-In'],
                  ['drive-through', '🚗 Drive-Thru'],
                  ['delivery', '🛵 Delivery']
                ]
                  .map(
                    ([k, label]) => `
                  <button type="button" class="choice-pill ${c.fulfillmentType === k ? 'active' : ''}" data-drawer-mode="${k}">${label}</button>`
                  )
                  .join('')}
              </div>
            </div>

            <div class="field-row">
              <div class="field">
                <label>Your Name</label>
                <input type="text" id="chk-name" value="${escapeHtml(customerName)}" placeholder="Full Name" />
              </div>
              <div class="field">
                <label>Phone Number</label>
                <input type="tel" id="chk-phone" value="${escapeHtml(customerPhone)}" placeholder="10-digit mobile" />
              </div>
            </div>

            ${
              c.fulfillmentType === 'dine-in'
                ? `
              <div class="field">
                <label>Table Number</label>
                <input type="text" id="chk-table" value="${escapeHtml(c.tableNumber)}" placeholder="e.g., Table 4" />
              </div>`
                : ''
            }
            ${
              c.fulfillmentType === 'drive-through'
                ? `
              <div class="field">
                <label>Vehicle Number / Description</label>
                <input type="text" id="chk-vehicle" value="${escapeHtml(c.vehicleInfo)}" placeholder="e.g., White Swift KA-20" />
              </div>`
                : ''
            }
            ${
              c.fulfillmentType === 'delivery'
                ? `
              <div class="field">
                <label>Delivery Address (Kavradi / Kandlur)</label>
                <textarea id="chk-address" rows="2" placeholder="House/shop name, road, landmark near Kandlur...">${escapeHtml(deliveryAddress)}</textarea>
              </div>
              <label style="display:flex;align-items:center;gap:8px;font-size:13px;margin-bottom:12px;cursor:pointer;">
                <input type="checkbox" id="chk-nocontact" ${c.noContactDelivery ? 'checked' : ''} />
                No-contact delivery (leave at doorstep & call)
              </label>`
                : ''
            }

            <div class="field-row">
              <div class="field">
                <label>When</label>
                <select id="chk-slot">
                  <option value="ASAP" ${c.scheduleSlot === 'ASAP' ? 'selected' : ''}>ASAP (${quote?.estimatedMinutes || 18} mins)</option>
                  <option value="In 45 mins" ${c.scheduleSlot === 'In 45 mins' ? 'selected' : ''}>In 45 mins</option>
                  <option value="5:00 PM – 5:30 PM" ${c.scheduleSlot === '5:00 PM – 5:30 PM' ? 'selected' : ''}>5:00 PM – 5:30 PM</option>
                  <option value="7:00 PM – 7:30 PM" ${c.scheduleSlot === '7:00 PM – 7:30 PM' ? 'selected' : ''}>7:00 PM – 7:30 PM</option>
                  <option value="9:00 PM – 9:30 PM" ${c.scheduleSlot === '9:00 PM – 9:30 PM' ? 'selected' : ''}>9:00 PM – 9:30 PM</option>
                </select>
              </div>
              <div class="field">
                <label>Payment Method</label>
                <select id="chk-payment">
                  <option value="upi" ${c.paymentMethod === 'upi' ? 'selected' : ''}>UPI (GPay / PhonePe)</option>
                  <option value="cash" ${c.paymentMethod === 'cash' ? 'selected' : ''}>Cash / Pay at Counter</option>
                  <option value="card" ${c.paymentMethod === 'card' ? 'selected' : ''}>Card</option>
                </select>
              </div>
            </div>

            <div class="field">
              <label>Order Notes (optional)</label>
              <input type="text" id="chk-notes" value="${escapeHtml(c.notes)}" placeholder="Extra napkins, gate code, etc." />
            </div>
          `
          }
        </div>

        ${
          state.cart.length > 0 && quote
            ? `
          <div class="drawer-foot">
            <div class="bill-row"><span>Subtotal</span><span>${formatINR(quote.subtotal)}</span></div>
            ${quote.discountAmount > 0 ? `<div class="bill-row" style="color:var(--green);"><span>Promo (${escapeHtml(quote.promoCode)})</span><span>−${formatINR(quote.discountAmount)}</span></div>` : ''}
            <div class="bill-row">
              <span>${Number(state.settings.gstPercent || 0) === 0 ? 'Taxes' : `Cafe GST (${escapeHtml(state.settings.gstPercent)}%)`}</span>
              <span>${Number(state.settings.gstPercent || 0) === 0 ? 'Inclusive' : formatINR(quote.taxAmount)}</span>
            </div>
            ${c.fulfillmentType === 'delivery' ? `<div class="bill-row"><span>Delivery Fee</span><span>${quote.deliveryFee === 0 ? 'FREE' : formatINR(quote.deliveryFee)}</span></div>` : ''}
            <div class="bill-row total"><span>Total Payable</span><span>${formatINR(quote.total)}</span></div>
            <button type="button" class="btn btn-primary" id="place-order-btn" style="width:100%;margin-top:10px;padding:12px;">
              ${state.customer ? `Place Order · ${formatINR(quote.total)}` : `Sign In & Place Order · ${formatINR(quote.total)}`}
            </button>
          </div>`
            : ''
        }
      </div>
    `);

    const clearAsk = document.getElementById('clear-cart-ask');
    if (clearAsk) {
      clearAsk.onclick = () => {
        confirmClear = true;
        renderDrawer();
      };
    }
    const clearCancel = document.getElementById('clear-cart-cancel');
    if (clearCancel) {
      clearCancel.onclick = () => {
        confirmClear = false;
        renderDrawer();
      };
    }
    const clearConfirm = document.getElementById('clear-cart-confirm');
    if (clearConfirm) {
      clearConfirm.onclick = async () => {
        state.cart = [];
        confirmClear = false;
        ctx.saveCart();
        await refreshQuote();
        renderDrawer();
        ctx.renderTopbar();
        ctx.toast('Cart cleared.');
      };
    }

    document.querySelectorAll('[data-cart-dec]').forEach((b) => {
      b.onclick = async () => {
        const idx = Number(b.dataset.cartDec);
        if (state.cart[idx].quantity > 1) state.cart[idx].quantity -= 1;
        else state.cart.splice(idx, 1);
        ctx.saveCart();
        await refreshQuote();
        renderDrawer();
        ctx.renderTopbar();
      };
    });

    document.querySelectorAll('[data-cart-inc]').forEach((b) => {
      b.onclick = async () => {
        const idx = Number(b.dataset.cartInc);
        state.cart[idx].quantity += 1;
        ctx.saveCart();
        await refreshQuote();
        renderDrawer();
        ctx.renderTopbar();
      };
    });

    document.querySelectorAll('[data-drawer-mode]').forEach((b) => {
      b.onclick = async () => {
        state.checkout.fulfillmentType = b.dataset.drawerMode;
        await refreshQuote();
        renderDrawer();
      };
    });

    const syncFields = () => {
      const n = document.getElementById('chk-name');
      const p = document.getElementById('chk-phone');
      const t = document.getElementById('chk-table');
      const v = document.getElementById('chk-vehicle');
      const a = document.getElementById('chk-address');
      const nc = document.getElementById('chk-nocontact');
      const sl = document.getElementById('chk-slot');
      const pm = document.getElementById('chk-payment');
      const nt = document.getElementById('chk-notes');
      if (n) state.checkout.customerName = n.value;
      if (p) state.checkout.customerPhone = p.value;
      if (t) state.checkout.tableNumber = t.value;
      if (v) state.checkout.vehicleInfo = v.value;
      if (a) state.checkout.deliveryAddress = a.value;
      if (nc) state.checkout.noContactDelivery = nc.checked;
      if (sl) state.checkout.scheduleSlot = sl.value;
      if (pm) state.checkout.paymentMethod = pm.value;
      if (nt) state.checkout.notes = nt.value;
    };

    const promoBtn = document.getElementById('apply-promo-btn');
    if (promoBtn) {
      promoBtn.onclick = async () => {
        syncFields();
        state.checkout.promoCode = document.getElementById('promo-input').value.trim().toUpperCase();
        await refreshQuote();
        renderDrawer();
      };
    }

    const placeBtn = document.getElementById('place-order-btn');
    if (placeBtn) {
      placeBtn.onclick = async () => {
        syncFields();
        if (!state.customer) {
          openCustomerAuthModal(state, ctx, 'login', () => openCartDrawer(state, ctx));
          return;
        }
        try {
          placeBtn.disabled = true;
          const { order } = await apiRequest('/api/orders', {
            method: 'POST',
            body: JSON.stringify({
              ...state.checkout,
              customerName: state.checkout.customerName || state.customer.name,
              customerPhone: state.checkout.customerPhone || state.customer.phone,
              deliveryAddress: state.checkout.deliveryAddress || state.customer.defaultAddress,
              items: state.cart
            })
          });
          state.cart = [];
          ctx.saveCart();
          ctx.setDrawer(null);
          state.customerOrders.unshift(order);
          ctx.toast(`Order ${order.orderNumber} placed! Estimated ${order.estimatedMinutes} mins.`);
          ctx.navigate('#/orders');
        } catch (err) {
          ctx.toast(err.message, true);
          placeBtn.disabled = false;
        }
      };
    }
  };

  renderDrawer();
}

export function renderCustomerStorefront(state, ctx) {
  const root = document.getElementById('app');
  const s = state.settings;
  const f = state.filters;

  const filteredItems = state.menuItems.filter((item) => {
    if (f.category !== 'all' && item.categorySlug !== f.category) return false;
    if (f.vegOnly && !item.isVeg) return false;
    if (f.popularOnly && !item.isPopular) return false;
    if (f.favoritesOnly && !item.isFavorite) return false;
    if (f.search) {
      const q = f.search.toLowerCase();
      const hay = `${item.name} ${item.description} ${item.categoryName}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sortMode = f.sort || 'featured';
  const sortedItems = [...filteredItems].sort((a, b) => {
    if (sortMode === 'az') return a.name.localeCompare(b.name);
    if (sortMode === 'za') return b.name.localeCompare(a.name);
    if (sortMode === 'price-asc') return a.price - b.price;
    if (sortMode === 'price-desc') return b.price - a.price;
    return 0;
  });

  // Group by category in order (or single sorted list when sorting explicitly)
  const groups = [];
  if (sortMode !== 'featured') {
    if (sortedItems.length > 0) {
      groups.push({ cat: { icon: '📋', name: 'Sorted Menu' }, items: sortedItems });
    }
  } else {
    for (const cat of state.categories) {
      const items = sortedItems.filter((i) => i.categorySlug === cat.slug);
      if (items.length > 0) groups.push({ cat, items });
    }
  }

  const waUrl = `https://wa.me/${encodeURIComponent(s.whatsappNumber || '918217821871')}?text=${encodeURIComponent('Hi Freshly Cafe, I need help with an order.')}`;

  const activeOrder = state.customerOrders.find((o) =>
    ['pending', 'confirmed', 'preparing', 'ready', 'out-for-delivery'].includes(o.status)
  );
  const trackerSteps = activeOrder
    ? activeOrder.fulfillmentType === 'delivery'
      ? ['pending', 'confirmed', 'preparing', 'out-for-delivery', 'completed']
      : ['pending', 'confirmed', 'preparing', 'ready', 'completed']
    : [];
  const trackerLabels = {
    pending: 'Placed',
    confirmed: 'Accepted',
    preparing: 'Preparing',
    ready: 'Ready',
    'out-for-delivery': 'On the Way',
    completed: 'Done'
  };
  const activeStepIdx = activeOrder ? trackerSteps.indexOf(activeOrder.status) : -1;

  const upd = state.appUpdate;
  const showUpdateBanner = state.hasUnseenUpdate || state.swUpdateReady;

  root.innerHTML = `
    ${
      showUpdateBanner
        ? `<section class="app-update-banner" role="region" aria-label="App update suggestion">
            <div>
              <span class="app-update-tag">✨ App Improvement Ready</span>
              <strong style="margin-left:8px;font-size:15px;">${escapeHtml(upd?.title || 'Freshly Cafe Updated')}</strong>
              <div style="font-size:13px;color:var(--muted);margin-top:4px;">${escapeHtml(
                upd?.notes || 'New improvements and bug fixes are ready for your app.'
              )}</div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <button type="button" class="btn btn-primary" id="apply-app-update-btn">↻ Update Now</button>
              <a href="${escapeHtml(upd?.apkDownloadUrl || '/downloads/freshly-cafe-customer.apk')}" download="Freshly-Cafe.apk" class="btn btn-secondary">📲 Android APK</a>
              <button type="button" class="btn btn-secondary" id="dismiss-app-update-btn">Later</button>
            </div>
          </section>`
        : ''
    }
    ${
      activeOrder
        ? `<section class="swiggy-tracker-banner">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
              <div>
                <span class="swiggy-pill-tag">LIVE ORDER TRACKER</span>
                <strong style="font-size:16px;margin-left:8px;">${escapeHtml(activeOrder.orderNumber)} is ${escapeHtml(activeOrder.status.replaceAll('-', ' ').toUpperCase())}</strong>
                <div style="font-size:12.5px;color:var(--muted);margin-top:3px;">Est. ${activeOrder.estimatedMinutes} mins • ${escapeHtml(activeOrder.fulfillmentType.toUpperCase())} • ${formatINR(activeOrder.total)}</div>
              </div>
              <div style="display:flex;gap:8px;align-items:center;">
                ${
                  'Notification' in window && Notification.permission !== 'granted'
                    ? `<button type="button" class="btn btn-secondary" id="enable-cust-alerts">🔔 Enable Alerts</button>`
                    : ''
                }
                <a href="#/orders" class="btn btn-swiggy">Track Live →</a>
              </div>
            </div>
            <div class="tracker-steps" style="margin-top:12px;">
              ${trackerSteps
                .map(
                  (st, i) => `
                <div class="tracker-step ${i <= activeStepIdx ? 'done' : ''}">
                  <div class="tracker-bar"></div>
                  <span>${trackerLabels[st]}</span>
                </div>`
                )
                .join('')}
            </div>
          </section>`
        : ''
    }

    <section class="hero">
      <div>
        <div class="hero-tag">★ 4.5 Rated • Al Faham • Shawarma • Pizza • Shakes • Dine-In & Delivery</div>
        <h1>Freshly Cafe — Kandlur's Favorite Hangout</h1>
        <p>${escapeHtml(s.tagline || 'Serving freshness in every bite')} • ${escapeHtml(s.address || '')}</p>
        <div class="hero-meta">
          <div class="meta-chip">🕒 Dine-In: ${escapeHtml(s.regularHours || '12:00 PM – 11:00 PM')}</div>
          <div class="meta-chip">🛵 Online Order: ${escapeHtml(s.deliveryHours || '5:00 PM – 10:30 PM')}</div>
          <div class="meta-chip">📞 ${escapeHtml(s.phonePrimary || '82178 21871')}</div>
          <a href="${waUrl}" target="_blank" rel="noopener" class="meta-chip" style="background:rgba(30,135,75,0.28);border-color:rgba(155,235,187,0.4);">💬 WhatsApp Us</a>
        </div>
      </div>
      <div class="hero-card">
        <div>
          <strong style="font-size:14px;color:var(--yellow);">${state.promos.length ? 'Active Cafe Offers (tap to apply)' : 'Freshly Cafe Direct Ordering'}</strong>
          ${
            state.promos.length
              ? `<div class="promo-strip" style="margin-top:8px;">
                  ${state.promos
                    .map(
                      (p) => `
                    <button type="button" class="promo-pill" data-apply-promo="${escapeHtml(p.code)}" title="${escapeHtml(p.description)}">
                      ${escapeHtml(p.code)} — ${escapeHtml(p.description)}
                    </button>`
                    )
                    .join('')}
                </div>`
              : `<p style="margin:8px 0 0;font-size:13px;color:#f4e3d6;">Order fresh Al Faham, Shawarma, Pizzas, Burgers, Falooda & Shakes directly from our kitchen with zero middleman fees.</p>`
          }
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px;color:#f4e3d6;flex-wrap:wrap;">
          <span>🎉 Party or Event? Bulk orders accepted</span>
          <div style="display:flex;gap:6px;">
            <a href="/downloads/freshly-cafe-customer.apk" download="Freshly-Cafe.apk" class="btn btn-swiggy" style="padding:5px 10px;font-size:12px;">📲 Get Android App</a>
            <a href="#/occasions" class="btn btn-secondary" style="padding:5px 10px;font-size:12px;">Inquire Now</a>
          </div>
        </div>
      </div>
    </section>

    ${
      s.acceptingOrders !== 'true'
        ? `<div class="status-alert danger">⚠️ Online ordering is temporarily paused by the cafe kitchen. Please check back shortly or call ${escapeHtml(s.phonePrimary)}.</div>`
        : ''
    }
    ${
      s.deliveryEnabled !== 'true'
        ? `<div class="status-alert warning">ℹ️ Delivery is currently paused. Dine-in, Takeaway, and Drive-Through remain open!</div>`
        : ''
    }

    <section class="fulfillment-bar">
      <div>
        <strong style="font-size:13.5px;">Ordering For:</strong>
        <span style="font-size:12.5px;color:var(--muted);margin-left:6px;">Home delivery ₹${escapeHtml(s.deliveryFee || '30')} • Free above ₹${escapeHtml(s.freeDeliveryAbove || '500')} • Inclusive of all taxes</span>
      </div>
      <div class="mode-pills">
        ${[
          ['takeaway', '🛍️ Takeaway'],
          ['dine-in', '🍽️ Dine-In'],
          ['drive-through', '🚗 Drive-Thru'],
          ['delivery', '🛵 Delivery']
        ]
          .map(
            ([k, label]) => `
          <button type="button" class="mode-pill ${state.checkout.fulfillmentType === k ? 'active' : ''}" data-mode="${k}">${label}</button>`
          )
          .join('')}
      </div>
    </section>

    <section class="menu-controls">
      <div class="search-box">
        <input type="search" id="menu-search" value="${escapeHtml(f.search)}" placeholder="Search Al Faham, Shawarma, Royal Falooda, BBQ Pizza, Ishara Kafi..." />
      </div>
      <button type="button" class="filter-toggle ${f.vegOnly ? 'active' : ''}" id="toggle-veg">🌿 Veg Only</button>
      <button type="button" class="filter-toggle ${f.popularOnly ? 'active' : ''}" id="toggle-pop">🔥 Bestsellers</button>
      ${state.customer ? `<button type="button" class="filter-toggle ${f.favoritesOnly ? 'active' : ''}" id="toggle-fav">❤️ Favorites</button>` : ''}
      <select id="menu-sort" class="filter-toggle" aria-label="Sort products">
        <option value="featured" ${sortMode === 'featured' ? 'selected' : ''}>Sort: Featured</option>
        <option value="az" ${sortMode === 'az' ? 'selected' : ''}>A – Z</option>
        <option value="za" ${sortMode === 'za' ? 'selected' : ''}>Z – A</option>
        <option value="price-asc" ${sortMode === 'price-asc' ? 'selected' : ''}>Price: Low – High</option>
        <option value="price-desc" ${sortMode === 'price-desc' ? 'selected' : ''}>Price: High – Low</option>
      </select>
      <button type="button" class="filter-toggle" id="toggle-view">${f.viewMode === 'list' ? '⊞ Grid' : '☰ List'}</button>
    </section>

    <div class="cat-story-strip" role="tablist" aria-label="Menu Categories">
      <button type="button" class="cat-story-card ${f.category === 'all' ? 'active' : ''}" data-cat="all">
        <div class="cat-story-avatar">🍽️</div>
        <span class="cat-story-name">All (${state.menuItems.length})</span>
      </button>
      ${state.categories
        .map((c) => {
          const firstItem = state.menuItems.find((m) => m.categorySlug === c.slug && m.imageUrl);
          return `
        <button type="button" class="cat-story-card ${f.category === c.slug ? 'active' : ''}" data-cat="${escapeHtml(c.slug)}">
          <div class="cat-story-avatar">
            ${
              firstItem
                ? `<img src="${escapeHtml(firstItem.imageUrl)}" alt="${escapeHtml(c.name)}" loading="lazy" />`
                : escapeHtml(c.icon)
            }
          </div>
          <span class="cat-story-name">${escapeHtml(c.name)}</span>
        </button>`;
        })
        .join('')}
    </div>

    ${
      groups.length === 0
        ? `<div class="panel" style="text-align:center;padding:40px;">
            <h3>No items matched your filter</h3>
            <button class="btn btn-secondary" id="reset-filters">Clear Filters</button>
          </div>`
        : groups
            .map(
              ({ cat, items }) => `
        <section class="cat-section">
          <div class="cat-heading">
            <span>${escapeHtml(cat.icon)} ${escapeHtml(cat.name)}</span>
            <span style="font-size:12.5px;font-weight:700;color:var(--muted);background:#fff;padding:3px 10px;border-radius:999px;border:1px solid var(--border);">${items.length} dishes</span>
          </div>
          <div class="menu-grid ${f.viewMode === 'list' ? 'list-view' : ''}">
            ${items
              .map((item) => {
                const priceLabel =
                  item.variants && item.variants.length
                    ? item.variants.map((v) => formatINR(v.price)).join(' / ')
                    : formatINR(item.price);
                const inCartQty = state.cart
                  .filter((c) => c.menuItemId === item.id)
                  .reduce((sum, c) => sum + c.quantity, 0);
                return `
              <article class="menu-card ${!item.isAvailable ? 'sold-out' : ''}">
                <div class="item-img-wrap">
                  <img class="item-img" src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(item.name)}" loading="lazy" />
                  ${item.isPopular ? '<span class="item-overlay-badge">★ BESTSELLER</span>' : ''}
                  <span class="item-eta-chip">⏱ ${item.prepMinutes || 12}m</span>
                </div>
                <div class="card-main">
                  <div class="card-top">
                    <div class="diet-row">
                      <span class="${item.isVeg ? 'veg-dot' : 'nonveg-dot'}" title="${item.isVeg ? 'Veg' : 'Non-Veg'}"></span>
                      <span style="font-size:11.5px;font-weight:700;color:var(--muted);">${escapeHtml(item.categoryName)}</span>
                      ${!item.isAvailable ? '<span class="badge badge-soldout">Sold Out</span>' : ''}
                    </div>
                    <button type="button" class="fav-btn" data-fav-id="${item.id}" title="Save to favorites">${item.isFavorite ? '❤️' : '🤍'}</button>
                  </div>
                  <h3 class="item-title">${escapeHtml(item.name)}</h3>
                  <p class="item-desc">${escapeHtml(item.description)}</p>
                </div>
                <div class="card-bottom">
                  <div class="item-price">
                    ${priceLabel}
                    ${item.variants ? `<span class="item-subprice">${item.variants.map((v) => escapeHtml(v.name)).join(' / ')}</span>` : ''}
                  </div>
                  <button type="button" class="btn btn-primary" data-add-item="${item.id}" ${!item.isAvailable || s.acceptingOrders !== 'true' ? 'disabled' : ''}>
                    ${inCartQty > 0 ? `In Cart (${inCartQty}) +` : item.variants || item.addons ? 'Customize +' : 'ADD +'}
                  </button>
                </div>
              </article>`;
              })
              .join('')}
          </div>
        </section>`
            )
            .join('')
    }
    ${
      state.cart.length > 0
        ? `<div class="floating-cart-bar" id="floating-cart-bar">
            <div>
              <strong style="font-size:15px;">${state.cart.reduce((sum, i) => sum + i.quantity, 0)} item(s) added</strong>
              <span style="margin-left:10px;opacity:0.92;font-weight:700;">${formatINR(
                state.cart.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0)
              )}</span>
            </div>
            <span style="background:#faf3e4;color:#7a100a;padding:6px 14px;border-radius:999px;font-weight:800;font-size:13px;">View Cart & Checkout →</span>
          </div>`
        : ''
    }
  `;

  // Wire events
  const floatCartBar = document.getElementById('floating-cart-bar');
  if (floatCartBar) floatCartBar.onclick = () => openCartDrawer(state, ctx);

  const applyUpdBtn = document.getElementById('apply-app-update-btn');
  if (applyUpdBtn) applyUpdBtn.onclick = () => ctx.applyAppUpdate();

  const dismissUpdBtn = document.getElementById('dismiss-app-update-btn');
  if (dismissUpdBtn) dismissUpdBtn.onclick = () => ctx.dismissAppUpdate();

  const enableAlertsBtn = document.getElementById('enable-cust-alerts');
  if (enableAlertsBtn) {
    enableAlertsBtn.onclick = async () => {
      unlockAudio();
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        sendDesktopNotification('Freshly Cafe', 'You will receive live order status alerts!');
      }
      renderCustomerStorefront(state, ctx);
    };
  }

  document.querySelectorAll('[data-apply-promo]').forEach((b) => {
    b.onclick = () => {
      state.checkout.promoCode = b.dataset.applyPromo;
      ctx.toast(`Promo ${b.dataset.applyPromo} selected! Applied at checkout.`);
    };
  });

  document.querySelectorAll('[data-mode]').forEach((b) => {
    b.onclick = () => {
      state.checkout.fulfillmentType = b.dataset.mode;
      renderCustomerStorefront(state, ctx);
    };
  });

  const searchInput = document.getElementById('menu-search');
  searchInput.oninput = (e) => {
    state.filters.search = e.target.value;
    renderCustomerStorefront(state, ctx);
    const next = document.getElementById('menu-search');
    if (next) {
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    }
  };

  document.getElementById('toggle-veg').onclick = () => {
    state.filters.vegOnly = !state.filters.vegOnly;
    renderCustomerStorefront(state, ctx);
  };
  document.getElementById('toggle-pop').onclick = () => {
    state.filters.popularOnly = !state.filters.popularOnly;
    renderCustomerStorefront(state, ctx);
  };
  const favFilter = document.getElementById('toggle-fav');
  if (favFilter) {
    favFilter.onclick = () => {
      state.filters.favoritesOnly = !state.filters.favoritesOnly;
      renderCustomerStorefront(state, ctx);
    };
  }
  const resetBtn = document.getElementById('reset-filters');
  if (resetBtn) {
    resetBtn.onclick = () => {
      state.filters = { category: 'all', search: '', vegOnly: false, popularOnly: false, favoritesOnly: false, sort: 'featured', viewMode: state.filters.viewMode };
      renderCustomerStorefront(state, ctx);
    };
  }
  document.getElementById('menu-sort').onchange = (e) => {
    state.filters.sort = e.target.value;
    renderCustomerStorefront(state, ctx);
  };
  document.getElementById('toggle-view').onclick = () => {
    state.filters.viewMode = state.filters.viewMode === 'list' ? 'grid' : 'list';
    renderCustomerStorefront(state, ctx);
  };

  document.querySelectorAll('[data-cat]').forEach((b) => {
    b.onclick = () => {
      state.filters.category = b.dataset.cat;
      renderCustomerStorefront(state, ctx);
    };
  });

  document.querySelectorAll('[data-add-item]').forEach((b) => {
    b.onclick = () => {
      const id = Number(b.dataset.addItem);
      const item = state.menuItems.find((x) => x.id === id);
      if (item) openCustomizeModal(item, state, ctx);
    };
  });

  document.querySelectorAll('[data-fav-id]').forEach((b) => {
    b.onclick = async () => {
      if (!state.customer) {
        openCustomerAuthModal(state, ctx, 'login');
        return;
      }
      const menuItemId = Number(b.dataset.favId);
      try {
        const { isFavorite } = await apiRequest('/api/favorites/toggle', {
          method: 'POST',
          body: JSON.stringify({ menuItemId })
        });
        const item = state.menuItems.find((x) => x.id === menuItemId);
        if (item) item.isFavorite = isFavorite;
        renderCustomerStorefront(state, ctx);
      } catch (err) {
        ctx.toast(err.message, true);
      }
    };
  });
}

export async function renderCustomerOrders(state, ctx) {
  const root = document.getElementById('app');
  if (!state.customer) {
    root.innerHTML = `
      <div class="login-gate" style="text-align:center;">
        <h2>Track Your Freshly Cafe Orders</h2>
        <p style="color:var(--muted);">Sign in with your customer account to view live order preparation updates, reorder favorites, or rate your meal.</p>
        <button class="btn btn-primary" id="orders-signin-btn">Customer Sign In / Register</button>
      </div>
    `;
    document.getElementById('orders-signin-btn').onclick = () => openCustomerAuthModal(state, ctx, 'login');
    return;
  }

  try {
    const { orders } = await apiRequest('/api/orders/my');
    state.customerOrders = orders;
  } catch (err) {
    ctx.toast(err.message, true);
  }

  const stepsFor = (order) =>
    order.fulfillmentType === 'delivery'
      ? ['pending', 'confirmed', 'preparing', 'out-for-delivery', 'completed']
      : ['pending', 'confirmed', 'preparing', 'ready', 'completed'];

  const labels = {
    pending: 'Received',
    confirmed: 'Confirmed',
    preparing: 'Preparing',
    ready: 'Ready',
    'out-for-delivery': 'On the Way',
    completed: 'Completed'
  };

  root.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:16px;">
      <div>
        <h2 style="margin:0;">My Orders (${state.customerOrders.length})</h2>
        <div style="font-size:13px;color:var(--muted);">Live Swiggy-style tracking & sound chime alerts stream automatically.</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;">
        ${
          'Notification' in window && Notification.permission !== 'granted'
            ? `<button type="button" class="btn btn-secondary" id="orders-enable-alerts">🔔 Enable Order Alerts</button>`
            : ''
        }
        <a href="#/" class="btn btn-primary">+ New Order</a>
      </div>
    </div>

    ${
      state.customerOrders.length === 0
        ? `<div class="panel" style="text-align:center;padding:36px;">
            <p>You haven't placed an order yet.</p>
            <a href="#/" class="btn btn-primary">Explore Menu</a>
          </div>`
        : state.customerOrders
            .map((o) => {
              const steps = stepsFor(o);
              const idx = steps.indexOf(o.status);
              return `
          <article class="order-card">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:10px;">
              <div>
                <strong style="font-size:17px;">${escapeHtml(o.orderNumber)}</strong>
                <span class="status-badge status-${escapeHtml(o.status)}" style="margin-left:8px;">${escapeHtml(o.status)}</span>
                <div style="font-size:12.5px;color:var(--muted);margin-top:4px;">
                  ${escapeHtml(o.fulfillmentType.toUpperCase())} ${o.tableNumber ? `• ${escapeHtml(o.tableNumber)}` : ''} • ${escapeHtml(formatTime(o.createdAt))} • Payment: ${escapeHtml(o.paymentMethod.toUpperCase())} (${escapeHtml(o.paymentStatus)})
                </div>
              </div>
              <div style="text-align:right;">
                <strong style="font-size:18px;">${formatINR(o.total)}</strong>
                <div style="font-size:12px;color:var(--muted);">Est. ${o.estimatedMinutes} mins</div>
              </div>
            </div>

            ${
              o.status === 'cancelled'
                ? `<div class="status-alert danger" style="margin-top:10px;margin-bottom:6px;">Cancelled: ${escapeHtml(o.cancelReason || 'Cancelled')}</div>`
                : `
              <div class="tracker-steps">
                ${steps
                  .map(
                    (st, sIdx) => `
                  <div class="tracker-step ${sIdx <= idx ? 'done' : ''}">
                    <div class="tracker-bar"></div>
                    <span>${labels[st]}</span>
                  </div>`
                  )
                  .join('')}
              </div>`
            }

            <div style="margin-top:10px;font-size:13.5px;">
              ${o.items
                .map(
                  (it) => `
                <div style="display:flex;justify-content:space-between;padding:3px 0;">
                  <span>${it.quantity} × ${escapeHtml(it.itemName)} ${it.variantName ? `(${escapeHtml(it.variantName)})` : ''}</span>
                  <span>${formatINR(it.lineTotal)}</span>
                </div>`
                )
                .join('')}
            </div>

            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
              <button type="button" class="btn btn-secondary" data-reorder-id="${o.id}">↻ Reorder Items</button>
              ${['pending', 'confirmed'].includes(o.status) ? `<button type="button" class="btn btn-secondary" style="color:var(--red);" data-cancel-order="${o.id}">Cancel Order</button>` : ''}
              ${o.status === 'completed' ? `<button type="button" class="btn btn-dark" data-review-order="${o.id}">★ Rate Order</button>` : ''}
            </div>
          </article>`;
            })
            .join('')
    }
  `;

  const ordersAlertBtn = document.getElementById('orders-enable-alerts');
  if (ordersAlertBtn) {
    ordersAlertBtn.onclick = async () => {
      unlockAudio();
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        sendDesktopNotification('Freshly Cafe', 'Order status alerts enabled!');
      }
      renderCustomerOrders(state, ctx);
    };
  }

  document.querySelectorAll('[data-reorder-id]').forEach((b) => {
    b.onclick = () => {
      const ord = state.customerOrders.find((x) => x.id === Number(b.dataset.reorderId));
      if (!ord) return;
      for (const it of ord.items) {
        if (!it.menuItemId) continue;
        const menuItem = state.menuItems.find((m) => m.id === it.menuItemId && m.isAvailable);
        if (!menuItem) continue;
        ctx.addToCart({
          menuItemId: menuItem.id,
          itemName: menuItem.name,
          isVeg: menuItem.isVeg,
          variantName: it.variantName,
          addons: (it.addons || []).map((a) => a.name),
          spiceLevel: it.spiceLevel,
          sweetnessLevel: it.sweetnessLevel,
          specialInstructions: it.specialInstructions,
          unitPrice: it.unitPrice,
          quantity: it.quantity
        });
      }
      ctx.toast(`Loaded items from ${ord.orderNumber} into cart!`);
      openCartDrawer(state, ctx);
    };
  });

  document.querySelectorAll('[data-cancel-order]').forEach((b) => {
    b.onclick = async () => {
      try {
        await apiRequest(`/api/orders/${b.dataset.cancelOrder}/cancel`, { method: 'POST', body: '{}' });
        ctx.toast('Order cancelled.');
        renderCustomerOrders(state, ctx);
      } catch (err) {
        ctx.toast(err.message, true);
      }
    };
  });

  document.querySelectorAll('[data-review-order]').forEach((b) => {
    b.onclick = () => {
      const orderId = Number(b.dataset.reviewOrder);
      ctx.setModal(`
        <div class="modal">
          <div class="modal-header">
            <h3>Rate Your Freshly Cafe Order</h3>
            <button class="icon-close" data-close-modal>✕</button>
          </div>
          <form id="review-form">
            <div class="field">
              <label>Rating</label>
              <select name="rating">
                <option value="5">5 ★ — Loved it!</option>
                <option value="4">4 ★ — Very Good</option>
                <option value="3">3 ★ — Okay</option>
                <option value="2">2 ★ — Needs Improvement</option>
                <option value="1">1 ★ — Poor</option>
              </select>
            </div>
            <div class="field">
              <label>Your Feedback</label>
              <textarea name="comment" rows="3" required placeholder="Tell us about the food, drinks, or service..."></textarea>
            </div>
            <button type="submit" class="btn btn-primary" style="width:100%;">Submit Review</button>
          </form>
        </div>
      `);
      document.getElementById('review-form').onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target;
        try {
          const { review } = await apiRequest('/api/reviews', {
            method: 'POST',
            body: JSON.stringify({ orderId, rating: Number(f.rating.value), comment: f.comment.value })
          });
          state.reviews.unshift(review);
          ctx.setModal(null);
          ctx.toast('Thank you for reviewing Freshly Cafe!');
        } catch (err) {
          ctx.toast(err.message, true);
        }
      };
    };
  });
}

export function renderOccasionsAndReviews(state, ctx) {
  const root = document.getElementById('app');
  const s = state.settings;
  root.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:18px;">
      <section class="panel">
        <h2 style="margin-top:0;">🎉 Occasion & Bulk Catering Orders</h2>
        <p style="font-size:13.5px;color:var(--muted);">
          We accept orders for all occasions — Birthdays, College Events, Family Gatherings, and Office Parties!
          Call directly: <strong>${escapeHtml(s.phoneOccasions || '98443 40607')}</strong> / <strong>${escapeHtml(s.phonePrimary || '82178 21871')}</strong>
        </p>
        <form id="occasion-form">
          <div class="field-row">
            <div class="field">
              <label>Contact Name</label>
              <input type="text" name="contactName" required value="${escapeHtml(state.customer?.name || '')}" />
            </div>
            <div class="field">
              <label>Phone</label>
              <input type="tel" name="contactPhone" required value="${escapeHtml(state.customer?.phone || '')}" />
            </div>
          </div>
          <div class="field-row">
            <div class="field">
              <label>Event Date</label>
              <input type="date" name="eventDate" required />
            </div>
            <div class="field">
              <label>Estimated Guests</label>
              <input type="number" name="guestCount" min="5" value="25" required />
            </div>
          </div>
          <div class="field">
            <label>Occasion Type</label>
            <select name="occasionType">
              <option>Birthday Party</option>
              <option>College / Farewell</option>
              <option>Family Gathering</option>
              <option>Corporate / Team Treat</option>
            </select>
          </div>
          <div class="field">
            <label>Preferred Items / Notes</label>
            <textarea name="notes" rows="3" placeholder="e.g., 10 Chicken Barbeque Pizzas, 20 Royal Faloodas, Fried Chicken buckets..."></textarea>
          </div>
          <button type="submit" class="btn btn-primary" style="width:100%;">Submit Occasion Request</button>
        </form>
      </section>

      <section class="panel">
        <h2 style="margin-top:0;">⭐ Customer Reviews</h2>
        <p style="font-size:13.5px;color:var(--muted);">Rated 4.5 / 5 on Google & Justdial • Main Road, Near Zoom Supermarket, Kavradi Proper</p>
        ${
          state.reviews.length === 0
            ? `<p style="color:var(--muted);font-size:13.5px;padding:14px 0;">No online order reviews yet. Complete an order to leave the first review!</p>`
            : state.reviews
                .map(
                  (r) => `
          <div style="border-bottom:1px solid var(--border);padding:10px 0;">
            <div style="display:flex;justify-content:space-between;">
              <strong>${escapeHtml(r.customer_name)}</strong>
              <span style="color:#c98a00;font-weight:700;">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span>
            </div>
            <p style="margin:4px 0 0;font-size:13.5px;">${escapeHtml(r.comment)}</p>
          </div>`
                )
                .join('')
        }
      </section>
    </div>
  `;

  document.getElementById('occasion-form').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      await apiRequest('/api/occasion-inquiries', {
        method: 'POST',
        body: JSON.stringify({
          contactName: f.contactName.value,
          contactPhone: f.contactPhone.value,
          eventDate: f.eventDate.value,
          guestCount: Number(f.guestCount.value),
          occasionType: f.occasionType.value,
          notes: f.notes.value
        })
      });
      f.reset();
      ctx.toast('Occasion inquiry sent to Freshly Cafe management!');
    } catch (err) {
      ctx.toast(err.message, true);
    }
  };
}
