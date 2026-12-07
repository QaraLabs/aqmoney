import * as Context from "effect/Context";
import type * as Redacted from "effect/Redacted";

/** What `serve` was told. The CLI settles each value (flag, else environment, else default). */
export class ServerConfig extends Context.Service<
  ServerConfig,
  {
    readonly host: string;
    readonly port: number;
    /** Where clients reach this server, without a trailing slash: the base of every auth URL. */
    readonly publicUrl: string;
    /** The SQLite file. */
    readonly dbPath: string;
    /** Signs sessions and tokens. */
    readonly authSecret: Redacted.Redacted<string>;
    /** Origins of the web app: the only ones browsers may call this server from. */
    readonly webOrigins: ReadonlyArray<string>;
  }
>()("aqmoney/server/ServerConfig") {}
