# Ideal Online Ordering Application Needs for Cafes (Freshly Cafe Specification)

This document defines the functional, operational, and UX requirements for an ideal cafe online ordering application, tailored to **Freshly Cafe** (Main Road, Near Zoom Supermarket, Kavradi Proper / Kandlur, Karnataka 576211).

---

## 1. Authentic Brand & Storefront Identity
- **Real Business Context:** Display accurate location, contact numbers (`82178 21871`, `98443 40607`), ratings (`4.5 ★`), and social presence (`@freshly_cafe_`).
- **Time-Zone & Window Awareness:** Cafes often have separate dine-in/takeaway hours vs. delivery hours.
  - *Freshly Cafe Regular Hours:* `12:00 PM – 11:00 PM` (Daily)
  - *Freshly Cafe Delivery Window:* `4:00 PM – 10:30 PM` (Daily)
  - The app must surface live open/closed indicators, prevent invalid ASAP delivery outside delivery hours (or offer scheduled slots / takeaway fallback), and give admins a manual rush-hour override.

## 2. Cafe-Specific Menu & Customization Architecture
Cafe menus combine kitchen food (pizzas, burgers, sandwiches, momos, fried chicken) with made-to-order beverages and desserts (frappes, mojitos, mud shakes, cold coffee, falooda, lassi, sundaes). An ideal system needs:
- **Multi-Variant Pricing:** Support size/style variants (e.g., Regular vs. Large Pizzas, Steamed vs. Fried Momos, Regular vs. Large Sizzling Brownie).
- **Modifier & Add-On Engine:** Support paid add-ons (`Extra Cheese +₹20`) and free preparation preferences (spice level, ice/sweetness level, special kitchen notes).
- **Dietary & Merchandising Signals:** Clear Veg / Non-Veg indicators, bestseller/popular badges (e.g., *Royal Falooda*, *Chicken Barbeque Pizza*, *Ishara Kafi*), and instant Veg-only filtering.
- **Real-Time Stock Toggling ("86-ing" Items):** Cafes run out of fresh fruit, brownies, or fried chicken batches mid-shift. Admins need 1-click item availability toggling so customers never order sold-out items.

## 3. Multi-Mode Fulfillment & Bulk/Occasion Support
Cafes serve multiple customer intents simultaneously:
- **Dine-In (Table Service):** Capture table number so staff deliver directly to the table.
- **Takeaway / Pickup:** Capture customer name/phone and pickup timing (ASAP or scheduled).
- **Drive-Through:** Capture vehicle details and arrival ETA for roadside handoff.
- **Delivery & No-Contact Delivery:** Capture street/landmark address, delivery instructions, and no-contact drop-off preference.
- **Occasion & Party Orders:** Dedicated inquiry flow for bulk/event orders (*"We Accept Orders for all Occasions"*).

## 4. Separate Role-Isolated Authentication (Customer vs. Admin)
- **Strict Separation of Concerns:**
  - **Customer Login & Registration:** Fast registration/login with email/phone & password, saved addresses, order history, live tracking, one-click reorder, favorites, and post-order reviews.
  - **Admin / Cafe Staff Login:** Dedicated portal (`#/admin`) with separate session cookie (`fc_admin_sid`) and server-side `admin` role enforcement on all management APIs. Customers cannot access kitchen queues, menu editing, revenue reports, or store controls.
- **Server-Side Integrity:** Prices, discounts, taxes, and totals are always computed on the server from authoritative database records—never trusted from client payloads.

## 5. Frictionless Checkout & Transparent Billing
- **Cart & Promo Support:** Live item count, variant/add-on summary, promo code validation (percentage or flat discounts with minimum order checks).
- **Clear Fee Breakdown:** Item subtotal, cafe GST (5%), delivery fee (waived above threshold, ₹0 for Dine-in/Takeaway/Drive-through).
- **Local Payment Options:** Cash on Delivery / Pay at Counter, UPI (GPay / PhonePe / Paytm), and Card.

## 6. Real-Time Order Lifecycle & Kitchen Operations (KDS)
- **Live Status Pipeline:** `Pending` -> `Confirmed` -> `Preparing` -> `Ready` / `Out for Delivery` -> `Completed` (plus `Cancelled` with reason).
- **Zero-Refresh Live Updates:** Server-Sent Events (SSE) push new orders instantly to the Admin Kitchen Board and push status updates live to the Customer's order tracker.
- **Printable Kitchen Order Ticket (KOT):** Crisp ticket view highlighting table/fulfillment mode, item variants, add-ons, and customer notes for kitchen staff.

## 7. Actionable Cafe Analytics & Store Controls
- **Daily Operational KPIs:** Total revenue, active vs. completed orders, average order value (AOV), fulfillment breakdown, and top-selling items.
- **Store Controls:** Instant "Accepting Orders" pause switch, "Delivery Available" toggle, configurable prep time, and promo code manager.
