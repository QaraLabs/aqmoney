import { cn } from "cn";

// The landing page's own layout (DESIGN.md, Landing): its column, and a scene's sentence with the line
// under it.

/** 1136px on a laptop, with the gutter shrinking on smaller screens. */
export const column = "mx-auto w-full max-w-300 px-4 sm:px-8";

export function Column({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn(column, className)} {...props} />;
}

export function Words({
  title,
  text,
  className,
}: {
  title: string;
  text: string;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <h2 className="type-display text-balance">{title}</h2>
      <p className="max-w-[56ch] type-title font-normal text-balance text-muted-foreground">
        {text}
      </p>
    </div>
  );
}
