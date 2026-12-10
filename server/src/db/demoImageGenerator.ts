import sharp from 'sharp';

export type ItemVisualKind =
  | 'smartphone'
  | 'laptop'
  | 'wallet'
  | 'id_card'
  | 'earbuds'
  | 'headphones'
  | 'backpack'
  | 'watch'
  | 'bottle'
  | 'umbrella'
  | 'keys'
  | 'book'
  | 'calculator'
  | 'fitness_band'
  | 'glasses'
  | 'usb'
  | 'powerbank'
  | 'lunchbox'
  | 'notebook'
  | 'speaker'
  | 'belt'
  | 'shoes';

interface ColorPalette {
  bg1: string;
  bg2: string;
  primary: string;
  secondary: string;
  accent: string;
}

const PALETTES: Record<string, ColorPalette> = {
  Black: { bg1: '#1e293b', bg2: '#0f172a', primary: '#18181b', secondary: '#27272a', accent: '#6366f1' },
  Charcoal: { bg1: '#1e293b', bg2: '#0f172a', primary: '#27272a', secondary: '#3f3f46', accent: '#6366f1' },
  Blue: { bg1: '#dbeafe', bg2: '#bfdbfe', primary: '#1d4ed8', secondary: '#1e40af', accent: '#60a5fa' },
  Navy: { bg1: '#dbeafe', bg2: '#bfdbfe', primary: '#1e3a8a', secondary: '#172554', accent: '#60a5fa' },
  Brown: { bg1: '#f5ebe0', bg2: '#e6ccb2', primary: '#7f4f24', secondary: '#582f0e', accent: '#b08968' },
  Grey: { bg1: '#e2e8f0', bg2: '#cbd5e1', primary: '#64748b', secondary: '#475569', accent: '#94a3b8' },
  Silver: { bg1: '#f1f5f9', bg2: '#e2e8f0', primary: '#cbd5e1', secondary: '#94a3b8', accent: '#475569' },
  White: { bg1: '#f8fafc', bg2: '#e2e8f0', primary: '#ffffff', secondary: '#e2e8f0', accent: '#6366f1' },
  Ivory: { bg1: '#f8fafc', bg2: '#f1f5f9', primary: '#f8fafc', secondary: '#e2e8f0', accent: '#6366f1' },
  Red: { bg1: '#fee2e2', bg2: '#fecaca', primary: '#dc2626', secondary: '#991b1b', accent: '#f87171' },
  Green: { bg1: '#dcfce7', bg2: '#bbf7d0', primary: '#16a34a', secondary: '#166534', accent: '#4ade80' },
  Purple: { bg1: '#f3e8ff', bg2: '#e9d5ff', primary: '#7e22ce', secondary: '#581c87', accent: '#c084fc' },
  Gold: { bg1: '#fef3c7', bg2: '#fde68a', primary: '#d97706', secondary: '#92400e', accent: '#fbbf24' },
};

