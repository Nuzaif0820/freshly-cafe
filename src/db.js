const fs = require('node:fs');
const path = require('node:path');
const { createDbClient } = require('./dbClient');
const { hashPassword } = require('./auth');

let IMAGE_CATALOG = {};
try {
  IMAGE_CATALOG = JSON.parse(
    fs.readFileSync(path.join(__dirname, 'imageCatalog.json'), 'utf8')
  );
} catch {
  IMAGE_CATALOG = {};
}

const CATEGORIES = [
  { slug: 'al-faham', name: 'Al Faham', icon: '🔥', sortOrder: 1 },
  { slug: 'shawarma', name: 'Shawarma', icon: '🌯', sortOrder: 2 },
  { slug: 'pizza', name: 'Pizza', icon: '🍕', sortOrder: 3 },
  { slug: 'burger', name: 'Burger', icon: '🍔', sortOrder: 4 },
  { slug: 'fried-chicken', name: 'Fried Chicken', icon: '🍗', sortOrder: 5 },
  { slug: 'sandwich', name: 'Sandwich', icon: '🥪', sortOrder: 6 },
  { slug: 'momo', name: 'Momo', icon: '🥟', sortOrder: 7 },
  { slug: 'french-fries', name: 'French Fries', icon: '🍟', sortOrder: 8 },
  { slug: 'cold-coffee', name: 'Cold Coffee', icon: '☕', sortOrder: 9 },
  { slug: 'falooda', name: 'Falooda', icon: '🍨', sortOrder: 10 },
  { slug: 'frappe', name: 'Frappe', icon: '🥤', sortOrder: 11 },
  { slug: 'mud-shake', name: 'Mud Shake', icon: '🍫', sortOrder: 12 },
  { slug: 'mocktails', name: 'Mocktails', icon: '🍹', sortOrder: 13 },
  { slug: 'milkshake', name: 'Milkshake', icon: '🧋', sortOrder: 14 },
  { slug: 'juice', name: 'Juice', icon: '🍊', sortOrder: 15 },
  { slug: 'ice-cream', name: 'Ice Cream', icon: '🍦', sortOrder: 16 },
  { slug: 'sundae', name: 'Sundae', icon: '🍧', sortOrder: 17 },
  { slug: 'extras', name: 'Water & Add-ons', icon: '💧', sortOrder: 18 }
];

function item(category, name, price, opts = {}) {
  return {
    category,
    name,
    price,
    isVeg: opts.isVeg ?? true,
    isPopular: opts.isPopular ?? false,
    description: opts.description || '',
    variants: opts.variants || null,
    addons: opts.addons || null,
    prepMinutes: opts.prepMinutes || 12
  };
}

const PIZZA_ADDONS = [
  { name: 'Add Extra Cheese', price: 20 },
  { name: 'Add Extra Dip', price: 10 }
];
const BURGER_ADDONS = [
  { name: 'Add Extra Cheese', price: 20 },
  { name: 'Add Extra Dip', price: 10 }
];
const FRIES_ADDONS = [
  { name: 'Add Extra Cheese', price: 20 },
  { name: 'Add Extra Dip', price: 10 }
];
const SHAWARMA_ADDONS = [
  { name: 'Extra Khubuz', price: 10 },
  { name: 'Add Extra Dip', price: 10 }
];
const PIZZA_VARIANTS = (small, large) => [
  { name: 'Small', price: small },
  { name: 'Large', price: large }
];

