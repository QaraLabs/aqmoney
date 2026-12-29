import { Kbd, KbdGroup } from "#/components/ui/kbd.tsx";

// A shortcut beside its action (DESIGN.md, Shortcuts): one key cap per step, as
// `useShortcutCaps` writes them. Renders nothing when there are no caps, as on a touch-first
// device. Hidden from assistive tech, since the action's name is what a screen reader needs.
function ShortcutKeys({
  keys,
  className,
}: {
  keys: ReadonlyArray<string> | undefined;
  className?: string;
}) {
  if (!keys?.length) {
    return null;
  }
  return (
    <KbdGroup aria-hidden className={className}>
      {keys.map((key) => (
        <Kbd key={key}>{key}</Kbd>
      ))}
    </KbdGroup>
  );
}

export { ShortcutKeys };
