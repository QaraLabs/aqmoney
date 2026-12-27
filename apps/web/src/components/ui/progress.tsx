import { Progress as ProgressPrimitive } from "@base-ui/react/progress";
import { cn } from "cn";

function Progress({
  className,
  children,
  value,
  marker,
  tone = "default",
  markerLabel,
  ...props
}: ProgressPrimitive.Root.Props & {
  /** Optional 0–100 marker on the track (e.g. today's pace through the month). */
  marker?: number | undefined;
  tone?: "default" | "negative";
  markerLabel?: string | undefined;
}) {
  const clampedMarker = marker === undefined ? undefined : Math.min(Math.max(marker, 0), 100);
  return (
    <ProgressPrimitive.Root
      value={value}
      data-slot="progress"
      className={cn("flex flex-wrap gap-3", className)}
      {...props}
    >
      {children}
      <div className="relative flex w-full items-center">
        <ProgressTrack>
          <ProgressIndicator className={tone === "negative" ? "bg-negative" : undefined} />
        </ProgressTrack>
        {clampedMarker !== undefined && (
          <span
            aria-label={markerLabel}
            title={markerLabel}
            className="pointer-events-none absolute top-1/2 h-3 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/75"
            style={{ left: `${clampedMarker}%` }}
          />
        )}
      </div>
    </ProgressPrimitive.Root>
  );
}

function ProgressTrack({ className, ...props }: ProgressPrimitive.Track.Props) {
  return (
    <ProgressPrimitive.Track
      className={cn(
        "relative flex h-1.5 w-full items-center overflow-x-hidden rounded-full bg-muted",
        className,
      )}
      data-slot="progress-track"
      {...props}
    />
  );
}

function ProgressIndicator({ className, ...props }: ProgressPrimitive.Indicator.Props) {
  return (
    <ProgressPrimitive.Indicator
      data-slot="progress-indicator"
      className={cn("h-full bg-primary transition-all", className)}
      {...props}
    />
  );
}

function ProgressLabel({ className, ...props }: ProgressPrimitive.Label.Props) {
  return (
    <ProgressPrimitive.Label
      className={cn("text-sm font-medium", className)}
      data-slot="progress-label"
      {...props}
    />
  );
}

function ProgressValue({ className, ...props }: ProgressPrimitive.Value.Props) {
  return (
    <ProgressPrimitive.Value
      className={cn("ml-auto text-sm text-muted-foreground tabular-nums", className)}
      data-slot="progress-value"
      {...props}
    />
  );
}

export { Progress, ProgressTrack, ProgressIndicator, ProgressLabel, ProgressValue };