function renderItemSvg(kind: ItemVisualKind, colorName: string, variantSeed = 0): string {
  const p = PALETTES[colorName] || PALETTES.Grey;
  const shift = (variantSeed % 3) * 4 - 4;

  let shape = '';
  switch (kind) {
    case 'smartphone':
      shape = `
        <rect x="225" y="55" width="150" height="310" rx="24" fill="${p.primary}" stroke="#334155" stroke-width="4"/>
        <rect x="236" y="72" width="128" height="270" rx="14" fill="#0f172a"/>
        <rect x="242" y="85" width="44" height="82" rx="12" fill="${p.secondary}" stroke="#475569" stroke-width="2"/>
        <circle cx="264" cy="105" r="9" fill="#020617" stroke="#94a3b8" stroke-width="2"/>
        <circle cx="264" cy="132" r="9" fill="#020617" stroke="#94a3b8" stroke-width="2"/>
        <circle cx="264" cy="155" r="5" fill="#cbd5e1"/>
        <rect x="285" y="62" width="30" height="4" rx="2" fill="#475569"/>
      `;
      break;
    case 'laptop':
      shape = `
        <rect x="135" y="75" width="330" height="205" rx="14" fill="${p.primary}" stroke="${p.secondary}" stroke-width="5"/>
        <rect x="150" y="90" width="300" height="175" rx="6" fill="#0f172a"/>
        <rect x="165" y="105" width="270" height="145" rx="4" fill="#1e293b"/>
        <path d="M110 284 L490 284 L515 330 Q515 342 495 342 L105 342 Q85 342 85 330 Z" fill="${p.secondary}"/>
        <rect x="145" y="294" width="310" height="24" rx="4" fill="#334155"/>
        <rect x="255" y="323" width="90" height="13" rx="3" fill="#475569"/>
      `;
      break;
    case 'wallet':
      shape = `
        <rect x="155" y="105" width="290" height="200" rx="18" fill="${p.primary}" stroke="${p.secondary}" stroke-width="4"/>
        <rect x="168" y="118" width="264" height="174" rx="12" fill="none" stroke="${p.accent}" stroke-width="2" stroke-dasharray="7 5"/>
        <rect x="330" y="175" width="122" height="58" rx="12" fill="${p.secondary}" stroke="${p.accent}" stroke-width="2"/>
        <circle cx="356" cy="204" r="9" fill="#cbd5e1"/>
        <rect x="190" y="88" width="95" height="28" rx="4" fill="#38bdf8"/>
      `;
      break;
    case 'id_card':
      shape = `
        <path d="M265 40 L300 105 L335 40" fill="none" stroke="#1e293b" stroke-width="10" stroke-linecap="round"/>
        <rect x="180" y="105" width="240" height="250" rx="16" fill="#ffffff" stroke="#cbd5e1" stroke-width="4"/>
        <rect x="180" y="105" width="240" height="44" rx="14" fill="${p.primary}"/>
        <rect x="205" y="170" width="76" height="92" rx="8" fill="#e2e8f0" stroke="#94a3b8" stroke-width="2"/>
        <circle cx="243" cy="202" r="18" fill="#94a3b8"/>
        <path d="M217 250 Q243 224 269 250" fill="#94a3b8"/>
        <rect x="298" y="180" width="98" height="14" rx="4" fill="#334155"/>
        <rect x="298" y="206" width="82" height="10" rx="4" fill="#94a3b8"/>
        <rect x="298" y="228" width="70" height="10" rx="4" fill="#cbd5e1"/>
        <rect x="205" y="285" width="190" height="42" rx="6" fill="#f1f5f9"/>
      `;
      break;
    case 'earbuds':
      shape = `
        <rect x="205" y="120" width="190" height="185" rx="52" fill="${p.primary}" stroke="#475569" stroke-width="4"/>
        <line x1="207" y1="185" x2="393" y2="185" stroke="#475569" stroke-width="3"/>
        <circle cx="300" cy="222" r="5" fill="#22c55e"/>
        <ellipse cx="255" cy="145" rx="22" ry="30" fill="${p.secondary}" stroke="#64748b" stroke-width="2"/>
        <ellipse cx="345" cy="145" rx="22" ry="30" fill="${p.secondary}" stroke="#64748b" stroke-width="2"/>
      `;
      break;
    case 'headphones':
      shape = `
        <path d="M185 225 C185 110 415 110 415 225" fill="none" stroke="${p.primary}" stroke-width="22" stroke-linecap="round"/>
        <path d="M195 225 C195 125 405 125 405 225" fill="none" stroke="${p.accent}" stroke-width="6" stroke-linecap="round"/>
        <rect x="152" y="205" width="58" height="118" rx="28" fill="${p.primary}" stroke="${p.secondary}" stroke-width="4"/>
        <rect x="390" y="205" width="58" height="118" rx="28" fill="${p.primary}" stroke="${p.secondary}" stroke-width="4"/>
        <rect x="195" y="218" width="18" height="92" rx="9" fill="${p.secondary}"/>
        <rect x="387" y="218" width="18" height="92" rx="9" fill="${p.secondary}"/>
      `;
      break;
    case 'backpack':
      shape = `
        <path d="M250 85 Q300 45 350 85" fill="none" stroke="${p.secondary}" stroke-width="14" stroke-linecap="round"/>
        <rect x="180" y="85" width="240" height="275" rx="46" fill="${p.primary}" stroke="${p.secondary}" stroke-width="4"/>
        <rect x="208" y="215" width="184" height="118" rx="22" fill="${p.secondary}" stroke="${p.accent}" stroke-width="3"/>
        <line x1="220" y1="240" x2="380" y2="240" stroke="#cbd5e1" stroke-width="4" stroke-linecap="round"/>
        <line x1="205" y1="150" x2="395" y2="150" stroke="#cbd5e1" stroke-width="4" stroke-linecap="round"/>
      `;
      break;
    case 'watch':
      shape = `
        <rect x="262" y="45" width="76" height="330" rx="14" fill="${p.secondary}" stroke="#475569" stroke-width="3"/>
        <circle cx="300" cy="210" r="76" fill="${p.primary}" stroke="#475569" stroke-width="6"/>
        <circle cx="300" cy="210" r="62" fill="#0f172a"/>
        <line x1="300" y1="210" x2="300" y2="165" stroke="#f8fafc" stroke-width="5" stroke-linecap="round"/>
        <line x1="300" y1="210" x2="335" y2="224" stroke="${p.accent}" stroke-width="4" stroke-linecap="round"/>
        <circle cx="300" cy="210" r="5" fill="#f8fafc"/>
      `;
      break;
    case 'bottle':
      shape = `
        <rect x="262" y="50" width="76" height="44" rx="8" fill="#1e293b"/>
        <rect x="242" y="94" width="116" height="270" rx="28" fill="${p.primary}" stroke="${p.secondary}" stroke-width="4"/>
        <rect x="242" y="175" width="116" height="80" fill="${p.secondary}" opacity="0.5"/>
        <line x1="265" y1="120" x2="265" y2="335" stroke="#ffffff" stroke-opacity="0.35" stroke-width="7" stroke-linecap="round"/>
      `;
      break;
    case 'umbrella':
      shape = `
        <path d="M165 215 Q300 75 435 215 Z" fill="${p.primary}" stroke="${p.secondary}" stroke-width="4"/>
        <line x1="300" y1="125" x2="300" y2="328" stroke="#475569" stroke-width="8"/>
        <path d="M300 328 Q300 365 334 365 Q362 365 362 336" fill="none" stroke="#1e293b" stroke-width="10" stroke-linecap="round"/>
      `;
      break;
    case 'keys':
      shape = `
        <circle cx="245" cy="155" r="46" fill="none" stroke="#94a3b8" stroke-width="10"/>
        <rect x="165" y="185" width="68" height="115" rx="16" fill="#dc2626" stroke="#991b1b" stroke-width="3"/>
        <rect x="260" y="180" width="24" height="150" rx="6" fill="#eab308" stroke="#a16207" stroke-width="3"/>
        <rect x="284" y="278" width="18" height="14" fill="#eab308"/>
        <rect x="284" y="302" width="24" height="14" fill="#eab308"/>
        <rect x="305" y="168" width="22" height="140" rx="6" fill="#cbd5e1" stroke="#64748b" stroke-width="3"/>
        <rect x="327" y="268" width="16" height="16" fill="#cbd5e1"/>
      `;
      break;
    case 'book':
      shape = `
        <rect x="175" y="65" width="240" height="295" rx="12" fill="${p.primary}" stroke="${p.secondary}" stroke-width="4"/>
        <rect x="175" y="65" width="34" height="295" rx="6" fill="${p.secondary}"/>
        <rect x="235" y="110" width="145" height="58" rx="6" fill="#ffffff" opacity="0.9"/>
        <line x1="235" y1="210" x2="380" y2="210" stroke="#ffffff" stroke-opacity="0.7" stroke-width="6" stroke-linecap="round"/>
        <line x1="235" y1="236" x2="345" y2="236" stroke="#ffffff" stroke-opacity="0.5" stroke-width="6" stroke-linecap="round"/>
      `;
      break;
    case 'calculator':
      shape = `
        <rect x="200" y="60" width="200" height="305" rx="18" fill="${p.primary}" stroke="${p.secondary}" stroke-width="4"/>
        <rect x="222" y="84" width="156" height="68" rx="8" fill="#cbd5e1" stroke="#475569" stroke-width="2"/>
        <rect x="225" y="175" width="32" height="24" rx="4" fill="#64748b"/>
        <rect x="266" y="175" width="32" height="24" rx="4" fill="#64748b"/>
        <rect x="307" y="175" width="32" height="24" rx="4" fill="#64748b"/>
        <rect x="348" y="175" width="32" height="24" rx="4" fill="#4f46e5"/>
        <rect x="225" y="212" width="32" height="28" rx="4" fill="#94a3b8"/>
        <rect x="266" y="212" width="32" height="28" rx="4" fill="#94a3b8"/>
        <rect x="307" y="212" width="32" height="28" rx="4" fill="#94a3b8"/>
        <rect x="348" y="212" width="32" height="28" rx="4" fill="#0ea5e9"/>
        <rect x="225" y="252" width="32" height="28" rx="4" fill="#94a3b8"/>
        <rect x="266" y="252" width="32" height="28" rx="4" fill="#94a3b8"/>
        <rect x="307" y="252" width="32" height="28" rx="4" fill="#94a3b8"/>
        <rect x="348" y="252" width="32" height="68" rx="4" fill="#10b981"/>
        <rect x="225" y="292" width="73" height="28" rx="4" fill="#94a3b8"/>
        <rect x="307" y="292" width="32" height="28" rx="4" fill="#94a3b8"/>
      `;
      break;
    case 'fitness_band':
      shape = `
        <rect x="268" y="45" width="64" height="330" rx="28" fill="${p.primary}" stroke="${p.secondary}" stroke-width="4"/>
        <rect x="264" y="140" width="72" height="140" rx="22" fill="#020617" stroke="#475569" stroke-width="3"/>
        <path d="M276 215 L292 215 L298 195 L306 232 L314 212 L324 212" fill="none" stroke="#10b981" stroke-width="3" stroke-linecap="round"/>
      `;
      break;
    case 'glasses':
      shape = `
        <rect x="135" y="165" width="140" height="90" rx="22" fill="#ffffff" fill-opacity="0.35" stroke="${p.primary}" stroke-width="12"/>
        <rect x="325" y="165" width="140" height="90" rx="22" fill="#ffffff" fill-opacity="0.35" stroke="${p.primary}" stroke-width="12"/>
        <path d="M275 198 Q300 182 325 198" fill="none" stroke="${p.primary}" stroke-width="10"/>
        <line x1="135" y1="185" x2="95" y2="160" stroke="${p.primary}" stroke-width="8" stroke-linecap="round"/>
        <line x1="465" y1="185" x2="505" y2="160" stroke="${p.primary}" stroke-width="8" stroke-linecap="round"/>
      `;
      break;
    case 'usb':
      shape = `
        <rect x="255" y="75" width="90" height="80" rx="6" fill="#cbd5e1" stroke="#64748b" stroke-width="4"/>
        <rect x="273" y="96" width="18" height="22" fill="#334155"/>
        <rect x="309" y="96" width="18" height="22" fill="#334155"/>
        <rect x="242" y="150" width="116" height="190" rx="18" fill="${p.primary}" stroke="${p.secondary}" stroke-width="4"/>
        <circle cx="300" cy="312" r="12" fill="#0f172a" stroke="#94a3b8" stroke-width="3"/>
      `;
      break;
    case 'powerbank':
      shape = `
        <rect x="195" y="75" width="210" height="270" rx="24" fill="${p.primary}" stroke="${p.secondary}" stroke-width="4"/>
        <circle cx="268" cy="122" r="5" fill="#38bdf8"/>
        <circle cx="288" cy="122" r="5" fill="#38bdf8"/>
        <circle cx="308" cy="122" r="5" fill="#38bdf8"/>
        <circle cx="328" cy="122" r="5" fill="#94a3b8"/>
        <rect x="245" y="280" width="110" height="28" rx="6" fill="${p.secondary}"/>
      `;
      break;
    case 'lunchbox':
      shape = `
        <rect x="145" y="120" width="310" height="185" rx="28" fill="${p.primary}" stroke="${p.secondary}" stroke-width="4"/>
        <rect x="145" y="112" width="310" height="44" rx="18" fill="${p.secondary}"/>
        <rect x="125" y="168" width="22" height="65" rx="8" fill="#cbd5e1"/>
        <rect x="453" y="168" width="22" height="65" rx="8" fill="#cbd5e1"/>
      `;
      break;
    case 'notebook':
      shape = `
        <rect x="185" y="65" width="235" height="295" rx="14" fill="${p.primary}" stroke="${p.secondary}" stroke-width="4"/>
        <rect x="225" y="110" width="160" height="60" rx="6" fill="#ffffff" opacity="0.9"/>
        <circle cx="185" cy="95" r="8" fill="#cbd5e1"/>
        <circle cx="185" cy="135" r="8" fill="#cbd5e1"/>
        <circle cx="185" cy="175" r="8" fill="#cbd5e1"/>
        <circle cx="185" cy="215" r="8" fill="#cbd5e1"/>
        <circle cx="185" cy="255" r="8" fill="#cbd5e1"/>
        <circle cx="185" cy="295" r="8" fill="#cbd5e1"/>
        <circle cx="185" cy="335" r="8" fill="#cbd5e1"/>
      `;
      break;
    case 'speaker':
      shape = `
        <rect x="220" y="75" width="160" height="270" rx="34" fill="${p.primary}" stroke="${p.secondary}" stroke-width="4"/>
        <circle cx="300" cy="155" r="44" fill="${p.secondary}" stroke="${p.accent}" stroke-width="4"/>
        <circle cx="300" cy="265" r="44" fill="${p.secondary}" stroke="${p.accent}" stroke-width="4"/>
      `;
      break;
    case 'belt':
      shape = `
        <circle cx="300" cy="210" r="115" fill="none" stroke="${p.primary}" stroke-width="34"/>
        <rect x="155" y="180" width="76" height="60" rx="8" fill="#cbd5e1" stroke="#64748b" stroke-width="5"/>
        <line x1="195" y1="210" x2="232" y2="210" stroke="#475569" stroke-width="6"/>
      `;
      break;
    case 'shoes':
      shape = `
        <path d="M135 265 Q150 185 225 185 L275 145 L335 205 L445 225 Q475 235 465 275 L135 275 Z" fill="${p.primary}" stroke="${p.secondary}" stroke-width="4"/>
        <rect x="132" y="275" width="335" height="24" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="3"/>
        <line x1="255" y1="185" x2="295" y2="205" stroke="${p.accent}" stroke-width="6" stroke-linecap="round"/>
        <line x1="275" y1="170" x2="315" y2="190" stroke="${p.accent}" stroke-width="6" stroke-linecap="round"/>
      `;
      break;
  }

  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="600" height="420" viewBox="0 0 600 420">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${p.bg1}"/>
          <stop offset="100%" stop-color="${p.bg2}"/>
        </linearGradient>
      </defs>
      <rect width="600" height="420" fill="url(#bg)"/>
      <ellipse cx="300" cy="368" rx="165" ry="18" fill="#0f172a" fill-opacity="0.14"/>
      <g transform="translate(${shift}, ${shift})">
        ${shape}
      </g>
    </svg>
  `;
}

export async function generateDemoItemImage(
  kind: ItemVisualKind,
  colorName: string,
  variantSeed = 0
): Promise<Buffer> {
  const svg = renderItemSvg(kind, colorName, variantSeed);
  return sharp(Buffer.from(svg)).png({ compressionLevel: 6 }).toBuffer();
}
