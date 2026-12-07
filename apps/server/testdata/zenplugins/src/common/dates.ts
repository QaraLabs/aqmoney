// A helper outside the plugin's directory, as ZenPlugins' plugins import theirs.
export const day = (d: number): Date => new Date(Date.UTC(2026, 10, d, 9, 0, 0));
