// Allt som går att placera. Mått i meter. Fronten pekar mot +y (lokalt).
// c2 = namn på andra färgen. fo = standardval i it.o (t.ex. fack i en elkombination, nerifrån och upp). snap = lägger sig mot vägg. dev = smart enhet. ceil = sitter i taket.
export const CATS = [
  ['oppningar', 'Dörrar & fönster', '🚪'],
  ['kok', 'Kök', '🍳'],
  ['vardag', 'Vardagsrum', '🛋️'],
  ['sov', 'Sovrum', '🛏️'],
  ['bad', 'Badrum', '🛁'],
  ['ljus', 'Belysning', '💡'],
  ['media', 'Media', '📺'],
  ['inredning', 'Inredning', '🖼️'],
  ['el', 'El', '🔌'],
  ['ute', 'Utomhus', '🌳'],
  ['trappor', 'Trappor', '🪜'],
];

export const OPENINGS = {
  dorr:        { name: 'Innerdörr',   icon: '🚪', kind: 'door',   w: 0.9, h: 2.1, sill: 0,    color: '#f2efe9' },
  ytterdorr:   { name: 'Ytterdörr',   icon: '🚪', kind: 'door',   w: 1.0, h: 2.1, sill: 0,    color: '#3a2a1a' },
  fonster:     { name: 'Fönster',     icon: '🪟', kind: 'window', w: 1.2, h: 1.2, sill: 0.9,  color: '#ffffff' },
  fonsterdorr: { name: 'Fönsterdörr', icon: '🪟', kind: 'door', glass: 1, w: 0.9, h: 2.1, sill: 0, color: '#ffffff' },
  garageport:  { name: 'Garageport',  icon: '🚘', kind: 'garage', w: 2.5, h: 2.1, sill: 0,    color: '#c8ccd0' },
  oppning:     { name: 'Öppning',     icon: '⬚',  kind: 'hole',   w: 1.2, h: 2.1, sill: 0,    color: '#ffffff' },
};

