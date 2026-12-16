import "./scene.css";

type Theme = "defense" | "radius" | "network" | "night" | "mail" | "chat";
const palette = {
  defense: ["#498cff", "#59ffea"], radius: ["#8758ee", "#6deaff"],
  network: ["#3966f8", "#3ce6ff"], night: ["#206773", "#80ffd6"],
  mail: ["#345ee2", "#52eeff"], chat: ["#8041d3", "#ffb387"],
};
const repeat = (n: number, draw: (i: number) => string) => Array.from({length:n}, (_,i) => draw(i)).join("");

// A deterministic night skyline. The illustrations are decorative, and scale without bitmaps.
export function scene(theme: Theme): string {
  const [sky, light] = palette[theme];
  const city = repeat(41, i => {
    const h = 10 + (i * 37 + i * i * 7) % 48;
    return `<g transform="translate(${i*15} ${140-h})"><path fill="#07152e" d="M0 0h14v${h}H0z"/>
      <path stroke="${light}" opacity=".52" stroke-width="2" stroke-dasharray="2 3" d="M2 4h10m-10 6h6m-6 7h10m-10 6h6"/></g>`;
  });
  const icon = {
    defense: `<path d="M0-53L46-36Q50 27 0 57Q-50 27-46-36Z" fill="#0b2850"/><path d="M0-43L36-29Q38 19 0 46Z" fill="${light}" opacity=".32"/><path d="M-19 0l13 13 26-29" stroke-width="7"/>`,
    radius: `<circle r="52"/><circle r="35" opacity=".6"/><circle r="18" opacity=".5"/><path d="M-59 0H59M0-59V59" opacity=".5"/><path d="M0 0L-8-51A52 52 0 0 1 48-20Z" fill="${light}" opacity=".36"/><circle cx="23" cy="-19" r="5" fill="white"/><circle cx="-16" cy="25" r="4" fill="${light}"/>`,
    night: `<path d="M-197 0h105l15-9 13 13 13-6h25l10-19L-4 30 11-50 23 10 32 0h140" stroke-width="3"/><circle cx="172" r="6" fill="white"/>`,
    network: repeat(3,i=>`<path transform="translate(0 ${i*22-22})" d="M0-27L57 0 0 27-57 0Z" fill="#112960"/>`),
    mail: `<g transform="rotate(-9)"><rect x="-56" y="-36" width="112" height="72" rx="9" fill="#143265"/><path d="M-53-31L0 9 53-31M-52 32l34-35M52 32L18-3"/></g><circle cx="50" cy="-39" r="16" fill="#ff6376" stroke="white"/><path stroke="white" stroke-width="4" d="M50-46v8m0 5v1"/>`,
    chat: `<path d="M-48-42H22Q37-42 37-27V4Q37 16 22 16H-27L-49 31V16Q-62 16-62 4V-28Q-62-42-48-42Z" fill="#332561"/><path d="M-43-22h56m-56 15h30"/><path fill="#293066" d="M-9 1h68v43H47v13L30 44H-9Z"/><path d="M7 22h40" stroke-dasharray="1 15" stroke-width="6"/>`,
  }[theme];
  return `<svg class="ares-scene" aria-hidden="true" viewBox="0 0 600 140" preserveAspectRatio="xMidYMid slice">
    <defs><radialGradient id="sky-${theme}" cy="92%" r="85%"><stop stop-color="${sky}"/><stop offset="1" stop-color="#071325"/></radialGradient></defs>
    <rect width="600" height="140" fill="url(#sky-${theme})"/>
    ${repeat(52,i=>`<circle cx="${i*191%598}" cy="${i*i*17%106}" r="${i%3*.4+.45}" fill="#ceefff" opacity=".65"/>`)}
    <circle cx="464" cy="43" r="23" fill="${light}" opacity=".2"/>
    <path fill="#0d2244" opacity=".8" d="M0 93L83 64 116 77 168 48 263 95 370 101 485 59 520 70 600 40V140H0Z"/>
    ${city}
    <g fill="none" stroke="${light}">${repeat(3,i=>`<path class="ares-route" opacity=".65" d="M0 ${35+i*19}H${130+i*17}l32 32H438l32-32H600"/>`)}</g>
    <g transform="translate(300 70)" fill="none" stroke="${light}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
    <circle r="66" fill="#071734" stroke-opacity=".32" fill-opacity=".85" stroke-dasharray="2 5"/>
    <g style="filter:drop-shadow(0 0 6px ${light}88)">${icon}</g></g></svg>`;
}
