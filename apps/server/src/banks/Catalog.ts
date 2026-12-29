import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import { readManifest, readPreferences } from "./manifest.ts";
import type { Manifest, Preference } from "./manifest.ts";

/** A bank plugin of the ZenPlugins checkout. */
export interface Plugin extends Manifest {
  /** The settings form; null for a plugin without one. */
  readonly preferences: ReadonlyArray<Preference> | null;
  /** The module that exports `scrape`. */
  readonly entry: string;
}

/**
 * The bank plugins of the ZenPlugins checkout (`src/plugins`), read from disk each time: the
 * checkout can be updated while the server runs.
 */
export class Catalog extends Context.Service<
  Catalog,
  {
    /** Every plugin, by id. Empty without a checkout. */
    readonly plugins: Effect.Effect<ReadonlyArray<Plugin>>;
    readonly plugin: (id: string) => Effect.Effect<Plugin | undefined>;
  }
>()("aqmoney/server/banks/Catalog") {}

const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { zenPlugins } = yield* ServerConfig.ServerConfig;
  const root = path.join(zenPlugins, "src", "plugins");

  /** A file's text; undefined when it cannot be read. */
  const read = (file: string) =>
    fs.readFileString(file).pipe(Effect.catch(() => Effect.succeed(undefined)));

  /**
   * The plugin in a directory; undefined for a directory that is not a plugin's (a helper, a
   * broken descriptor, a legacy plugin without a module of its own).
   */
  const load = Effect.fnUntraced(function* (name: string) {
    const directory = path.join(root, name);
    const manifest = readManifest(
      (yield* read(path.join(directory, "ZenmoneyManifest.xml"))) ?? "",
    );
    // The id names the directory, so one plugin cannot stand in for another.
    if (manifest === undefined || manifest.id !== name) {
      return undefined;
    }
    let entry: string | undefined;
    for (const file of ["index.ts", "index.js"]) {
      const candidate = path.join(directory, file);
      if (entry === undefined && (yield* Effect.orElseSucceed(fs.exists(candidate), () => false))) {
        entry = candidate;
      }
    }
    if (entry === undefined) {
      return undefined;
    }
    const form = yield* read(path.join(directory, "preferences.xml"));
    const preferences = form === undefined ? [] : readPreferences(form);
    if (preferences === undefined) {
      return undefined;
    }
    const plugin: Plugin = {
      ...manifest,
      preferences: preferences.length > 0 ? preferences : null,
      entry,
    };
    return plugin;
  });

  return Catalog.of({
    plugins: Effect.gen(function* () {
      const names = yield* Effect.orElseSucceed(fs.readDirectory(root), () => []);
      const plugins = yield* Effect.forEach(
        names.toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
        load,
      );
      return plugins.filter((plugin) => plugin !== undefined);
    }),
    // An id is the name of a directory, never a path.
    plugin: (id) =>
      /^[\w.-]+$/.test(id) && !/^\.+$/.test(id) ? load(id) : Effect.succeed(undefined),
  });
});

export const layer = Layer.effect(Catalog, make);