const MENU_SEED = [
  // 1. Al Faham
  item('al-faham', 'Quarter Chicken Al Faham', 150, { isVeg: false, isPopular: true, prepMinutes: 20, addons: SHAWARMA_ADDONS, description: 'Charcoal-grilled Arabian spiced quarter chicken served with garlic dip.' }),
  item('al-faham', 'Half Chicken Al Faham', 280, { isVeg: false, prepMinutes: 22, addons: SHAWARMA_ADDONS, description: 'Smoky half Al Faham chicken marinated in herbs and Middle Eastern spices.' }),
  item('al-faham', 'Full Chicken Al Faham', 500, { isVeg: false, prepMinutes: 25, addons: SHAWARMA_ADDONS, description: 'Whole charcoal-roasted Al Faham chicken ideal for family & group dining.' }),
  item('al-faham', 'Chicken Tikka 5pc', 110, { isVeg: false, prepMinutes: 18, addons: [{ name: 'Add Extra Dip', price: 10 }], description: 'Five tender char-grilled spiced chicken tikka skewers.' }),

  // 2. Shawarma
  item('shawarma', 'Shawarma', 70, { isVeg: false, isPopular: true, addons: SHAWARMA_ADDONS, description: 'Classic roasted chicken shawarma wrapped in soft khubuz with garlic toum.' }),
  item('shawarma', 'Meat Shawarma', 100, { isVeg: false, addons: SHAWARMA_ADDONS, description: 'Extra-loaded all-meat chicken shawarma wrap with creamy garlic sauce.' }),
  item('shawarma', 'Plate Shawarma', 130, { isVeg: false, addons: SHAWARMA_ADDONS, description: 'Sliced shawarma served open-plate with khubuz, salad, and dips.' }),
  item('shawarma', 'Meat Plate Shawarma', 190, { isVeg: false, addons: SHAWARMA_ADDONS, description: 'Generous double-meat shawarma platter with warm khubuz and garlic sauce.' }),
  item('shawarma', 'Extra Khubuz', 10, { isVeg: true, prepMinutes: 5, description: 'Warm soft pita khubuz flatbread.' }),

  // 3. Pizza (Small / Large exact AsliBill prices)
  item('pizza', 'Margarita Pizza', 110, { variants: PIZZA_VARIANTS(110, 140), addons: PIZZA_ADDONS, prepMinutes: 16, description: 'Classic tomato basil base topped with melted mozzarella cheese.' }),
  item('pizza', 'Corn Pizza', 120, { variants: PIZZA_VARIANTS(120, 150), addons: PIZZA_ADDONS, prepMinutes: 16, description: 'Golden sweet corn kernels over rich pizza sauce and mozzarella.' }),
  item('pizza', 'Chicken Pizza', 170, { isVeg: false, variants: PIZZA_VARIANTS(170, 200), addons: PIZZA_ADDONS, prepMinutes: 18, description: 'Savory seasoned chicken chunks on classic mozzarella crust.' }),
  item('pizza', 'Chicken Barbeque Pizza', 180, { isVeg: false, isPopular: true, variants: PIZZA_VARIANTS(180, 210), addons: PIZZA_ADDONS, prepMinutes: 18, description: 'Freshly Cafe favorite smoky BBQ chicken pizza.' }),
  item('pizza', 'Spicy Chicken Ranch Pizza', 200, { isVeg: false, variants: PIZZA_VARIANTS(200, 230), addons: PIZZA_ADDONS, prepMinutes: 18, description: 'Fiery spiced chicken finished with creamy ranch drizzle.' }),
  item('pizza', 'Freshly Special Pizza (Large)', 250, { isVeg: false, isPopular: true, addons: PIZZA_ADDONS, prepMinutes: 20, description: 'House signature large loaded pizza crafted with Freshly Cafe toppings.' }),

  // 4. Burger
  item('burger', 'Aloo Tikki Burger', 50, { addons: BURGER_ADDONS, description: 'Crispy spiced potato tikki with tangy chutney mayo.' }),
  item('burger', 'Veg Burger', 60, { addons: BURGER_ADDONS, description: 'Crunchy garden veg patty with lettuce, tomato, and creamy dressing.' }),
  item('burger', 'Chicken Mini Burger (1 Pc)', 30, { isVeg: false, addons: BURGER_ADDONS, description: 'Bite-sized crispy chicken slider.' }),
  item('burger', 'Chicken Mini Burger (4 Pc)', 110, { isVeg: false, addons: BURGER_ADDONS, description: 'Box of four crispy mini chicken sliders.' }),
  item('burger', 'Chicken Patty Burger', 80, { isVeg: false, addons: BURGER_ADDONS, description: 'Juicy herb-seasoned chicken patty in toasted sesame bun.' }),
  item('burger', 'Chicken Tikka Burger', 100, { isVeg: false, addons: BURGER_ADDONS, description: 'Char-spiced chicken tikka fillet with mint mayo.' }),
  item('burger', 'Chicken Zinger Burger', 110, { isVeg: false, isPopular: true, addons: BURGER_ADDONS, description: 'Crunchy golden fried chicken zinger fillet with signature sauce.' }),
  item('burger', 'Jumbo Chicken Zinger Burger', 150, { isVeg: false, isPopular: true, addons: BURGER_ADDONS, description: 'Extra-large double-crunch zinger fillet burger.' }),

  // 5. Fried Chicken
  item('fried-chicken', '1 Pc Chicken', 75, { isVeg: false, prepMinutes: 15, addons: [{ name: 'Add Extra Dip', price: 10 }], description: 'Single piece signature crispy fried chicken.' }),
  item('fried-chicken', '3 Pc Chicken', 220, { isVeg: false, prepMinutes: 18, addons: [{ name: 'Add Extra Dip', price: 10 }], description: 'Three crispy golden fried chicken pieces.' }),
  item('fried-chicken', '6 Pc Chicken', 420, { isVeg: false, prepMinutes: 20, addons: [{ name: 'Add Extra Dip', price: 10 }], description: 'Sharing bucket of six crispy fried chicken pieces.' }),
  item('fried-chicken', '12 Pc Chicken', 800, { isVeg: false, prepMinutes: 25, addons: [{ name: 'Add Extra Dip', price: 10 }], description: 'Party bucket of twelve crispy fried chicken pieces.' }),
  item('fried-chicken', '2 Pc Strips', 80, { isVeg: false, prepMinutes: 14, addons: [{ name: 'Add Extra Dip', price: 10 }], description: 'Two crunchy boneless chicken strips.' }),
  item('fried-chicken', '4 Pc Chicken Strips', 140, { isVeg: false, prepMinutes: 14, addons: [{ name: 'Add Extra Dip', price: 10 }], description: 'Four crunchy boneless chicken tenders.' }),
  item('fried-chicken', 'Chicken Popcorn', 140, { isVeg: false, isPopular: true, prepMinutes: 14, addons: [{ name: 'Add Extra Dip', price: 10 }], description: 'Bite-sized crispy spiced chicken popcorn.' }),
  item('fried-chicken', 'Chicken Wings', 120, { isVeg: false, prepMinutes: 16, addons: [{ name: 'Add Extra Dip', price: 10 }], description: 'Crispy marinated fried chicken wings.' }),

  // 6. Sandwich
  item('sandwich', 'Veg Sandwich', 50, { description: 'Fresh garden veggies layered with house spread on toasted bread.' }),
  item('sandwich', 'Corn Sandwich', 50, { description: 'Creamy sweet corn and mild herb grilled sandwich.' }),
  item('sandwich', 'Chicken Sandwich', 85, { isVeg: false, isPopular: true, description: 'Shredded tender chicken tossed in creamy mayo and grilled golden.' }),
  item('sandwich', 'Chicken Peri Peri Sandwich', 95, { isVeg: false, description: 'Fiery peri peri spiced chicken grilled sandwich.' }),
  item('sandwich', 'Twister Roll', 120, { isVeg: false, description: 'Crispy chicken strips wrapped with lettuce and signature sauce.' }),

  // 7. Momo
  item('momo', 'Veg Momo', 80, { description: 'Steamed or fried vegetable dumplings served with spicy red chutney.' }),
  item('momo', 'Chicken Momo', 90, { isVeg: false, description: 'Juicy minced chicken momos served with house chili dip.' }),
  item('momo', 'Chicken Schezwan Momo', 100, { isVeg: false, description: 'Chicken momos tossed in bold Schezwan sauce.' }),
  item('momo', 'Chicken Tikka Momo', 100, { isVeg: false, description: 'Smoky tikka-spiced chicken dumplings.' }),

  // 8. French Fries
  item('french-fries', 'French Fries', 70, { addons: FRIES_ADDONS, prepMinutes: 10, description: 'Classic golden salted crispy fries.' }),
  item('french-fries', 'Peri Peri Fries', 80, { addons: FRIES_ADDONS, prepMinutes: 10, description: 'Crispy fries tossed in tangy peri peri spice.' }),
  item('french-fries', 'Chicken Cheese Fries', 120, { isVeg: false, addons: [{ name: 'Add Extra Dip', price: 10 }], prepMinutes: 12, description: 'Loaded fries topped with crispy chicken and warm cheese sauce.' }),

  // 9. Cold Coffee
  item('cold-coffee', 'Ishara Kafi', 60, { isPopular: true, prepMinutes: 7, description: 'Freshly Cafe signature creamy cold coffee.' }),
  item('cold-coffee', 'Coffee on the Rocks', 60, { prepMinutes: 6, description: 'Bold chilled espresso served over ice.' }),
  item('cold-coffee', 'Belgium Coffee', 70, { prepMinutes: 7, description: 'Rich cold coffee blended with Belgian cocoa.' }),
  item('cold-coffee', 'Swedish House Mafia', 80, { prepMinutes: 7, description: 'Signature layered caramel cold brew.' }),
  item('cold-coffee', 'Mud Coffee', 120, { prepMinutes: 8, description: 'Thick chocolate fudge meets rich cold coffee.' }),

  // 10. Falooda
  item('falooda', 'Falooda', 50, { prepMinutes: 8, description: 'Classic rose milk, vermicelli, basil seeds, and ice cream.' }),
  item('falooda', 'Royal Falooda', 100, { isPopular: true, prepMinutes: 9, description: 'Top-rated Freshly Cafe specialty with rich rose cream, nuts, jelly & scoops.' }),
  item('falooda', 'Arabian Falooda', 110, { prepMinutes: 9, description: 'Loaded with dates, roasted dry fruits, and creamy ice cream.' }),

  // 11. Frappe
  item('frappe', 'Belgium Chocolate', 80, { prepMinutes: 8, description: 'Rich Belgian cocoa blended ice-cold.' }),
  item('frappe', 'Cookie Doky Cocktail', 80, { prepMinutes: 8, description: 'Butter cookie crunch spun into a thick frappe.' }),
  item('frappe', 'KitKat Shake', 80, { prepMinutes: 8, description: 'Crunchy chocolate wafer KitKat frappe.' }),
  item('frappe', 'Oreo Shake', 80, { prepMinutes: 8, description: 'Classic crushed Oreo cream shake.' }),
  item('frappe', 'Shake Shack Carmel', 80, { prepMinutes: 8, description: 'Velvety salted caramel cold frappe.' }),
  item('frappe', 'Vanilla', 80, { prepMinutes: 8, description: 'Smooth classic vanilla cream frappe.' }),
  item('frappe', 'Walk like Egyptian', 80, { prepMinutes: 8, description: 'Signature chocolate-caramel house special frappe.' }),
  item('frappe', 'Belgium Chips', 100, { prepMinutes: 8, description: 'Dark Belgian chocolate chips folded into thick cream.' }),
  item('frappe', 'Hopscotch Butterscotch', 100, { prepMinutes: 8, description: 'Crunchy butterscotch praline blended chilled.' }),
  item('frappe', 'Lotus Biscof Shake', 100, { prepMinutes: 8, description: 'Caramelized Belgian Lotus Biscoff shake.' }),
  item('frappe', 'Monte Carlo Vanilla', 100, { prepMinutes: 8, description: 'Double-rich vanilla biscuit cream shake.' }),
  item('frappe', 'Snickers Shake', 100, { prepMinutes: 8, description: 'Roasted peanut, caramel, and chocolate blended shake.' }),
  item('frappe', 'Nutella Shake', 130, { isPopular: true, prepMinutes: 8, description: 'Indulgent hazelnut Nutella blended thick.' }),

  // 12. Mud Shake
  item('mud-shake', 'Mississippi Mud', 130, { prepMinutes: 8, description: 'Dense dark chocolate fudge mud shake.' }),
  item('mud-shake', 'Oreo Mud', 130, { prepMinutes: 8, description: 'Thick chocolate mud layered with Oreo cookies.' }),
  item('mud-shake', 'KitKat Mud', 130, { prepMinutes: 8, description: 'Rich chocolate mud loaded with KitKat crunch.' }),
  item('mud-shake', 'Lotus Mud', 130, { prepMinutes: 8, description: 'Chocolate mud infused with Biscoff caramel.' }),
  item('mud-shake', 'Cookies Mud', 130, { prepMinutes: 8, description: 'Cookie dough chocolate mud jar.' }),
  item('mud-shake', 'Traffic Jam', 150, { prepMinutes: 9, description: 'Overloaded triple-chocolate, nuts & fudge signature mud.' }),

  // 13. Mocktails
  item('mocktails', 'Lemon Soda', 30, { isPopular: true, prepMinutes: 5, description: 'Sparkling fresh lime soda (sweet, salted, or mixed).' }),
  item('mocktails', 'Jaljeera Soda', 30, { prepMinutes: 5, description: 'Chilled cumin spiced fizz.' }),
  item('mocktails', 'Blue Lime (Slush)', 50, { prepMinutes: 6, description: 'Crushed ice blue curacao citrus slush.' }),
  item('mocktails', 'Red Lime (Slush)', 50, { prepMinutes: 6, description: 'Tangy berry-lime crushed ice slush.' }),
  item('mocktails', 'Virgin Mojito', 60, { prepMinutes: 6, description: 'Muddled garden mint, lime, and sparkling fizz.' }),
  item('mocktails', 'Blue Sea Mojito', 60, { prepMinutes: 6, description: 'Electric blue curacao mint mojito.' }),
  item('mocktails', 'Very Berry Mojito', 60, { prepMinutes: 6, description: 'Mixed berry muddled mint refresher.' }),
  item('mocktails', 'Passion Fruit Mojito', 70, { prepMinutes: 6, description: 'Tropical passion fruit mint mojito.' }),
  item('mocktails', 'Pineapple Mojito', 70, { prepMinutes: 6, description: 'Sweet golden pineapple mint cooler.' }),
  item('mocktails', 'Mango Peri Peri', 70, { prepMinutes: 6, description: 'Sweet mango cooler with a playful spicy rim.' }),
  item('mocktails', 'Range Orange', 70, { prepMinutes: 6, description: 'Zesty orange citrus mint sparkler.' }),
  item('mocktails', 'Kiwi Lime', 70, { prepMinutes: 6, description: 'Tangy kiwi crush with fresh lime and mint.' }),
  item('mocktails', 'Green Apple', 70, { prepMinutes: 6, description: 'Crisp green apple mint sparkler.' }),

  // 14. Milkshake
  item('milkshake', 'Banana Milkshake', 45, { prepMinutes: 6, description: 'Creamy chilled ripe banana shake.' }),
  item('milkshake', 'Rasayana', 45, { prepMinutes: 6, description: 'Coastal banana-jaggery coconut inspired thick shake.' }),
  item('milkshake', 'Muskmelon', 50, { prepMinutes: 6, description: 'Smooth chilled muskmelon milk blend.' }),
  item('milkshake', 'Papaya', 50, { prepMinutes: 6, description: 'Ripe sweet papaya milk shake.' }),
  item('milkshake', 'Apple', 60, { prepMinutes: 6, description: 'Fresh apple blended with chilled milk.' }),
  item('milkshake', 'Chickoo', 60, { prepMinutes: 6, description: 'Sweet sapota fruit blended thick.' }),
  item('milkshake', 'Avocado', 80, { prepMinutes: 7, description: 'Silky rich avocado butter-fruit milkshake.' }),
  item('milkshake', 'Jackfruit', 80, { prepMinutes: 7, description: 'Coastal sweet jackfruit creamy milkshake.' }),
  item('milkshake', 'Dry Fruit Shake', 80, { prepMinutes: 7, description: 'Almonds, cashews, dates & figs power shake.' }),
  item('milkshake', 'Tropical Mix Fruit', 80, { prepMinutes: 7, description: 'Vibrant medley of tropical fruits.' }),
  item('milkshake', 'Very Berry Strawberry', 80, { prepMinutes: 7, description: 'Sweet strawberry thick milkshake.' }),

  // 15. Juice
  item('juice', 'Lime Juice', 25, { prepMinutes: 5, description: 'Freshly squeezed sweet or salted lime juice.' }),
  item('juice', 'Jaljeera', 25, { prepMinutes: 5, description: 'Chilled tangy cumin-mint digestive cooler.' }),
  item('juice', 'Ginger Lime', 30, { prepMinutes: 5, description: 'Zesty fresh ginger pressed with lime.' }),
  item('juice', 'Moroccan Mint Lime', 35, { prepMinutes: 5, description: 'Fragrant mint muddled with fresh lime.' }),
  item('juice', 'Watermelon', 40, { prepMinutes: 6, description: '100% cold-pressed sweet watermelon.' }),

  // 16. Ice Cream
  item('ice-cream', 'Half Gudbad', 60, { prepMinutes: 7, description: 'Coastal layered Gudbad ice cream in a lighter portion.' }),
  item('ice-cream', 'Fruit salad with Ice Cream', 70, { prepMinutes: 7, description: 'Fresh seasonal fruits topped with creamy scoop.' }),
  item('ice-cream', 'Brownie with Ice Cream', 80, { prepMinutes: 8, description: 'Warm chocolate brownie paired with vanilla scoop.' }),
  item('ice-cream', 'Lotus with Ice Cream', 80, { prepMinutes: 7, description: 'Warm Biscoff drizzle over chilled ice cream.' }),
  item('ice-cream', 'Oreo with Ice Cream', 80, { prepMinutes: 7, description: 'Crushed Oreo fudge over ice cream.' }),
  item('ice-cream', 'Gudbad', 100, { isPopular: true, prepMinutes: 8, description: 'Coastal Karnataka classic layered ice cream with fruits, jelly & nuts.' }),
  item('ice-cream', 'Royal Gudbad', 120, { prepMinutes: 8, description: 'Extra-rich Gudbad loaded with dry fruits and triple scoops.' }),

  // 17. Sundae
  item('sundae', 'Death by Chocolate', 130, { prepMinutes: 9, description: 'Brownie, chocolate ice cream, hot fudge & choco chips.' }),
  item('sundae', 'Nutella Brownie', 150, { prepMinutes: 9, description: 'Fudge brownie drenched in warm Nutella.' }),
  item('sundae', 'Nutella cookies', 150, { prepMinutes: 9, description: 'Crunchy cookies folded into Nutella and ice cream.' }),
  item('sundae', 'Nutella Lotus', 150, { prepMinutes: 9, description: 'Nutella & Lotus Biscoff layered sundae.' }),
  item('sundae', 'Nutella Oreo', 150, { prepMinutes: 9, description: 'Oreo crumble and warm Nutella fudge over cream.' }),

  // 18. Water & Add-ons
  item('extras', 'Water 500ml', 10, { prepMinutes: 2, description: 'Chilled packaged drinking water (₹10).' }),
  item('extras', 'Water 1L', 20, { prepMinutes: 2, description: 'Chilled 1-litre packaged drinking water (₹20).' }),
  item('extras', 'Add Extra Dip', 10, { prepMinutes: 2, description: 'Extra portion of garlic mayo / spicy dip.' }),
  item('extras', 'Add Extra Cheese', 20, { prepMinutes: 2, description: 'Extra portion of melted cheese.' })
];

