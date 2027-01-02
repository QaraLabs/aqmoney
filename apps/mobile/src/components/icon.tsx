import { SymbolView } from "expo-symbols";
import type { SFSymbol } from "expo-symbols";
import Svg, { Path } from "react-native-svg";

// Every icon is Apple's own (SF Symbols), under the names the web app uses. Only symbols iOS 16 has.

const symbols = {
  accessibility: "figure.roll",
  add: "plus",
  airplane: "airplane",
  albums: "rectangle.stack.fill",
  "alert-circle": "exclamationmark.circle.fill",
  "arrow-down": "arrow.down",
  "arrow-up": "arrow.up",
  "arrow-undo": "arrow.uturn.backward",
  "backspace-outline": "delete.left",
  "bag-handle": "bag.fill",
  balloon: "balloon.fill",
  bandage: "pills.fill",
  barbell: "dumbbell.fill",
  bed: "bed.double.fill",
  beer: "mug.fill",
  bicycle: "bicycle",
  bonfire: "flame.fill",
  book: "book.fill",
  briefcase: "briefcase.fill",
  brush: "paintbrush.fill",
  branch: "arrow.turn.down.right",
  bulb: "lightbulb.fill",
  bus: "bus.fill",
  business: "building.columns.fill",
  cafe: "cup.and.saucer.fill",
  calendar: "calendar",
  call: "phone.fill",
  camera: "camera.fill",
  car: "car.fill",
  "car-sport": "car.side.fill",
  card: "creditcard.fill",
  cash: "banknote.fill",
  chatbox: "text.bubble",
  chatbubbles: "bubble.left.and.bubble.right.fill",
  checkmark: "checkmark",
  "checkmark-circle": "checkmark.circle.fill",
  "checkmark-circle-outline": "checkmark.circle",
  "chevron-back": "chevron.left",
  "chevron-down": "chevron.down",
  "chevron-expand": "chevron.up.chevron.down",
  "chevron-forward": "chevron.right",
  "chevron-up": "chevron.up",
  clipboard: "doc.on.clipboard",
  close: "xmark",
  "close-circle": "xmark.circle.fill",
  "cloud-offline": "icloud.slash",
  "color-fill": "paintbrush.fill",
  "color-palette": "paintpalette.fill",
  compass: "safari.fill",
  construct: "wrench.and.screwdriver.fill",
  contrast: "circle.lefthalf.filled",
  copy: "plus.square.on.square",
  cube: "shippingbox.fill",
  cut: "scissors",
  diamond: "suit.diamond.fill",
  dice: "dice.fill",
  disc: "opticaldisc.fill",
  document: "doc.fill",
  "document-text": "doc.text.fill",
  earth: "globe.europe.africa.fill",
  "ellipsis-horizontal": "ellipsis",
  "ellipse-outline": "circle",
  eye: "eye",
  "eye-off": "eye.slash",
  faceid: "faceid",
  "fast-food": "takeoutbag.and.cup.and.straw.fill",
  film: "film.fill",
  filter: "line.3.horizontal.decrease",
  fish: "fish.fill",
  flame: "flame.fill",
  flash: "bolt.fill",
  flask: "testtube.2",
  flower: "camera.macro",
  football: "soccerball",
  footsteps: "shoeprints.fill",
  "game-controller": "gamecontroller.fill",
  gift: "gift.fill",
  glasses: "eyeglasses",
  globe: "globe",
  grid: "square.grid.2x2.fill",
  "hand-left": "hand.raised.fill",
  happy: "face.smiling",
  headset: "headphones",
  heart: "heart.fill",
  "help-circle": "questionmark",
  home: "house.fill",
  "ice-cream": "birthday.cake.fill",
  image: "photo.fill",
  "information-circle": "info.circle.fill",
  key: "key.fill",
  language: "character.bubble.fill",
  laptop: "laptopcomputer",
  layers: "square.stack.3d.up.fill",
  leaf: "leaf.fill",
  library: "books.vertical.fill",
  link: "link.circle.fill",
  "lock-closed": "lock.fill",
  "log-out": "rectangle.portrait.and.arrow.right.fill",
  "logo-bitcoin": "bitcoinsign",
  man: "person.fill",
  map: "map.fill",
  medkit: "cross.case.fill",
  megaphone: "megaphone.fill",
  mic: "mic.fill",
  moon: "moon.fill",
  "musical-notes": "music.note",
  "number-circle": "number.circle.fill",
  nutrition: "carrot.fill",
  paw: "pawprint.fill",
  pencil: "pencil",
  people: "person.2.fill",
  person: "person.fill",
  "person-add": "person.badge.plus",
  "person-circle": "person.crop.circle.fill",
  "phone-portrait": "iphone",
  "pie-chart": "chart.pie.fill",
  pizza: "fork.knife",
  planet: "sparkles",
  "play-skip-forward": "forward.end",
  "qr-code": "qrcode",
  "qr-scan": "qrcode.viewfinder",
  receipt: "doc.plaintext.fill",
  "remove-circle": "minus.circle.fill",
  repeat: "repeat",
  restaurant: "fork.knife",
  rose: "camera.macro",
  school: "graduationcap.fill",
  search: "magnifyingglass",
  "settings-outline": "gearshape",
  "share-outline": "square.and.arrow.up",
  shield: "shield.fill",
  shirt: "tshirt.fill",
  snow: "snowflake",
  sparkles: "sparkles",
  speedometer: "gauge.medium",
  star: "star.fill",
  "stats-chart": "percent",
  storefront: "cart.fill",
  subway: "tram.fill.tunnel",
  swap: "arrow.left.arrow.right",
  "swap-circle": "arrow.left.arrow.right.circle.fill",
  "swap-vertical": "arrow.up.arrow.down",
  sync: "arrow.triangle.2.circlepath",
  "sync-circle": "arrow.triangle.2.circlepath.circle.fill",
  tennisball: "tennisball.fill",
  thermometer: "thermometer.medium",
  ticket: "ticket.fill",
  touchid: "touchid",
  train: "tram.fill",
  trash: "trash",
  "trending-up": "chart.line.uptrend.xyaxis",
  tv: "tv.fill",
  umbrella: "beach.umbrella.fill",
  wallet: "wallet.pass.fill",
  water: "drop.fill",
  wine: "wineglass.fill",
  woman: "person.fill",
} as const satisfies Record<string, SFSymbol>;

