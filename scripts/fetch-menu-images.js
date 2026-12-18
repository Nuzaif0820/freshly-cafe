const fs = require('node:fs');
const path = require('node:path');
const { MENU_SEED } = require('../src/db');

const OUT_DIR = path.join(__dirname, '..', 'public', 'images', 'menu');
const MAP_FILE = path.join(__dirname, '..', 'src', 'imageCatalog.json');

const ITEM_QUERY_GROUPS = [
  // Al Faham & Tikka
  { match: /^Quarter Chicken Al Faham$/i, key: 'al-faham-quarter', query: 'Al Faham grilled chicken' },
  { match: /^Half Chicken Al Faham$/i, key: 'al-faham-half', query: 'Arabian grilled chicken platter' },
  { match: /^Full Chicken Al Faham$/i, key: 'al-faham-full', fileTitle: 'File:Roast Chicken.jpg', force: true },
  { match: /^Chicken Tikka 5pc$/i, key: 'chicken-tikka', query: 'Chicken Tikka tandoori' },

  // Shawarma
  { match: /^(Shawarma|Meat Shawarma)$/i, key: 'shawarma-wrap', query: 'chicken shawarma wrap' },
  { match: /^(Plate Shawarma|Meat Plate Shawarma)$/i, key: 'shawarma-plate', fileTitle: 'File:Plate shawarma.jpg' },
  { match: /^Extra Khubuz$/i, key: 'khubuz', query: 'pita bread khubz' },

  // Pizza
  { match: /^Margarita Pizza$/i, key: 'pizza-margherita', query: 'Margherita pizza' },
  { match: /^Corn Pizza$/i, key: 'pizza-corn', query: 'sweet corn cheese pizza' },
  { match: /^Chicken Barbeque Pizza$/i, key: 'pizza-bbq', query: 'BBQ chicken pizza' },
  { match: /^(Chicken Pizza|Spicy Chicken Ranch Pizza|Freshly Special Pizza.*)$/i, key: 'pizza-chicken', query: 'chicken pizza mozzarella' },

  // Burger
  { match: /^Aloo Tikki Burger$/i, key: 'burger-aloo', query: 'veggie patty burger' },
  { match: /^Veg Burger$/i, key: 'burger-veg', query: 'vegetarian burger lettuce' },
  { match: /^Chicken Mini Burger/i, key: 'burger-mini', fileTitle: 'File:Chicken Sliders.jpg' },
  { match: /^(Chicken Zinger Burger|Jumbo Chicken Zinger Burger)$/i, key: 'burger-zinger', query: 'crispy fried chicken burger' },
  { match: /^(Chicken Patty Burger|Chicken Tikka Burger)$/i, key: 'burger-chicken', query: 'chicken burger bun' },

  // Fried Chicken
  { match: /^(1 Pc Chicken|3 Pc Chicken)$/i, key: 'fried-chicken-pcs', query: 'crispy fried chicken pieces' },
  { match: /^(6 Pc Chicken|12 Pc Chicken)$/i, key: 'fried-chicken-bucket', query: 'fried chicken basket' },
  { match: /^(2 Pc Strips|4 Pc Chicken Strips)$/i, key: 'chicken-strips', query: 'chicken tenders strips' },
  { match: /^Chicken Popcorn$/i, key: 'chicken-popcorn', fileTitle: 'File:Chicken Popcorn.jpg' },
  { match: /^Chicken Wings$/i, key: 'chicken-wings', query: 'crispy fried chicken wings' },

  // Sandwich
  { match: /^(Veg Sandwich|Corn Sandwich)$/i, key: 'sandwich-veg', query: 'grilled vegetable sandwich' },
  { match: /^(Chicken Sandwich|Chicken Peri Peri Sandwich)$/i, key: 'sandwich-chicken', query: 'grilled chicken club sandwich' },
  { match: /^Twister Roll$/i, key: 'twister-roll', query: 'chicken wrap tortilla roll' },

  // Momo
  { match: /^Veg Momo$/i, key: 'momo-veg', query: 'steamed vegetable momos dumplings' },
  { match: /^(Chicken Momo|Chicken Schezwan Momo|Chicken Tikka Momo)$/i, key: 'momo-chicken', fileTitle: 'File:Chicken momo.jpg' },

  // French Fries
  { match: /^French Fries$/i, key: 'fries-classic', query: 'crispy french fries' },
  { match: /^Peri Peri Fries$/i, key: 'fries-periperi', query: 'french fries masala' },
  { match: /^Chicken Cheese Fries$/i, key: 'fries-cheese', query: 'loaded cheese fries' },

  // Cold Coffee
  { match: /^Ishara Kafi$/i, key: 'cold-coffee-ishara', fileTitle: 'File:Cold Coffee 2.jpg', force: true },
  { match: /^Coffee on the Rocks$/i, key: 'iced-coffee', query: 'iced espresso coffee glass' },
  { match: /^(Belgium Coffee|Swedish House Mafia|Mud Coffee)$/i, key: 'chocolate-cold-coffee', fileTitle: 'File:Chocolate Cold Coffee.jpg', force: true },

  // Falooda
  { match: /^Falooda$/i, key: 'falooda-classic', query: 'falooda rose milk ice cream' },
  { match: /^Royal Falooda$/i, key: 'falooda-royal', query: 'royal falooda dessert glass' },
  { match: /^Arabian Falooda$/i, key: 'falooda-arabian', query: 'falooda dry fruits ice cream' },

  // Frappe & Mud Shake
  { match: /^(Oreo Shake|Oreo Mud)$/i, key: 'shake-oreo', query: 'oreo milkshake whipped cream' },
  { match: /^(KitKat Shake|KitKat Mud|Snickers Shake)$/i, key: 'shake-kitkat', query: 'chocolate milkshake glass' },
  { match: /^(Nutella Shake|Belgium Chocolate|Belgium Chips|Mississippi Mud)$/i, key: 'shake-chocolate', query: 'dark chocolate milkshake' },
  { match: /^(Lotus Biscof Shake|Lotus Mud|Shake Shack Carmel|Hopscotch Butterscotch)$/i, key: 'shake-caramel', query: 'caramel milkshake whipped cream' },
  { match: /^(Vanilla|Monte Carlo Vanilla|Cookie Doky Cocktail|Cookies Mud|Walk like Egyptian|Traffic Jam)$/i, key: 'shake-vanilla-cookie', query: 'vanilla cookies milkshake' },

  // Mocktails
  { match: /^Blue Lime \(Slush\)|^Blue Sea Mojito$/i, key: 'mocktail-blue', fileTitle: 'File:Blue Lemonade.jpg' },
  { match: /^Red Lime \(Slush\)|^Very Berry Mojito$/i, key: 'mocktail-berry', query: 'strawberry mojito drink' },
  { match: /^Virgin Mojito$/i, key: 'mojito-virgin', query: 'virgin mojito mint lime' },
  { match: /^(Lemon Soda|Jaljeera Soda)$/i, key: 'lemon-soda', query: 'fresh lime soda drink' },
  { match: /^(Passion Fruit Mojito|Pineapple Mojito|Mango Peri Peri|Range Orange)$/i, key: 'mocktail-citrus', query: 'orange cocktail glass' },
  { match: /^(Kiwi Lime|Green Apple)$/i, key: 'mocktail-green', fileTitle: 'File:Kiwi juice drink.jpg' },

  // Milkshake
  { match: /^(Banana Milkshake|Rasayana)$/i, key: 'milkshake-banana', fileTitle: 'File:Banana Milkshake.jpg' },
  { match: /^(Mango|Papaya|Muskmelon|Chickoo|Jackfruit)$/i, key: 'milkshake-mango', fileTitle: 'File:Mango Shake.jpg' },
  { match: /^Avocado$/i, key: 'milkshake-avocado', query: 'avocado smoothie' },
  { match: /^(Apple|Dry Fruit Shake|Tropical Mix Fruit)$/i, key: 'milkshake-dryfruit', query: 'dry fruit milkshake almonds' },
  { match: /^Very Berry Strawberry$/i, key: 'milkshake-strawberry', query: 'strawberry milkshake glass' },

  // Juice
  { match: /^Watermelon$/i, key: 'juice-watermelon', query: 'fresh watermelon juice glass' },
  { match: /^Jaljeera$/i, key: 'juice-jaljeera', fileTitle: 'File:Jal Jeera.JPG' },
  { match: /^(Lime Juice|Ginger Lime|Moroccan Mint Lime)$/i, key: 'juice-lime', fileTitle: 'File:Mint lemonade.jpg' },

  // Ice Cream & Sundae
  { match: /^(Gudbad|Half Gudbad|Royal Gudbad)$/i, key: 'icecream-gudbad', query: 'gadbad ice cream sundae' },
  { match: /^Fruit salad with Ice Cream$/i, key: 'icecream-fruit', query: 'fruit salad with ice cream' },
  { match: /^(Brownie with Ice Cream|Nutella Brownie)$/i, key: 'sundae-brownie', query: 'chocolate brownie with vanilla ice cream' },
  { match: /^(Lotus with Ice Cream|Oreo with Ice Cream|Nutella cookies|Nutella Lotus|Nutella Oreo)$/i, key: 'sundae-cookies', fileTitle: 'File:Chocolate Ice Cream Sundae (5076304681).jpg', force: true },
  { match: /^Death by Chocolate$/i, key: 'sundae-dbc', query: 'hot fudge chocolate sundae' },

  // Extras
  { match: /^Water (500ml|1L)$/i, key: 'water-bottle', fileTitle: 'File:Plastic Water Bottle.jpg', force: true },
  { match: /^Add Extra Dip$/i, key: 'extra-dip', fileTitle: 'File:Toum (Lebanese Garlic Sauce).JPG' },
  { match: /^Add Extra Cheese$/i, key: 'extra-cheese', query: 'melted cheddar cheese' }
];

