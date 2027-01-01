# Web UI

[`DESIGN.md`](../../DESIGN.md) is the source of truth for colour, type, spacing, and component
behaviour. This page covers how those rules are implemented in `apps/web`.

## Primitives

Controls come from [`components/ui`](../../apps/web/src/components/ui) (shadcn/ui on Base UI,
`base-maia` style, preset `bbWTBFw`: Inter, with Ionicons in place of its Phosphor icons) and direct
extensions. Those exports own their look.

- Pick a `variant` or `size`; do not restyle a primitive with `className`. If none fits and the
  look is generic, add a variant to the component; a look that belongs to one feature stays in
  that feature's component, not in `components/ui`.
- `className` at a call site is for layout only: width, flex, grid, margin, position.
- Add primitives with `pnpm dlx shadcn@latest add`, run from `apps/web`. Do not hand-write a
  primitive that a registry provides, and do not re-export primitives through helpers. Before
  adding from a third-party registry, run with `--dry-run` and read the diff; vetted registries
  are listed in [`DESIGN.md`](../../DESIGN.md).
- Do not style a raw `<button>`, `<input>`, `<select>`, or `<textarea>` to look like a control a
  primitive provides. Raw elements are right when the element is not that control: a semantic row,
  a resize handle, a swatch, or anything whose behaviour or geometry differs by design.

## Styles

Style with Tailwind classes in the component that renders the element.

- Use semantic tokens (`bg-background`, `text-muted-foreground`), never raw colours.
- [`styles.css`](../../apps/web/src/styles.css) is only for what classes on the owning component
  cannot express: design tokens and theme variables, type utilities, animations, and third-party
  DOM.
- No `style={{ ... }}` for static values a class covers. Values computed at runtime are fine.
- Colours change by theme through tokens (`@variant dark` in `styles.css`). Do not write `dark:`
  colour overrides in components.
- The glass look ([`DESIGN.md`](../../DESIGN.md), Glass) is `data-glass` on `<html>`, set before the first paint by
  [`theme-paint.ts`](../../apps/web/src/lib/theme-paint.ts): on a phone always, on a wide screen with the
  `glass` lab. Nearly all of it is token values under `@variant glass` in `styles.css`. A component adds `glass:`
  classes only for a shape or a material tokens cannot express, and no code asks which look is on. What a phone
  _does_ differently goes by `usePhone`, as before.
- `material` has a `backdrop-filter`, which makes its element the containing block of anything `fixed` inside it. Keep
  popups in their portals.

## Composition

[`row.tsx`](../../apps/web/src/components/row.tsx),
[`page.tsx`](../../apps/web/src/components/page.tsx), and
[`stat.tsx`](../../apps/web/src/components/stat.tsx) are the references.

- Components are small compound slots. Each slot owns its classes, accepts `className`, spreads
  the remaining props, and merges classes with `cn`. Variants and density are props on the root
  (such as `density="compact"` on `Row`).
- Prefer children for visible content. Keep navigation at the call site — interactive components
  accept a `render` prop via Base UI's `useRender` (such as `<Row render={<Link to="…" />}>`)
  rather than taking route paths or importing router primitives.
- Compose or extend a component instead of copying its markup and classes. When two call sites
  repeat a treatment, make it a variant or a slot on the shared component.
- Keep route-local components inside the route's `-components/` folder until another route uses
  them. Put non-visual formatting and grouping helpers in [`src/lib`](../../apps/web/src/lib) or
  route-local `-lib/`.

## Icons and artwork

- Icons come from `react-icons/io5` (Ionicons), the filled drawing (`IoCard`, not `IoCardOutline`).
  The outlined drawing is for the filter and Settings buttons of a phone's headers.
  The few it has no filled drawing of are in
  [`components/icons.tsx`](../../apps/web/src/components/icons.tsx). The shadcn CLI does not know
  this set: a primitive it adds comes with Phosphor imports, to be swapped by hand.
- A category stores ZenMoney's icon id. [`lib/category-icon.ts`](../../apps/web/src/lib/category-icon.ts)
  maps every id to a glyph of our set, drawn through
  [`CategoryGlyph`](../../apps/web/src/components/category-glyph.tsx); the editor offers one id per
  glyph and saves the id, so ZenMoney's apps show their own drawing of it.
- Bank logos are ZenMoney's and none is copied into this repository: the submodule `contrib/banks`
  ([zenmoney/banks](https://github.com/zenmoney/banks), `<name>_<company id>-<cc>/icon.svg`) pins
  them, [`lib/bank-logo.ts`](../../apps/web/src/lib/bank-logo.ts) globs them, and
  [`AccountGlyph`](../../apps/web/src/components/account-glyph.tsx) draws them.
- ZenMoney has no artwork for payees. A payee's logo is its website's icon from Google's favicon
  service, rendered through
  [`MerchantGlyph` and `MerchantLogo`](../../apps/web/src/components/merchant-glyph.tsx); the
  website is read from the payee's transactions
  ([`lib/merchant-usage.ts`](../../packages/core/src/lib/merchant-usage.ts)). Both hosts are in the
  `img-src` of the Content-Security-Policy.

## Keyboard and focus

- Every action reachable by pointer is reachable by keyboard, with visible focus (`:focus-visible`
  ring in [`styles.css`](../../apps/web/src/styles.css)).
- Interactive list rows prevent pointer presses from focusing the row (`keepFocus` in
  [`row.tsx`](../../apps/web/src/components/row.tsx)) so clicking a row does not light up the
  keyboard focus ring on the next key press.
- Keyboard shortcuts use `@tanstack/react-hotkeys`; do not add ad-hoc `keydown` listeners.

## UI kit

`/ui-kit` ([`routes/(dev)/ui-kit`](<../../apps/web/src/routes/(dev)/ui-kit>)) renders every
primitive and product component. Add any new primitive or shared product component there with its
states.
