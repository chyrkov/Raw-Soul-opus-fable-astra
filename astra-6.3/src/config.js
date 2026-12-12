// ---------------------------------------------------------------------------
// RAWSOUL — brand, palette, room dimensions and product catalogue.
// Everything that defines "what the store is" lives here; the systems in
// world/, controls/ and ui/ only read from it.
// ---------------------------------------------------------------------------

export const BRAND = {
  name: 'RAWSOUL',
  byline: 'By Sergei Chyrkov',
  // "Give a like and subscribe" in the order popup. Empty = falls back to the YouTube channel link.
  videoUrl: 'https://youtu.be/3ziCXSiZcTc',
  // gift box on the fitting-room bench
  gift: {
    label: 'Get a Free Brand-Consistent Animation Prompt Template',
    url: 'https://buymeacoffee.com/sergeichyrkov/e/583018',
  },
  // clickable wall buttons under the neon sign; each opens in a new tab
  links: [
    { label: 'FOLLOW ON X', url: 'https://x.com/sergeichyrkov' },
    { label: 'SUBSCRIBE ON YOUTUBE', url: 'https://www.youtube.com/channel/UCxPu6HTtD9crtYerqBhdSLQ?sub_confirmation=1' },
  ],
  welcome: 'WELCOME TO RAWSOUL',
  season: 'SS26',
};

export const PALETTE = {
  black: 0x0a0a0a,
  white: 0xf2f2ee,
  concrete: 0x8c8c89,
  pink: 0xff1fa0, // toxic pink
  green: 0xa6ff00, // acid green
  warmLight: 0xfff0dc,
};

// Room footprint (metres). The room is centred on the origin; the entrance is
// in the +Z wall and the player walks towards -Z.
export const ROOM = {
  halfW: 8,
  halfD: 11,
  height: 5,
  wallT: 0.4,
  doorLeaf: 1.3, // width of one door leaf
  doorH: 3.2,
};

export const COLORS = {
  black: { name: 'Black', hex: 0x101010 },
  white: { name: 'White', hex: 0xefefea },
  bone: { name: 'Bone', hex: 0xd9d4c7 },
  concrete: { name: 'Concrete', hex: 0x7d7d7a },
  pink: { name: 'Toxic Pink', hex: 0xff1fa0 },
  green: { name: 'Acid Green', hex: 0xa6ff00 },
};

const APPAREL = ['XS', 'S', 'M', 'L', 'XL'];
const SHOES = ['39', '40', '41', '42', '43', '44', '45'];

export const PRODUCTS = {
  hoodie: {
    id: 'hoodie',
    name: 'Void Hoodie',
    category: 'Outerwear / 001',
    price: 890,
    description:
      'Oversized 520gsm loopback fleece. Dropped shoulder, sealed kangaroo pocket, double-layer hood that holds its own shape. Garment-dyed and left unwashed.',
    sizes: APPAREL,
    colors: ['black', 'bone', 'pink'],
  },
  tee: {
    id: 'tee',
    name: 'Slab Tee',
    category: 'Jersey / 002',
    price: 390,
    description:
      'Boxy heavyweight jersey cut square like a poured slab. Wide ribbed neck, raw hem, cracked wordmark print across the chest.',
    sizes: APPAREL,
    colors: ['white', 'black', 'green'],
  },
  coat: {
    id: 'coat',
    name: 'Monolith Coat',
    category: 'Tailoring / 003',
    price: 2450,
    description:
      'Floor-grazing double-faced wool with no lining and no apology. Exaggerated shoulder, blind buttons, a single vent cut to the waist.',
    sizes: APPAREL,
    colors: ['black', 'concrete'],
  },
  trousers: {
    id: 'trousers',
    name: 'Ruin Trouser',
    category: 'Tailoring / 004',
    price: 780,
    description:
      'Wide-leg cargo trouser in dry cotton ripstop. Low rise, bellows pockets at the thigh, hems left long to stack on the shoe.',
    sizes: APPAREL,
    colors: ['black', 'bone'],
  },
  dress: {
    id: 'dress',
    name: 'Column Dress',
    category: 'Dresses / 005',
    price: 1290,
    description:
      'Sleeveless column in bonded crêpe. Cut close through the body, released at the hem, with one live seam running shoulder to floor.',
    sizes: APPAREL,
    colors: ['black', 'white'],
  },
  puffer: {
    id: 'puffer',
    name: 'Static Puffer',
    category: 'Outerwear / 006',
    price: 1950,
    description:
      'Over-inflated channel-quilted down jacket. Five stacked baffles, funnel collar, matte shell that looks wet under store lights.',
    sizes: APPAREL,
    colors: ['green', 'black', 'pink'],
  },
  bag: {
    id: 'bag',
    name: 'Brut Bag',
    category: 'Leather Goods / 007',
    price: 1650,
    description:
      'Rigid box bag in stiffened calfskin. Steel top handle, slab flap, a clasp machined from a single block. Carries almost nothing, beautifully.',
    sizes: ['ONE SIZE'],
    colors: ['black', 'pink', 'green'],
  },
  sneaker: {
    id: 'sneaker',
    name: 'Tread Sneaker',
    category: 'Footwear / 008',
    price: 1090,
    description:
      'Triple-stacked sole, moulded toe, upper built from eleven panels. Heavy on purpose. Sold as a pair.',
    sizes: SHOES,
    colors: ['white', 'black', 'green'],
  },
  knit: {
    id: 'knit',
    name: 'Fold Knit',
    category: 'Knitwear / 009',
    price: 640,
    description:
      'Dense seven-gauge merino crew, fully fashioned. Folded and stacked the way it should be stored. Colour tab at the hem.',
    sizes: APPAREL,
    colors: ['bone', 'black', 'concrete'],
  },
  cap: {
    id: 'cap',
    name: 'Null Cap',
    category: 'Accessories / 010',
    price: 290,
    description:
      'Six-panel cap in washed cotton drill. Long flat brim, embroidered front, tonal eyelets. Adjustable steel buckle.',
    sizes: ['ONE SIZE'],
    colors: ['black', 'white', 'pink'],
  },
};

export function formatPrice(n) {
  return '$' + n.toLocaleString('en-US');
}
