import { cn } from "cn";
import { useEffect } from "react";

// A long list inside a section, from `sm` up (DESIGN.md, Layout): it scrolls in a box of a fixed
// height, and an end with more beyond it fades out over most of a row, so a cut row reads as one to
// scroll to. At its end the wheel goes on to the page. On a phone it does not scroll: an inner
// scroller would fight the page's own, so there the caller shows the first few.

export function ScrollBox({
  ref,
  className,
  ...props
}: React.ComponentProps<"div"> & { ref: React.RefObject<HTMLDivElement | null> }) {
  useEffect(() => {
    const box = ref.current;
    if (!box) {
      return;
    }
    const mark = () => {
      const beyond = box.scrollHeight - box.clientHeight - box.scrollTop;
      box.toggleAttribute("data-more-start", box.scrollTop > 1);
      box.toggleAttribute("data-more-end", beyond > 1);
    };
    const sizes = new ResizeObserver(mark);
    sizes.observe(box);
    for (const child of box.children) {
      sizes.observe(child);
    }
    box.addEventListener("scroll", mark, { passive: true });
    return () => {
      sizes.disconnect();
      box.removeEventListener("scroll", mark);
    };
  }, [ref]);
  return (
    <div
      ref={ref}
      data-slot="scroll-box"
      className={cn(
        // `relative`: a row's hidden label is positioned, and would otherwise stretch the page instead
        "relative sm:max-h-130 sm:overflow-y-auto",
        "[--fade-end:0px] [--fade-start:0px] data-more-end:[--fade-end:--spacing(14)] data-more-start:[--fade-start:--spacing(14)]",
        "sm:[mask-image:linear-gradient(to_bottom,transparent,black_var(--fade-start),black_calc(100%-var(--fade-end)),transparent)]",
        className,
      )}
      {...props}
    />
  );
}