function matchGroup(item) {
  for (const g of ITEM_QUERY_GROUPS) {
    if (g.match.test(item.name)) return g;
  }
  return { key: item.category, query: `${item.name} food` };
}

const BAD_WORDS = ['logo', 'map', 'flag', 'icon', 'manual', 'book', '1912', 'andes', 'factory', 'twin lakes', 'page'];

async function getWikimediaByTitle(fileTitle) {
  const url =
    'https://commons.wikimedia.org/w/api.php?action=query' +
    `&titles=${encodeURIComponent(fileTitle)}` +
    '&prop=imageinfo&iiprop=url|mime&iiurlwidth=520&format=json';

  const res = await fetch(url, {
    headers: { 'User-Agent': 'FreshlyCafeImageFetcher/1.0 (https://freshlycafe.in)' }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching title ${fileTitle}`);
  const data = await res.json();
  const pages = Object.values(data.query?.pages || {});
  for (const p of pages) {
    const info = p.imageinfo?.[0];
    if (info && (info.thumburl || info.url)) {
      return { title: p.title, imgUrl: info.thumburl || info.url };
    }
  }
  return null;
}

async function searchWikimediaImage(query) {
  const url =
    'https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6' +
    `&gsrsearch=${encodeURIComponent(query + ' filetype:bitmap')}` +
    '&gsrlimit=8&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=520&format=json';

  const res = await fetch(url, {
    headers: { 'User-Agent': 'FreshlyCafeImageFetcher/1.0 (https://freshlycafe.in)' }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} searching ${query}`);
  const data = await res.json();
  const pages = Object.values(data.query?.pages || {});

  for (const p of pages) {
    const info = p.imageinfo?.[0];
    if (!info) continue;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(info.mime)) continue;
    const titleLower = (p.title || '').toLowerCase();
    if (BAD_WORDS.some((w) => titleLower.includes(w))) continue;
    const imgUrl = info.thumburl || info.url;
    if (imgUrl) return { title: p.title, imgUrl };
  }
  return null;
}

