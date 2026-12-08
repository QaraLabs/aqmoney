import * as Context from "effect/Context";
import type * as Duration from "effect/Duration";
import type * as Option from "effect/Option";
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
    /** Origins of the web app: the only ones browsers may call our own routes from. */
    readonly webOrigins: ReadonlyArray<string>;
    /** Whether anyone may create an account on the sign-up page; `user create` always may. */
    readonly signUp: boolean;
    /**
     * The header, in lower case, in which the proxy in front names the caller's address. Without
     * one it is the connection's address.
     */
    readonly ipHeader: Option.Option<string>;
    /** The per-user request limit of the ZenMoney-compatible API: the size of the bucket. */
    readonly rateBurst: number;
    /** The time for one request of that bucket to come back. */
    readonly rateEvery: Duration.Duration;
    /** How often exchange rates are fetched; zero for never. */
    readonly ratesEvery: Duration.Duration;
    /** The ZenPlugins checkout whose bank plugins and receipt fetchers the server runs. */
    readonly zenPlugins: string;
    /** Seals what a bank connection stores; without it there are no bank connections. */
    readonly banksKey: Option.Option<Redacted.Redacted<string>>;
  }
>()("aqmoney/server/ServerConfig") {}
