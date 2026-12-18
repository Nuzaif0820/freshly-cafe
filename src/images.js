function esc(str) {
  return String(str || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function resolveFlavor(name, categorySlug) {
  const n = (name || '').toLowerCase();
  if (n.includes('blue') || n.includes('water')) {
    return { main: '#0284c7', light: '#e0f2fe', accent: '#38bdf8', bg1: '#e0f2fe', bg2: '#bae6fd' };
  }
  if (n.includes('watermelon') || n.includes('red lime') || n.includes('strawberry') || n.includes('berry')) {
    return { main: '#e11d48', light: '#ffe4e6', accent: '#fb7185', bg1: '#fff1f2', bg2: '#fecdd3' };
  }
  if (n.includes('mango') || n.includes('pineapple') || n.includes('orange') || n.includes('passion') || n.includes('papaya') || n.includes('butterscotch') || n.includes('caramel') || n.includes('carmel')) {
    return { main: '#d97706', light: '#fef3c7', accent: '#fbbf24', bg1: '#fffbeb', bg2: '#fde68a' };
  }
  if (n.includes('kiwi') || n.includes('green apple') || n.includes('mint') || n.includes('avocado') || n.includes('lime') || n.includes('jaljeera') || n.includes('virgin mojito')) {
    return { main: '#16a34a', light: '#dcfce7', accent: '#4ade80', bg1: '#f0fdf4', bg2: '#bbf7d0' };
  }
  if (n.includes('falooda') || n.includes('rasayana')) {
    return { main: '#db2777', light: '#fce7f3', accent: '#f472b6', bg1: '#fdf2f8', bg2: '#fbcfe8' };
  }
  if (n.includes('oreo') || n.includes('chocolate') || n.includes('mud') || n.includes('nutella') || n.includes('brownie') || n.includes('kitkat') || n.includes('snickers') || n.includes('belgium') || n.includes('coffee') || n.includes('kafi') || n.includes('mafia') || n.includes('cookies')) {
    return { main: '#5c2d16', light: '#f5ebe0', accent: '#a47148', bg1: '#faf3eb', bg2: '#ead8c4' };
  }
  if (n.includes('lotus') || n.includes('biscoff') || n.includes('chickoo') || n.includes('jackfruit')) {
    return { main: '#b45309', light: '#fef3c7', accent: '#d97706', bg1: '#fff7ed', bg2: '#fed7aa' };
  }
  if (categorySlug === 'al-faham' || categorySlug === 'shawarma' || categorySlug === 'fried-chicken') {
    return { main: '#b91c1c', light: '#fee2e2', accent: '#ea580c', bg1: '#fff7ed', bg2: '#ffedd5' };
  }
  return { main: '#8a1f2e', light: '#f6e9ea', accent: '#c9a24d', bg1: '#faf4ea', bg2: '#f3e5d0' };
}

function renderDishArtwork(item) {
  const slug = item.categorySlug || '';
  const name = item.name || '';
  const n = name.toLowerCase();
  const fl = resolveFlavor(name, slug);

  if (slug === 'pizza') {
    const isCorn = n.includes('corn');
    const isBbq = n.includes('barbeque') || n.includes('bbq');
    const isChicken = n.includes('chicken') || n.includes('special');
    const isRanch = n.includes('ranch');
    return `
      <ellipse cx="160" cy="112" rx="88" ry="88" fill="#d99b52"/>
      <circle cx="160" cy="110" r="78" fill="#e6a95c"/>
      <circle cx="160" cy="110" r="65" fill="#c8372d"/>
      <circle cx="160" cy="110" r="60" fill="#ffd15c"/>
      <g stroke="#e09f3e" stroke-width="1.5" opacity="0.55">
        <line x1="160" y1="45" x2="160" y2="175"/>
        <line x1="95" y1="110" x2="225" y2="110"/>
        <line x1="114" y1="64" x2="206" y2="156"/>
        <line x1="206" y1="64" x2="114" y2="156"/>
      </g>
      ${
        isCorn
          ? `<g fill="#f59e0b"><circle cx="132" cy="82" r="5"/><circle cx="182" cy="84" r="5"/><circle cx="155" cy="108" r="5"/><circle cx="128" cy="130" r="5"/><circle cx="186" cy="132" r="5"/><circle cx="162" cy="146" r="5"/><circle cx="144" cy="74" r="4.5"/><circle cx="176" cy="112" r="4.5"/></g>`
          : isChicken
          ? `<g fill="${isBbq ? '#7c2d12' : '#b45309'}"><rect x="122" y="76" width="16" height="11" rx="4"/><rect x="172" y="80" width="16" height="11" rx="4"/><rect x="148" y="102" width="18" height="12" rx="4"/><rect x="124" y="128" width="16" height="11" rx="4"/><rect x="176" y="128" width="16" height="11" rx="4"/></g>
             <g fill="none" stroke="#9333ea" stroke-width="2.5" opacity="0.65"><circle cx="148" cy="82" r="7"/><circle cx="182" cy="110" r="7"/><circle cx="144" cy="140" r="7"/></g>`
          : `<g fill="#16a34a"><ellipse cx="136" cy="84" rx="9" ry="5" transform="rotate(-25 136 84)"/><ellipse cx="182" cy="92" rx="9" ry="5" transform="rotate(20 182 92)"/><ellipse cx="146" cy="132" rx="9" ry="5" transform="rotate(15 146 132)"/><ellipse cx="176" cy="138" rx="9" ry="5" transform="rotate(-30 176 138)"/></g>`
      }
      ${isRanch ? `<path d="M115 98 Q160 76 205 98 Q160 120 115 136 Q160 156 200 132" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" opacity="0.88"/>` : ''}
      <g fill="#22c55e"><circle cx="160" cy="70" r="4"/><circle cx="118" cy="112" r="4"/><circle cx="200" cy="112" r="4"/></g>
    `;
  }

  if (slug === 'burger') {
    const isMini4 = n.includes('4pc');
    const isJumbo = n.includes('jumbo');
    const isVeg = item.isVeg;
    const drawBurger = (cx, cy, sc = 1) => `
      <g transform="translate(${cx},${cy}) scale(${sc})">
        <ellipse cx="0" cy="40" rx="58" ry="12" fill="rgba(43,29,20,0.14)"/>
        <path d="M-50 18 Q-50 34 0 34 Q50 34 50 18 Z" fill="#d99242"/>
        <rect x="-54" y="4" width="108" height="16" rx="8" fill="${isVeg ? '#854d0e' : '#9a3412'}"/>
        <polygon points="-50,4 50,4 38,16 0,10 -38,16" fill="#facc15"/>
        <path d="M-54 2 Q-38 -7 -22 2 Q-6 -7 10 2 Q26 -7 42 2 Q52 -3 54 4 L-54 4 Z" fill="#22c55e"/>
        <rect x="-46" y="-4" width="92" height="6" rx="3" fill="#ef4444"/>
        <path d="M-52 -4 Q-52 -42 0 -42 Q52 -42 52 -4 Z" fill="#e59a45"/>
        <g fill="#fef3c7"><ellipse cx="-18" cy="-26" rx="3.5" ry="2"/><ellipse cx="4" cy="-31" rx="3.5" ry="2"/><ellipse cx="22" cy="-24" rx="3.5" ry="2"/><ellipse cx="-6" cy="-18" rx="3.5" ry="2"/><ellipse cx="14" cy="-16" rx="3.5" ry="2"/></g>
      </g>
    `;
    return isMini4
      ? `${drawBurger(112, 114, 0.78)}${drawBurger(208, 114, 0.78)}`
      : drawBurger(160, 112, isJumbo ? 1.18 : 1.0);
  }

  if (slug === 'al-faham') {
    const isTikka = n.includes('tikka');
    return `
      <ellipse cx="160" cy="126" rx="94" ry="52" fill="#2b1d14"/>
      <ellipse cx="160" cy="122" rx="84" ry="44" fill="#3f2b1f" stroke="#c9a24d" stroke-width="2"/>
      ${
        isTikka
          ? `<line x1="90" y1="120" x2="230" y2="120" stroke="#d1d5db" stroke-width="4" stroke-linecap="round"/>
             <g fill="#c2410c"><rect x="106" y="106" width="22" height="26" rx="7"/><rect x="134" y="106" width="22" height="26" rx="7"/><rect x="162" y="106" width="22" height="26" rx="7"/><rect x="190" y="106" width="22" height="26" rx="7"/></g>`
          : `<path d="M98 118 Q112 80 156 84 Q196 86 212 118 Q196 146 150 144 Q112 142 98 118 Z" fill="#b45309"/>
             <path d="M110 118 Q128 92 166 94 Q192 96 202 118 Q186 136 146 136 Z" fill="#9a3412"/>
             <g stroke="#291208" stroke-width="3.5" stroke-linecap="round" opacity="0.65">
               <line x1="124" y1="98" x2="144" y2="132"/><line x1="146" y1="95" x2="166" y2="134"/><line x1="168" y1="98" x2="188" y2="130"/>
             </g>`
      }
      <circle cx="222" cy="96" r="14" fill="#fffbeb" stroke="#e5e7eb" stroke-width="2"/>
      <circle cx="102" cy="144" r="12" fill="#84cc16"/>
      <circle cx="102" cy="144" r="9" fill="#bef264"/>
    `;
  }

  if (slug === 'shawarma') {
    const isPlate = n.includes('plate');
    return isPlate
      ? `
        <ellipse cx="160" cy="120" rx="92" ry="54" fill="#ffffff" stroke="#e5dccf" stroke-width="3"/>
        <ellipse cx="136" cy="116" rx="44" ry="26" fill="#9a3412"/>
        <path d="M108 112 Q136 96 164 114" fill="none" stroke="#fed7aa" stroke-width="4"/>
        <ellipse cx="204" cy="108" rx="28" ry="22" fill="#f3d5a5"/>
        <circle cx="196" cy="142" r="15" fill="#fffbeb" stroke="#e5e7eb" stroke-width="2"/>
        <g fill="#22c55e"><circle cx="110" cy="144" r="7"/><circle cx="128" cy="148" r="6"/></g>
      `
      : `
        <g transform="rotate(-18 160 116)">
          <rect x="78" y="88" width="164" height="54" rx="26" fill="#f3d5a5" stroke="#d9a566" stroke-width="2"/>
          <path d="M84 94 L126 140 M120 88 L162 142 M156 88 L198 142" stroke="#c07a3e" stroke-width="3" opacity="0.5"/>
          <ellipse cx="236" cy="115" rx="18" ry="25" fill="#9a3412"/>
          <circle cx="234" cy="108" r="6" fill="#22c55e"/>
          <circle cx="236" cy="122" r="5" fill="#fffbeb"/>
        </g>
        <circle cx="234" cy="148" r="16" fill="#ffffff" stroke="#e5e7eb" stroke-width="2"/>
        <circle cx="234" cy="148" r="11" fill="#fef3c7"/>
      `;
  }

  if (slug === 'fried-chicken') {
    const isBucket = n.includes('3 pc') || n.includes('6 pc') || n.includes('12 pc');
    return isBucket
      ? `
        <polygon points="110,94 210,94 196,174 124,174" fill="#8a1f2e"/>
        <polygon points="130,94 150,94 146,174 134,174" fill="#ffffff"/>
        <polygon points="170,94 190,94 186,174 174,174" fill="#ffffff"/>
        <ellipse cx="160" cy="94" rx="52" ry="12" fill="#c9a24d"/>
        <g fill="#d97706" stroke="#92400e" stroke-width="2">
          <ellipse cx="134" cy="78" rx="22" ry="15" transform="rotate(-15 134 78)"/>
          <ellipse cx="164" cy="70" rx="24" ry="16"/>
          <ellipse cx="188" cy="80" rx="20" ry="14" transform="rotate(18 188 80)"/>
        </g>
      `
      : `
        <ellipse cx="160" cy="150" rx="84" ry="18" fill="rgba(43,29,20,0.12)"/>
        <g fill="#d97706" stroke="#92400e" stroke-width="2">
          <ellipse cx="132" cy="112" rx="34" ry="22" transform="rotate(-18 132 112)"/>
          <ellipse cx="184" cy="116" rx="30" ry="20" transform="rotate(16 184 116)"/>
        </g>
        <rect x="92" y="114" width="22" height="10" rx="5" fill="#fef3c7" transform="rotate(-18 92 114)"/>
        <circle cx="222" cy="138" r="15" fill="#ffffff" stroke="#e5e7eb" stroke-width="2"/>
        <circle cx="222" cy="138" r="10" fill="#ef4444"/>
      `;
  }

  if (slug === 'sandwich') {
    const isRoll = n.includes('roll');
    return isRoll
      ? `
        <g transform="rotate(-14 160 116)">
          <rect x="86" y="88" width="148" height="48" rx="22" fill="#e9c48b" stroke="#c08d47" stroke-width="2"/>
          <ellipse cx="228" cy="112" rx="16" ry="22" fill="#b45309"/>
          <circle cx="228" cy="105" r="6" fill="#22c55e"/>
        </g>
      `
      : `
        <g>
          <polygon points="88,144 168,66 232,144" fill="#f3d39c" stroke="#c88d42" stroke-width="3"/>
          <polygon points="94,136 168,78 222,136" fill="${item.isVeg ? '#22c55e' : '#b45309'}"/>
          <polygon points="100,132 168,86 216,132" fill="#facc15"/>
          <polygon points="96,154 176,78 240,154" fill="#eab971" stroke="#b97b32" stroke-width="3"/>
        </g>
      `;
  }

  if (slug === 'momo') {
    return `
      <ellipse cx="160" cy="134" rx="84" ry="38" fill="#d9a05b" stroke="#a16a2c" stroke-width="3"/>
      <ellipse cx="160" cy="126" rx="76" ry="32" fill="#f5deb3"/>
      ${[
        [130, 114],
        [170, 108],
        [152, 134],
        [188, 130]
      ]
        .map(
          ([x, y]) => `
        <ellipse cx="${x}" cy="${y}" rx="20" ry="14" fill="#fffaf0" stroke="#e5d3b3" stroke-width="2"/>
        <path d="M${x - 10} ${y - 4} Q${x} ${y - 12} ${x + 10} ${y - 4}" fill="none" stroke="#d4bc94" stroke-width="2"/>`
        )
        .join('')}
      <circle cx="224" cy="148" r="15" fill="#ffffff" stroke="#e5e7eb" stroke-width="2"/>
      <circle cx="224" cy="148" r="10" fill="#dc2626"/>
    `;
  }

  if (slug === 'french-fries') {
    const isPeri = n.includes('peri');
    const isCheese = n.includes('cheese');
    return `
      <g fill="#facc15" stroke="#eab308" stroke-width="1.5">
        <rect x="118" y="54" width="12" height="72" rx="4" transform="rotate(-10 118 54)"/>
        <rect x="134" y="46" width="12" height="78" rx="4" transform="rotate(-4 134 46)"/>
        <rect x="150" y="42" width="12" height="82" rx="4"/>
        <rect x="166" y="46" width="12" height="78" rx="4" transform="rotate(5 166 46)"/>
        <rect x="182" y="54" width="12" height="72" rx="4" transform="rotate(10 182 54)"/>
      </g>
      ${isCheese ? `<path d="M112 88 Q160 116 208 88 L200 104 Q160 124 120 104 Z" fill="#f59e0b"/>` : ''}
      ${isPeri ? `<g fill="#dc2626"><circle cx="144" cy="64" r="2.5"/><circle cx="162" cy="58" r="2.5"/><circle cx="176" cy="70" r="2.5"/><circle cx="132" cy="76" r="2.5"/></g>` : ''}
      <polygon points="112,96 208,96 196,174 124,174" fill="#8a1f2e"/>
      <path d="M112 96 Q160 112 208 96" fill="#6f1724"/>
      <circle cx="160" cy="136" r="14" fill="#c9a24d"/>
    `;
  }

  if (slug === 'falooda') {
    return `
      <rect x="155" y="150" width="10" height="24" fill="#e5e7eb"/>
      <ellipse cx="160" cy="176" rx="34" ry="8" fill="#d1d5db"/>
      <path d="M120 72 L200 72 L184 154 Q160 162 136 154 Z" fill="#ffffff" stroke="#e5e7eb" stroke-width="2"/>
      <path d="M133 132 L187 132 L184 152 Q160 158 136 152 Z" fill="#ec4899"/>
      <path d="M128 104 L192 104 L188 132 L132 132 Z" fill="#fbcfe8"/>
      <path d="M123 76 L197 76 L192 104 L128 104 Z" fill="#fde68a"/>
      <circle cx="160" cy="68" r="22" fill="#fffbeb" stroke="#fde68a" stroke-width="2"/>
      <circle cx="160" cy="48" r="6" fill="#e11d48"/>
      <g fill="#22c55e"><circle cx="148" cy="62" r="3"/><circle cx="172" cy="64" r="3"/></g>
      <rect x="178" y="34" width="6" height="58" rx="3" fill="#8a1f2e" transform="rotate(14 178 34)"/>
    `;
  }

  if (slug === 'cold-coffee' || slug === 'frappe' || slug === 'mud-shake') {
    const isOreo = n.includes('oreo');
    const isKitkat = n.includes('kitkat');
    return `
      <rect x="172" y="28" width="7" height="56" rx="3" fill="#c9a24d" transform="rotate(15 172 28)"/>
      <polygon points="122,74 198,74 186,172 134,172" fill="${fl.main}" stroke="#e5e7eb" stroke-width="2"/>
      <path d="M126 96 Q160 112 194 96 L191 124 Q160 134 129 124 Z" fill="${fl.accent}" opacity="0.45"/>
      <path d="M120 74 Q126 50 160 48 Q194 50 200 74 Z" fill="#fffaf3" stroke="#eadcd0" stroke-width="2"/>
      <path d="M132 62 Q160 72 188 62" fill="none" stroke="#4a2511" stroke-width="4" stroke-linecap="round"/>
      ${isOreo ? `<circle cx="144" cy="54" r="11" fill="#1f2937" stroke="#e5e7eb" stroke-width="2"/>` : ''}
      ${isKitkat ? `<rect x="136" y="38" width="12" height="32" rx="2" fill="#7c2d12" transform="rotate(-18 136 38)"/>` : ''}
    `;
  }

  if (slug === 'mocktails' || slug === 'juice' || slug === 'milkshake') {
    return `
      <rect x="174" y="30" width="7" height="56" rx="3" fill="#8a1f2e" transform="rotate(14 174 30)"/>
      <polygon points="124,68 196,68 186,170 134,170" fill="#ffffff" stroke="#d1d5db" stroke-width="2"/>
      <polygon points="128,84 192,84 184,164 136,164" fill="${fl.main}" opacity="0.88"/>
      <rect x="142" y="96" width="16" height="16" rx="3" fill="#ffffff" opacity="0.45" transform="rotate(12 142 96)"/>
      <rect x="164" y="114" width="16" height="16" rx="3" fill="#ffffff" opacity="0.45" transform="rotate(-15 164 114)"/>
      <circle cx="196" cy="70" r="14" fill="#84cc16"/>
      <circle cx="196" cy="70" r="10" fill="#d9f99d"/>
      <ellipse cx="146" cy="72" rx="10" ry="5" fill="#16a34a" transform="rotate(-25 146 72)"/>
    `;
  }

  if (slug === 'ice-cream' || slug === 'sundae') {
    const isBrownie = n.includes('brownie') || n.includes('death');
    return isBrownie
      ? `
        <ellipse cx="160" cy="154" rx="76" ry="18" fill="#2b1d14"/>
        <rect x="116" y="108" width="88" height="38" rx="6" fill="#4a2511"/>
        <circle cx="160" cy="92" r="24" fill="#fffbeb" stroke="#fde68a" stroke-width="2"/>
        <path d="M138 86 Q160 110 182 86 Q172 68 160 68 Q148 68 138 86 Z" fill="#5c2d16"/>
        <circle cx="160" cy="64" r="6" fill="#e11d48"/>
      `
      : `
        <path d="M116 108 L204 108 L184 158 L136 158 Z" fill="#ffffff" stroke="#e5dccf" stroke-width="2.5"/>
        <ellipse cx="160" cy="172" rx="34" ry="8" fill="#e5dccf"/>
        <circle cx="142" cy="96" r="22" fill="#f472b6"/>
        <circle cx="178" cy="96" r="22" fill="#fbbf24"/>
        <circle cx="160" cy="74" r="24" fill="#fffbeb"/>
        <circle cx="160" cy="48" r="6" fill="#e11d48"/>
      `;
  }

  // extras: water bottle, dip, cheese
  if (n.includes('water')) {
    return `
      <rect x="148" y="42" width="24" height="12" rx="3" fill="#0284c7"/>
      <rect x="136" y="54" width="48" height="116" rx="14" fill="#e0f2fe" stroke="#38bdf8" stroke-width="3"/>
      <rect x="136" y="96" width="48" height="34" fill="#0284c7" opacity="0.85"/>
      <text x="160" y="118" text-anchor="middle" fill="#ffffff" font-size="11" font-weight="700" font-family="sans-serif">WATER</text>
    `;
  }
  if (n.includes('cheese')) {
    return `
      <polygon points="104,132 216,132 192,76" fill="#facc15" stroke="#eab308" stroke-width="3"/>
      <polygon points="104,132 216,132 216,154 104,154" fill="#f59e0b"/>
      <circle cx="146" cy="116" r="7" fill="#fef08a"/>
      <circle cx="178" cy="112" r="9" fill="#fef08a"/>
    `;
  }
  return `
    <ellipse cx="160" cy="138" rx="52" ry="20" fill="#ffffff" stroke="#d1d5db" stroke-width="2.5"/>
    <ellipse cx="160" cy="128" rx="44" ry="16" fill="#fef3c7"/>
    <circle cx="160" cy="124" r="6" fill="#ef4444"/>
  `;
}

function renderItemSvg(item) {
  const art = renderDishArtwork(item);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200" width="320" height="200">
  <rect width="320" height="200" fill="#faf6ef"/>
  <ellipse cx="160" cy="166" rx="74" ry="12" fill="rgba(43,29,20,0.06)"/>
  ${art}
</svg>`;
}

module.exports = {
  renderItemSvg
};