export const ITEMS = {
  underskap:   { cat: 'kok', name: 'Underskåp', icon: '🗄️', w: .6, d: .6, h: .9, color: '#e9e5dd', color2: '#3b3b3b', c2: 'Bänkskiva', snap: 1 },
  diskho:      { cat: 'kok', name: 'Diskbänk', icon: '🚰', w: .8, d: .6, h: .9, color: '#e9e5dd', color2: '#3b3b3b', c2: 'Bänkskiva', snap: 1 },
  spis:        { cat: 'kok', name: 'Spis', icon: '🔥', w: .6, d: .6, h: .9, color: '#e9e5dd', color2: '#151515', c2: 'Häll', snap: 1 },
  overskap:    { cat: 'kok', name: 'Överskåp', icon: '🗄️', w: .6, d: .35, h: .7, elev: 1.45, color: '#e9e5dd', snap: 1 },
  flakt:       { cat: 'kok', name: 'Köksfläkt', icon: '🌀', w: .6, d: .45, h: .55, elev: 1.55, color: '#c8ccd0', snap: 1 },
  hogskap:     { cat: 'kok', name: 'Högskåp', icon: '🚪', w: .6, d: .6, h: 2.2, color: '#e9e5dd', snap: 1 },
  kyl:         { cat: 'kok', name: 'Kyl/frys', icon: '🧊', w: .6, d: .65, h: 2.0, color: '#cfd3d6', snap: 1 },
  koksrad:     { cat: 'kok', name: 'Köksrad (hel)', icon: '🍳', w: 3.6, d: .635, h: 2.2, color: '#efece6', snap: 1, furn: 'kok' },
  koksoe:      { cat: 'kok', name: 'Köksö', icon: '🏝️', w: 2.4, d: 1.0, h: .9, color: '#2f3b45', color2: '#e8e4dc', c2: 'Bänkskiva' },
  matbord:     { cat: 'kok', name: 'Matbord', icon: '🍽️', w: 1.8, d: .9, h: .75, color: '#9a7550', furn: 'matbord' },
  stol:        { cat: 'kok', name: 'Stol', icon: '🪑', w: .45, d: .5, h: .85, color: '#2b2b2b', furn: 'stol' },
  barstol:     { cat: 'kok', name: 'Barstol', icon: '🪑', w: .42, d: .42, h: 1.0, color: '#2b2b2b' },

  soffa:       { cat: 'vardag', name: 'Soffa', icon: '🛋️', w: 2.4, d: .95, h: .8, color: '#5b6b5a', snap: 1, furn: 'soffa' },
  fatolj:      { cat: 'vardag', name: 'Fåtölj', icon: '💺', w: .85, d: .85, h: .8, color: '#a0704a', furn: 'fatolj' },
  soffbord:    { cat: 'vardag', name: 'Soffbord', icon: '▭', w: 1.2, d: .6, h: .42, color: '#9a7550', furn: 'soffbord' },
  bokhylla:    { cat: 'vardag', name: 'Bokhylla', icon: '📚', w: .8, d: .35, h: 2.0, color: '#f2efe9', snap: 1, furn: 'bokhylla' },
  matta:       { cat: 'vardag', name: 'Matta', icon: '🟫', w: 2.0, d: 1.4, h: .01, color: '#cbbfa8', furn: 'matta' },
  vaxt:        { cat: 'vardag', name: 'Växt', icon: '🪴', w: .5, d: .5, h: 1.2, color: '#c9c2b6', furn: 'vaxt' },

  sang:        { cat: 'sov', name: 'Dubbelsäng', icon: '🛏️', w: 1.6, d: 2.1, h: .5, color: '#6b6f75', color2: '#e6ebf0', c2: 'Påslakan', snap: 1, furn: 'sang', fo: { storlek: 160 } },
  sang90:      { cat: 'sov', name: 'Enkelsäng', icon: '🛏️', w: .9, d: 2.0, h: .5, color: '#b8915f', color2: '#e6ebf0', c2: 'Påslakan', snap: 1, furn: 'sang', fo: { storlek: 90 } },
  nattduks:    { cat: 'sov', name: 'Sängbord', icon: '◻️', w: .45, d: .4, h: .5, color: '#9a7550', snap: 1 },
  elfa:        { cat: 'sov', name: 'Elfa-inredning', icon: '🧥', w: 1.25, d: .45, h: 2.2, color: '#f2f2f0', snap: 1, furn: 'elfa' },
  skjutdorr:   { cat: 'sov', name: 'Skjutdörrar', icon: '🚪', w: 1.8, d: .1, h: 2.4, color: '#c9cbcd', snap: 1, furn: 'skjutdorr' },
  garderob:    { cat: 'sov', name: 'Garderob', icon: '🚪', w: 1.0, d: .6, h: 2.1, color: '#f2efe9', snap: 1, furn: 'garderob' },
  spegel:      { cat: 'sov', name: 'Spegel', icon: '🪞', w: .6, d: .04, h: 1.4, elev: .4, color: '#1f2328', c1: 'Ram', snap: 1 },
  skrivbord:   { cat: 'sov', name: 'Skrivbord', icon: '🖥️', w: 1.2, d: .6, h: .75, color: '#f2efe9', snap: 1 },

  toalett:     { cat: 'bad', name: 'Toalett', icon: '🚽', w: .4, d: .65, h: .8, color: '#f7f7f5', snap: 1 },
  handfat:     { cat: 'bad', name: 'Tvättställ', icon: '🚰', w: .6, d: .45, h: .85, color: '#f7f7f5', color2: '#9a7550', c2: 'Skåp', snap: 1 },
  badkar:      { cat: 'bad', name: 'Badkar', icon: '🛁', w: 1.7, d: .75, h: .55, color: '#f7f7f5', snap: 1 },
  dusch:       { cat: 'bad', name: 'Dusch', icon: '🚿', w: .9, d: .9, h: 2.0, color: '#c8ccd0', snap: 1 },
  tvattmaskin: { cat: 'bad', name: 'Tvättmaskin', icon: '🫧', w: .6, d: .6, h: .85, color: '#f7f7f5', snap: 1 },

  taklampa:    { cat: 'ljus', name: 'Taklampa', icon: '💡', w: .45, d: .45, h: .55, ceil: 1, color: '#1f2328', dev: 'light', furn: 'taklampa' },
  spot:        { cat: 'ljus', name: 'Spotlight', icon: '🔆', w: .1, d: .1, h: .04, ceil: 1, color: '#f2efe9', dev: 'light' },
  golvlampa:   { cat: 'ljus', name: 'Golvlampa', icon: '🪔', w: .4, d: .4, h: 1.6, color: '#1f2328', color2: '#efe6d6', c2: 'Skärm', dev: 'light', furn: 'golvlampa' },
  bordslampa:  { cat: 'ljus', name: 'Bordslampa', icon: '🕯️', w: .25, d: .25, h: .45, elev: .5, color: '#c9a227', color2: '#efe6d6', c2: 'Skärm', dev: 'light', furn: 'bordslampa' },
  ledlist:     { cat: 'ljus', name: 'LED-list', icon: '➖', w: 1.2, d: .03, h: .02, elev: 1.43, color: '#ffffff', dev: 'light', snap: 1 },

  tv:          { cat: 'media', name: 'TV', icon: '📺', w: 1.45, d: .06, h: .84, elev: .9, color: '#111111', dev: 'tv', snap: 1, furn: 'tv' },
  tvbank:      { cat: 'media', name: 'TV-bänk', icon: '▬', w: 1.8, d: .4, h: .45, color: '#2b2b2b', snap: 1, furn: 'tvbank' },
  hogtalare:   { cat: 'media', name: 'Högtalare', icon: '🔊', w: .2, d: .22, h: .35, color: '#1f2328', dev: 'speaker' },
  golvhogtalare:{ cat: 'media', name: 'Golvhögtalare', icon: '🔊', w: .25, d: .3, h: 1.05, color: '#1f2328', dev: 'speaker', snap: 1 },
  soundbar:    { cat: 'media', name: 'Soundbar', icon: '🎶', w: .9, d: .1, h: .07, elev: .47, color: '#1f2328', dev: 'speaker' },
  // Sonos – riktiga mått (bredd × djup × höjd). Svart #1d1d1d eller vit #f1f1ef.
  sonos_arcultra: { cat: 'media', name: 'Sonos Arc Ultra', icon: '🎶', w: 1.178, d: .11, h: .075, color: '#1d1d1d', dev: 'speaker' },
  sonos_era100: { cat: 'media', name: 'Sonos Era 100', icon: '🔊', w: .12, d: .1305, h: .1825, color: '#1d1d1d', dev: 'speaker' },
  sonos_era300: { cat: 'media', name: 'Sonos Era 300', icon: '🔊', w: .26, d: .185, h: .16, color: '#1d1d1d', dev: 'speaker' },
  sonos_five: { cat: 'media', name: 'Sonos Five', icon: '🔊', w: .364, d: .154, h: .203, color: '#1d1d1d', dev: 'speaker' },
  sonos_sub4: { cat: 'media', name: 'Sonos Sub 4', icon: '🔈', w: .402, d: .158, h: .389, color: '#1d1d1d', dev: 'speaker' },
  sonos_submini: { cat: 'media', name: 'Sonos Sub Mini', icon: '🔈', w: .23, d: .23, h: .305, color: '#1d1d1d', dev: 'speaker' },

  uteyta:      { cat: 'ute', name: 'Uteplats-yta', icon: '🌤️', w: 4, d: 3, h: 0, color: '#8a6440', area: 1 },
  altan:       { cat: 'ute', name: 'Altan', icon: '🟫', w: 4, d: 3, h: .15, color: '#8a6440' },
  pool:        { cat: 'ute', name: 'Pool', icon: '🏊', w: 4, d: 2, h: .12, color: '#2bb3d6' },
  gang:        { cat: 'ute', name: 'Gång/plattor', icon: '⬜', w: 1.2, d: 4, h: .03, color: '#9a958c' },
  trad:        { cat: 'ute', name: 'Träd', icon: '🌳', w: 2.2, d: 2.2, h: 4.5, color: '#2f5a2c' },
  buske:       { cat: 'ute', name: 'Buske', icon: '🌿', w: .9, d: .9, h: .8, color: '#3d6b34' },
  gran:        { cat: 'ute', name: 'Gran', icon: '🌲', w: 2.2, d: 2.2, h: 5.5, color: '#24452a' },
  frukttrad:   { cat: 'ute', name: 'Fruktträd', icon: '🍎', w: 2.4, d: 2.4, h: 3.2, color: '#3f7a3a' },
  hack:        { cat: 'ute', name: 'Häck', icon: '🌳', w: 3, d: .6, h: 1.2, color: '#2f5a2c' },
  rabatt:      { cat: 'ute', name: 'Rabatt', icon: '🌷', w: 2, d: .8, h: .25, color: '#5a4030' },
  utekruka:    { cat: 'ute', name: 'Kruka', icon: '🪴', w: .5, d: .5, h: 1.0, color: '#b0643c' },
  parasoll:    { cat: 'ute', name: 'Parasoll', icon: '⛱️', w: 2.6, d: 2.6, h: 2.4, color: '#e8e2d6' },
  solstol:     { cat: 'ute', name: 'Solstol', icon: '🏖️', w: .65, d: 1.9, h: .45, color: '#9a7550', color2: '#e8e2d6', c2: 'Dyna' },
  utebord:     { cat: 'ute', name: 'Utebord', icon: '🪵', w: 1.6, d: .9, h: .74, color: '#8a6440' },
  innertak:    { cat: 'ljus', name: 'Sänkt tak & spotlights', icon: '⬆️', w: 4, d: 4, h: .15, ceil: 1, color: '#f4f2ee', furn: 'innertak' },
  platsbyggt:  { cat: 'inredning', name: 'Platsbyggt / tv-vägg', icon: '🛠️', w: 3, d: .4, h: 2.5, color: '#f2f2f0', snap: 1, furn: 'platsbyggt' },
  skena:       { cat: 'inredning', name: 'Gardinskena', icon: '🛤️', w: .1, d: .1, h: .03, color: '#f2f2f0', track: 1 },
  gardin:      { cat: 'inredning', name: 'Gardiner', icon: '🪟', w: 1.8, d: .12, h: 2.3, elev: .05, color: '#d8cfc0', color2: '#3a3a3a', c2: 'Stång', dev: 'curtain', snap: 1 },
  element:     { cat: 'inredning', name: 'Element', icon: '♨️', w: 1.0, d: .1, h: .6, elev: .15, color: '#f4f4f2', snap: 1 },
  handdukstork:{ cat: 'inredning', name: 'Handdukstork', icon: '♨️', w: .5, d: .1, h: 1.0, elev: .3, color: '#c8ccd0', snap: 1 },
  tavla:       { cat: 'inredning', name: 'Tavla', icon: '🖼️', w: .8, d: .03, h: .6, elev: 1.25, color: '#1f2328', color2: '#c96f4a', c2: 'Motiv', snap: 1 },
  hylla:       { cat: 'inredning', name: 'Vägghylla', icon: '➖', w: .9, d: .22, h: .03, elev: 1.4, color: '#9a7550', snap: 1 },
  uttag:       { cat: 'el', name: 'Vägguttag', icon: '🔌', w: .086, d: .012, h: .086, elev: .25, color: '#f6f6f3', snap: 1, fo: { fack: ['uttag'] } },
  brytare:     { cat: 'el', name: 'Strömbrytare', icon: '🔘', w: .086, d: .012, h: .086, elev: .95, color: '#f6f6f3', snap: 1, fo: { fack: ['knapp'] } },
  takuttag:    { cat: 'el', name: 'Takuttag', icon: '⚪', w: .1, d: .1, h: .03, ceil: 1, color: '#f6f6f3' },
  lucka:       { cat: 'el', name: 'Lucka i vägg', icon: '⬜', w: .235, d: .01, h: .23, elev: .335, color: '#f4f4f2', snap: 1 },
  brandvarnare:{ cat: 'inredning', name: 'Brandvarnare', icon: '🔴', w: .11, d: .11, h: .04, ceil: 1, color: '#f4f4f2' },
  vagglampa:   { cat: 'ute', name: 'Vägglampa ute', icon: '💡', w: .16, d: .18, h: .3, elev: 2.0, color: '#1f2328', dev: 'light', snap: 1 },
  trappa:      { cat: 'trappor', name: 'Rak trappa', icon: '🪜', w: .9, d: 3.4, h: 2.8, color: '#9a7550', color2: '#1f2328', c2: 'Räcke', snap: 1 },
  spiraltrappa:{ cat: 'trappor', name: 'Spiraltrappa', icon: '🌀', w: 1.6, d: 1.6, h: 2.8, color: '#9a7550', color2: '#1f2328', c2: 'Räcke' },
  utelampa:    { cat: 'ute', name: 'Utebelysning', icon: '🏮', w: .14, d: .14, h: .6, color: '#222222', dev: 'light' },
  staket:      { cat: 'ute', name: 'Staket', icon: '🚧', w: 3, d: .06, h: 1.0, color: '#b4844f' },
  utesoffa:    { cat: 'ute', name: 'Utesoffa', icon: '🛋️', w: 2.0, d: .8, h: .7, color: '#7a6a58' },
  grill:       { cat: 'ute', name: 'Grill', icon: '🍖', w: .7, d: .5, h: 1.05, color: '#1f2328' },
  bil:         { cat: 'ute', name: 'Bil', icon: '🚗', w: 1.85, d: 4.6, h: 1.45, color: '#2c3e50' },
};

export const PALETTE = ['#ffffff', '#f2efe9', '#e6dccb', '#cfc6b8', '#9aa19a', '#5b6b5a', '#2f5d50', '#3f4a5a', '#2f3b45', '#1f2328',
  '#7a4e2d', '#9a7550', '#b8915f', '#d9b48c', '#a33b2b', '#c9a227', '#c8ccd0', '#6b6f75'];

export const FLOORS = { tra: 'Trä', fiskben: 'Fiskben', klinker: 'Plattor', kakel: 'Kakel', betong: 'Betong', matta: 'Matta', grass: 'Gräs', grus: 'Grus' };
export const WALLMATS = { malad: 'Målad', tapet: 'Tapet', kakel: 'Kakel', panel: 'Träpanel', tegel: 'Tegel', betong: 'Betong' };

export const HOME_TYPES = {
  hus: { name: 'Hus', icon: '🏡' },
  lagenhet: { name: 'Lägenhet', icon: '🏢' },
  stuga: { name: 'Sommarstuga', icon: '🌲' },
};
