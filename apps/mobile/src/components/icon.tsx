import { SymbolView } from "expo-symbols";
import type { SFSymbol } from "expo-symbols";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";

// Every icon is Apple's own (SF Symbols), under the names the web app uses. Only symbols iOS 16 has.

const symbols = {
  accessibility: "figure.roll",
  add: "plus",
  airplane: "airplane",
  "alert-circle": "exclamationmark.circle.fill",
  "arrow-down": "arrow.down",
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
  document: "doc",
  "document-text": "doc.text",
  earth: "globe.europe.africa.fill",
  "ellipsis-horizontal": "ellipsis",
  "ellipse-outline": "circle",
  eye: "eye",
  "eye-off": "eye.slash",
  "fast-food": "takeoutbag.and.cup.and.straw.fill",
  film: "film.fill",
  filter: "line.3.horizontal.decrease",
  fish: "fish.fill",
  flame: "flame.fill",
  flash: "bolt.fill",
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
  language: "character.bubble",
  laptop: "laptopcomputer",
  layers: "square.stack.3d.up.fill",
  leaf: "leaf.fill",
  library: "books.vertical.fill",
  link: "link",
  "lock-closed": "lock.fill",
  "log-out": "rectangle.portrait.and.arrow.right",
  "logo-bitcoin": "bitcoinsign",
  "logo-github": "chevron.left.forwardslash.chevron.right",
  man: "person.fill",
  map: "map.fill",
  medkit: "cross.case.fill",
  megaphone: "megaphone.fill",
  mic: "mic.fill",
  moon: "moon.fill",
  "musical-notes": "music.note",
  nutrition: "carrot.fill",
  paw: "pawprint.fill",
  people: "person.2.fill",
  person: "person.fill",
  "person-circle": "person.crop.circle.fill",
  "phone-portrait": "iphone",
  "pie-chart": "chart.pie.fill",
  pizza: "fork.knife",
  planet: "sparkles",
  "play-skip-forward": "forward.end",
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
  "swap-horizontal": "arrow.left.arrow.right",
  "swap-vertical": "arrow.up.arrow.down",
  sync: "arrow.triangle.2.circlepath",
  tennisball: "tennisball.fill",
  thermometer: "thermometer.medium",
  ticket: "ticket.fill",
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

// What Apple has no symbol of: the same paths as apps/web/src/components/icons.tsx (Phosphor's fill weight, MIT).
const drawings = {
  // a coin crossed out, as ZenMoney marks an account it leaves out of the balance
  "not-counted":
    "M128,36a92,92,0,1,0,92,92A92,92,0,0,0,128,36Z M36,52L204,220a11.3,11.3,0,0,0,16-16L52,36a11.3,11.3,0,0,0-16,16Z",
  "piggy-bank":
    "M226,88.08c-.4-1-.82-2-1.25-3a87.93,87.93,0,0,0-30.17-37H216a8,8,0,0,0,0-16H112a88.12,88.12,0,0,0-87.72,81A32,32,0,0,0,0,144a8,8,0,0,0,16,0,16,16,0,0,1,8.57-14.16A87.69,87.69,0,0,0,46,178.22l12.56,35.16A16,16,0,0,0,73.64,224H86.36a16,16,0,0,0,15.07-10.62l1.92-5.38h57.3l1.92,5.38A16,16,0,0,0,177.64,224h12.72a16,16,0,0,0,15.07-10.62L221.64,168H224a24,24,0,0,0,24-24V112A24,24,0,0,0,226,88.08ZM152,72H112a8,8,0,0,1,0-16h40a8,8,0,0,1,0,16Zm28,56a12,12,0,1,1,12-12A12,12,0,0,1,180,128Z",
  "hand-coins":
    "M128.09,57.38a36,36,0,0,1,55.17-27.82,4,4,0,0,1-.56,7A52.06,52.06,0,0,0,152,84c0,1.17,0,2.34.12,3.49a4,4,0,0,1-6,3.76A36,36,0,0,1,128.09,57.38ZM240,160.61a24.47,24.47,0,0,1-13.6,22l-.44.2-38.83,16.54a6.94,6.94,0,0,1-1.19.4l-64,16A7.93,7.93,0,0,1,120,216H16A16,16,0,0,1,0,200V160a16,16,0,0,1,16-16H44.69l22.62-22.63A31.82,31.82,0,0,1,89.94,112H140a28,28,0,0,1,27.25,34.45l41.84-9.62A24.61,24.61,0,0,1,240,160.61Zm-16,0a8.61,8.61,0,0,0-10.87-8.3l-.31.08-67,15.41a8.32,8.32,0,0,1-1.79.2H112a8,8,0,0,1,0-16h28a12,12,0,0,0,0-24H89.94a15.86,15.86,0,0,0-11.31,4.69L56,155.31V200h63l62.43-15.61,38-16.18A8.56,8.56,0,0,0,224,160.61ZM168,84a36,36,0,1,0,36-36A36,36,0,0,0,168,84Z",
} as const;

export type IconName = keyof typeof drawings | keyof typeof symbols;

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
      <Svg width={size} height={size} viewBox="0 0 256 256">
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

/** An icon on a small square of colour, as the system's Settings marks its rows. */
export function Mark({ name, color }: { name: IconName; color: string }) {
  return (
    <View
      style={{
        width: 28,
        height: 28,
        borderRadius: 6.5,
        borderCurve: "continuous",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: color,
      }}
    >
      <Icon name={name} size={17} color="#ffffff" />
    </View>
  );
}