// What Apple has no symbol of, or none that is filled: Phosphor's fill weight (MIT), as in
// apps/web/src/components/icons.tsx, and GitHub's mark from Ionicons (MIT).
const drawings = {
  "calendar-filled":
    "M208,32H184V24a8,8,0,0,0-16,0v8H88V24a8,8,0,0,0-16,0v8H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32Zm0,48H48V48H72v8a8,8,0,0,0,16,0V48h80v8a8,8,0,0,0,16,0V48h24Z",
  // a coin crossed out, as ZenMoney marks an account it leaves out of the balance
  "not-counted":
    "M128,36a92,92,0,1,0,92,92A92,92,0,0,0,128,36Z M36,52L204,220a11.3,11.3,0,0,0,16-16L52,36a11.3,11.3,0,0,0-16,16Z",
  "piggy-bank":
    "M226,88.08c-.4-1-.82-2-1.25-3a87.93,87.93,0,0,0-30.17-37H216a8,8,0,0,0,0-16H112a88.12,88.12,0,0,0-87.72,81A32,32,0,0,0,0,144a8,8,0,0,0,16,0,16,16,0,0,1,8.57-14.16A87.69,87.69,0,0,0,46,178.22l12.56,35.16A16,16,0,0,0,73.64,224H86.36a16,16,0,0,0,15.07-10.62l1.92-5.38h57.3l1.92,5.38A16,16,0,0,0,177.64,224h12.72a16,16,0,0,0,15.07-10.62L221.64,168H224a24,24,0,0,0,24-24V112A24,24,0,0,0,226,88.08ZM152,72H112a8,8,0,0,1,0-16h40a8,8,0,0,1,0,16Zm28,56a12,12,0,1,1,12-12A12,12,0,0,1,180,128Z",
  "hand-coins":
    "M128.09,57.38a36,36,0,0,1,55.17-27.82,4,4,0,0,1-.56,7A52.06,52.06,0,0,0,152,84c0,1.17,0,2.34.12,3.49a4,4,0,0,1-6,3.76A36,36,0,0,1,128.09,57.38ZM240,160.61a24.47,24.47,0,0,1-13.6,22l-.44.2-38.83,16.54a6.94,6.94,0,0,1-1.19.4l-64,16A7.93,7.93,0,0,1,120,216H16A16,16,0,0,1,0,200V160a16,16,0,0,1,16-16H44.69l22.62-22.63A31.82,31.82,0,0,1,89.94,112H140a28,28,0,0,1,27.25,34.45l41.84-9.62A24.61,24.61,0,0,1,240,160.61Zm-16,0a8.61,8.61,0,0,0-10.87-8.3l-.31.08-67,15.41a8.32,8.32,0,0,1-1.79.2H112a8,8,0,0,1,0-16h28a12,12,0,0,0,0-24H89.94a15.86,15.86,0,0,0-11.31,4.69L56,155.31V200h63l62.43-15.61,38-16.18A8.56,8.56,0,0,0,224,160.61ZM168,84a36,36,0,1,0,36-36A36,36,0,0,0,168,84Z",
  "logo-github":
    "M256 32C132.3 32 32 134.9 32 261.7c0 101.5 64.2 187.5 153.2 217.9a17.6 17.6 0 0 0 3.8.4c8.3 0 11.5-6.1 11.5-11.4 0-5.5-.2-19.9-.3-39.1a102.4 102.4 0 0 1-22.6 2.7c-43.1 0-52.9-33.5-52.9-33.5-10.2-26.5-24.9-33.6-24.9-33.6-19.5-13.7-.1-14.1 1.4-14.1h.1c22.5 2 34.3 23.8 34.3 23.8 11.2 19.6 26.2 25.1 39.6 25.1a63 63 0 0 0 25.6-6c2-14.8 7.8-24.9 14.2-30.7-49.7-5.8-102-25.5-102-113.5 0-25.1 8.7-45.6 23-61.6-2.3-5.8-10-29.2 2.2-60.8a18.6 18.6 0 0 1 5-.5c8.1 0 26.4 3.1 56.6 24.1a208.2 208.2 0 0 1 112.2 0c30.2-21 48.5-24.1 56.6-24.1a18.6 18.6 0 0 1 5 .5c12.2 31.6 4.5 55 2.2 60.8 14.3 16.1 23 36.6 23 61.6 0 88.2-52.4 107.6-102.3 113.3 8 7.1 15.2 21.1 15.2 42.5 0 30.7-.3 55.5-.3 63 0 5.4 3.1 11.5 11.4 11.5a19.4 19.4 0 0 0 4-.4C415.9 449.2 480 363.1 480 261.7 480 134.9 379.7 32 256 32",
} as const;

export type IconName = keyof typeof drawings | keyof typeof symbols;

/** Ionicons draws on a square twice as large. */
const boxes: Partial<Record<IconName, number>> = { "logo-github": 512 };

const isDrawing = (name: IconName): name is keyof typeof drawings => name in drawings;

/** Decorative: what stands beside it, or the button around it, says it in words. */
export function Icon({
  name,
  size,
  color,
  weight = "regular",
}: {
  name: IconName;
  size: number;
  color: string;
  weight?: "regular" | "medium" | "semibold" | "bold";
}) {
  if (isDrawing(name)) {
    return (
      <Svg width={size} height={size} viewBox={`0 0 ${boxes[name] ?? 256} ${boxes[name] ?? 256}`}>
        <Path d={drawings[name]} fill={color} />
      </Svg>
    );
  }
  return (
    <SymbolView
      name={symbols[name]}
      size={size}
      weight={weight}
      tintColor={color}
      resizeMode="scaleAspectFit"
      accessible={false}
      accessibilityElementsHidden
      style={{ width: size, height: size }}
    />
  );
}
