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
    /** The SQLite file. */
    readonly dbPath: string;
    /**
     * What sealed the ZenMoney tokens saved here before accounts were encrypted. Only the move of such an account reads
     * them; without it the account moves without its token.
     */
    readonly oldSecret: Option.Option<Redacted.Redacted<string>>;
    /** Origins of the web app: the only ones browsers may call this server from. */
    readonly webOrigins: ReadonlyArray<string>;
    /** Whether anyone may make an account. */
    readonly signUp: boolean;
    /**
     * The header, in lower case, in which the proxy in front names the caller's address. Without
     * one it is the connection's address.
     */
    readonly ipHeader: Option.Option<string>;
    /** The limit of requests of one login: the size of the bucket. */
    readonly rateBurst: number;
    /** The time for one request of that bucket to come back. */
    readonly rateEvery: Duration.Duration;
    /** How often exchange rates are fetched; zero for never. */
    readonly ratesEvery: Duration.Duration;
  }
>()("aqmoney/server/ServerConfig") {}
