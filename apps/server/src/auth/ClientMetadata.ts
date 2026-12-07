import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import type { ClientMetadataResourceFetch } from "@better-auth/oauth-provider";
import * as Context from "effect/Context";
import * as Layer from "effect/Layer";

/**
 * How a client ID metadata document is fetched: a `client_id` that is an https URL makes the
 * server request that URL, so the fetch must not be able to reach anything internal.
 */
export class ClientMetadata extends Context.Service<
  ClientMetadata,
  {
    /** One GET, no redirect followed. Tests bring a canned one. */
    readonly fetch: ClientMetadataResourceFetch;
  }
>()("aqmoney/server/auth/ClientMetadata") {}

/**
 * better-auth's transport for Node: https only, the name resolved once, every address it
 * resolves to on the public internet, the connection pinned to those addresses, no proxy. The
 * caller (the cimd plugin) adds a 5 s limit, a 5 KiB cap and the refusal of redirects.
 */
export const layer = Layer.succeed(
  ClientMetadata,
  ClientMetadata.of({ fetch: fetchClientMetadataResource }),
);