async function createDatabase(dbPath) {
  const db = createDbClient(dbPath);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('customer', 'admin')),
      default_address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK(role IN ('customer', 'admin')),
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT '🍽️',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price REAL NOT NULL,
      variants_json TEXT,
      addons_json TEXT,
      image_url TEXT NOT NULL DEFAULT '',
      is_veg INTEGER NOT NULL DEFAULT 1,
      is_popular INTEGER NOT NULL DEFAULT 0,
      is_available INTEGER NOT NULL DEFAULT 1,
      prep_minutes INTEGER NOT NULL DEFAULT 12,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS domain_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      target_role TEXT NOT NULL CHECK(target_role IN ('admin', 'customer', 'all-customers')),
      target_user_id INTEGER,
      event_name TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS promo_codes (
      code TEXT PRIMARY KEY,
      description TEXT NOT NULL,
      discount_type TEXT NOT NULL CHECK(discount_type IN ('percent', 'flat')),
      discount_value REAL NOT NULL,
      min_order REAL NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS store_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      customer_id INTEGER NOT NULL REFERENCES users(id),
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      fulfillment_type TEXT NOT NULL CHECK(fulfillment_type IN ('dine-in', 'takeaway', 'drive-through', 'delivery')),
      no_contact_delivery INTEGER NOT NULL DEFAULT 0,
      table_number TEXT NOT NULL DEFAULT '',
      vehicle_info TEXT NOT NULL DEFAULT '',
      delivery_address TEXT NOT NULL DEFAULT '',
      schedule_slot TEXT NOT NULL DEFAULT 'ASAP',
      payment_method TEXT NOT NULL CHECK(payment_method IN ('upi', 'cash', 'card')),
      payment_status TEXT NOT NULL DEFAULT 'pending',
      promo_code TEXT NOT NULL DEFAULT '',
      subtotal REAL NOT NULL,
      discount_amount REAL NOT NULL DEFAULT 0,
      tax_amount REAL NOT NULL DEFAULT 0,
      delivery_fee REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK(status IN ('pending', 'confirmed', 'preparing', 'ready', 'out-for-delivery', 'completed', 'cancelled')),
      cancel_reason TEXT NOT NULL DEFAULT '',
      estimated_minutes INTEGER NOT NULL DEFAULT 18,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      menu_item_id INTEGER REFERENCES menu_items(id) ON DELETE SET NULL,
      item_name TEXT NOT NULL,
      variant_name TEXT NOT NULL DEFAULT '',
      addons_json TEXT NOT NULL DEFAULT '[]',
      spice_level TEXT NOT NULL DEFAULT '',
      sweetness_level TEXT NOT NULL DEFAULT '',
      special_instructions TEXT NOT NULL DEFAULT '',
      unit_price REAL NOT NULL,
      quantity INTEGER NOT NULL,
      line_total REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS favorites (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
      PRIMARY KEY (user_id, menu_item_id)
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS occasion_inquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      contact_name TEXT NOT NULL,
      contact_phone TEXT NOT NULL,
      event_date TEXT NOT NULL,
      guest_count INTEGER NOT NULL,
      occasion_type TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new', 'contacted', 'confirmed', 'closed')),
      created_at TEXT NOT NULL
    );
  `);

  // Safe column migration for existing databases
  const cols = (await db.all('PRAGMA table_info(menu_items)')).map((c) => c.name);
  if (!cols.includes('image_url')) {
    await db.exec("ALTER TABLE menu_items ADD COLUMN image_url TEXT NOT NULL DEFAULT '';");
  }

  await seedInitialData(db);
  await syncCatalogImages(db);
  return db;
}

async function syncCatalogImages(db) {
  const rows = await db.all(
    "SELECT id, name, image_url FROM menu_items WHERE image_url = '' OR image_url LIKE '/images/menu/%' OR image_url LIKE '/images/simple/%' OR image_url LIKE '/api/item-image/%'"
  );
  if (rows.length === 0) return;
  const updates = [];
  for (const r of rows) {
    const mapped = IMAGE_CATALOG[r.name] || '';
    if (r.image_url !== mapped) updates.push([mapped, r.id]);
  }
  if (updates.length === 0) return;
  await db.transaction(async (tx) => {
    for (const [mapped, id] of updates) {
      await tx.run('UPDATE menu_items SET image_url = ? WHERE id = ?', mapped, id);
    }
  });
}

async function seedInitialData(db) {
  const catRow = await db.get('SELECT COUNT(*) AS cnt FROM categories');
  const categoryCount = Number(catRow?.cnt || 0);
  const now = new Date().toISOString();

  if (categoryCount === 0) {
    await db.transaction(async (tx) => {
      const catIdBySlug = {};
      for (const cat of CATEGORIES) {
        const res = await tx.run(
          'INSERT INTO categories (slug, name, icon, sort_order) VALUES (?, ?, ?, ?)',
          cat.slug,
          cat.name,
          cat.icon,
          cat.sortOrder
        );
        catIdBySlug[cat.slug] = Number(res.lastInsertRowid);
      }

      for (const m of MENU_SEED) {
        await tx.run(
          `INSERT INTO menu_items
           (category_id, name, description, price, variants_json, addons_json, is_veg, is_popular, is_available, prep_minutes, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
          catIdBySlug[m.category],
          m.name,
          m.description,
          m.price,
          m.variants ? JSON.stringify(m.variants) : null,
          m.addons ? JSON.stringify(m.addons) : null,
          m.isVeg ? 1 : 0,
          m.isPopular ? 1 : 0,
          m.prepMinutes,
          now
        );
      }
    });
  }

  const userRow = await db.get('SELECT COUNT(*) AS cnt FROM users');
  const userCount = Number(userRow?.cnt || 0);
  if (userCount === 0) {
    await db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO users (name, email, phone, password_hash, role, default_address, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        'Freshly Cafe Admin',
        'admin@freshlycafe.in',
        '8217821871',
        hashPassword('FreshlyAdmin@2026'),
        'admin',
        'Main Road, Near Zoom Supermarket, Kavradi Proper, Karnataka 576211',
        now
      );

      const defaults = {
        cafeName: 'Freshly Cafe',
        tagline: 'Serving freshness in every bite — Al Faham • Shawarma • Pizza • Burgers • Shakes',
        address: 'Main Road, Near Zoom Supermarket, Kavradi Proper (Kandlur), Karnataka 576211',
        logoUrl: '/images/logo.png',
        phonePrimary: '82178 21871',
        phoneOccasions: '98443 40607',
        whatsappNumber: '918217821871',
        regularHours: '12:00 PM – 11:00 PM',
        deliveryHours: '5:00 PM – 10:30 PM',
        acceptingOrders: 'true',
        deliveryEnabled: 'true',
        enforceDeliveryWindow: 'false',
        gstPercent: '0',
        deliveryFee: '30',
        freeDeliveryAbove: '500',
        basePrepMinutes: '15',
        appVersion: '2.1.0',
        androidVersionCode: '2',
        updateTitle: 'Freshly Cafe Brand Theme & Smart Updates',
        updateNotes: 'Aligned app colors with our Freshly Cafe scarlet red & vanilla cream logo and added automatic update suggestions.',
        apkDownloadUrl: '/downloads/freshly-cafe-customer.apk'
      };
      for (const [k, v] of Object.entries(defaults)) {
        await tx.run('INSERT INTO store_settings (key, value) VALUES (?, ?)', k, v);
      }
    });
  }
}

module.exports = {
  createDatabase,
  CATEGORIES,
  MENU_SEED
};