async function downloadFile(url, destPath) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'FreshlyCafeImageFetcher/1.0 (https://freshlycafe.in)' }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} downloading ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1500) throw new Error(`Downloaded image too small (${buf.length} bytes)`);
  fs.writeFileSync(destPath, buf);
  return buf.length;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const uniqueGroups = new Map();
  for (const item of MENU_SEED) {
    const g = matchGroup(item);
    if (!uniqueGroups.has(g.key)) {
      uniqueGroups.set(g.key, g);
    }
  }

  const keyToLocalPath = {};
  for (const [key, g] of uniqueGroups.entries()) {
    const existingJpg = path.join(OUT_DIR, `${key}.jpg`);
    const existingPng = path.join(OUT_DIR, `${key}.png`);
    if (!g.force && fs.existsSync(existingJpg)) {
      keyToLocalPath[key] = `/images/menu/${key}.jpg`;
      continue;
    }
    if (!g.force && fs.existsSync(existingPng)) {
      keyToLocalPath[key] = `/images/menu/${key}.png`;
      continue;
    }

    try {
      const hit = g.fileTitle
        ? await getWikimediaByTitle(g.fileTitle)
        : await searchWikimediaImage(g.query);
      if (!hit) {
        console.warn(`NO HIT for [${key}] "${g.fileTitle || g.query}"`);
        continue;
      }
      const ext = hit.imgUrl.toLowerCase().includes('.png') ? 'png' : 'jpg';
      const fileName = `${key}.${ext}`;
      const dest = path.join(OUT_DIR, fileName);
      const bytes = await downloadFile(hit.imgUrl, dest);
      keyToLocalPath[key] = `/images/menu/${fileName}`;
      console.log(`OK [${key}] -> ${fileName} (${Math.round(bytes / 1024)} KB) <- ${hit.title}`);
    } catch (err) {
      console.warn(`ERR [${key}]: ${err.message}`);
    }
    await new Promise((r) => setTimeout(r, 150));
  }

  const itemMap = {};
  for (const item of MENU_SEED) {
    const g = matchGroup(item);
    if (keyToLocalPath[g.key]) {
      itemMap[item.name] = keyToLocalPath[g.key];
    }
  }

  fs.writeFileSync(MAP_FILE, JSON.stringify(itemMap, null, 2));
  console.log(`\nMapped ${Object.keys(itemMap).length} / ${MENU_SEED.length} menu items to real photos in ${MAP_FILE}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
