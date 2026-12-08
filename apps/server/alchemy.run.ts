// api.aqmoney.app, deployed by Alchemy (docs/operations/server.md, "How api.aqmoney.app is
// deployed"). The server runs in Docker on our host, which Alchemy reaches over SSH. A Cloudflare
// tunnel carries the API's public address to it, so the host publishes no port.
//
// The host builds the image itself (Dockerfile.dockerignore decides what of the repository it is
// sent), so no registry sits in between. Alchemy rebuilds it only when what reaches the build
// changes, and then replaces the server's container with one from the new image. The database
// is a volume that outlives every container; the server copies it aside before it migrates it
// (persistence/Database.ts).
//
// There is one stage, `prod`. Alchemy keeps what it deployed in the Cloudflare account
// (`Cloudflare.state()`), beside the web app's stack.
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Docker from "@alchemy.run/docker";
import * as Alchemy from "alchemy";
import { adopt } from "alchemy/AdoptPolicy";
import * as Output from "alchemy/Output";
import * as RemovalPolicy from "alchemy/RemovalPolicy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";

/** Where the server listens inside its container (the image's AQMONEY_PORT). */
const port = 8080;

/** Settings of `serve` passed on from the deploy's environment when they are set. */
const optionalSettings = [
  "AQMONEY_WEB_ORIGINS",
  "AQMONEY_SIGN_UP",
  "AQMONEY_RATE_BURST",
  "AQMONEY_RATE_EVERY",
  "AQMONEY_RATES_EVERY",
] as const;

/** Log rotation for both containers: Docker's compact driver, three files of 20 MB. */
const logs = { logDriver: "local", logOptions: { "max-size": "20m", "max-file": "3" } };

export default Alchemy.Stack(
  "AqMoneyServer",
  {
    providers: Layer.mergeAll(Cloudflare.providers(), Docker.providers()),
    state: Cloudflare.state(),
  },
  Effect.gen(function* () {
    const { stage } = yield* Alchemy.Stack;
    if (stage !== "prod") {
      return yield* Effect.die(`The server has one stage, prod: run with --stage prod`);
    }

    // The Docker engine on the host, over SSH, such as `ssh://deploy@203.0.113.7`.
    const host = yield* Docker.Context("Host", {
      name: "aqmoney-host",
      docker: `host=${yield* Config.String("AQMONEY_DOCKER_HOST")}`,
    });
    // The API's public address. Its hostname must sit directly under a zone of the account.
    const publicUrl = new URL(yield* Config.String("AQMONEY_PUBLIC_URL"));
    const zone = Cloudflare.Zone.Zone.lookup({
      name: publicUrl.hostname.split(".").slice(1).join("."),
    });

    const image = yield* Docker.Image("Image", {
      context: host.name,
      name: "aqmoney-server",
      build: {
        context: "../..",
        dockerfile: "apps/server/Dockerfile",
        // A provenance attestation gives the same build a new image id each time, which would
        // replace the server's container on every deploy.
        options: ["--provenance=false"],
      },
    });
    // The database. Never replaced or deleted by a deploy: `protect()` refuses either.
    const data = yield* Docker.Volume("Data", { context: host.name, name: "aqmoney-server" }).pipe(
      RemovalPolicy.protect(),
    );
    // The server and the tunnel's connector, which reaches the server by its container's name.
    const network = yield* Docker.Network("Network", { context: host.name, name: "aqmoney" });

    // An empty variable counts as unset: CI passes every variable, set or not.
    const settings: Record<string, string> = {};
    for (const name of optionalSettings) {
      const value = yield* Config.option(Config.String(name));
      if (Option.isSome(value) && value.value !== "") settings[name] = value.value;
    }
    const banksKey = (yield* Config.option(Config.Redacted("AQMONEY_BANKS_KEY"))).pipe(
      Option.filter((key) => Redacted.value(key) !== ""),
    );
    const server = yield* Docker.Container("Server", {
      context: host.name,
      name: "aqmoney-server",
      image,
      environment: {
        ...settings,
        AQMONEY_PUBLIC_URL: publicUrl.origin,
        // Every request comes through the tunnel, which names the caller's address here.
        AQMONEY_IP_HEADER: "cf-connecting-ip",
        AQMONEY_AUTH_SECRET: yield* Config.Redacted("AQMONEY_AUTH_SECRET"),
        // Without it the server runs and no bank can be connected.
        ...(Option.isSome(banksKey) ? { AQMONEY_BANKS_KEY: banksKey.value } : {}),
      },
      volumes: [{ hostPath: data.name, containerPath: "/data" }],
      networks: [{ name: network.name }],
      restart: "unless-stopped",
      capDrop: ["ALL"],
      noNewPrivileges: true,
      start: true,
      ...logs,
    });

    const tunnel = yield* Cloudflare.Tunnel.Tunnel("Tunnel", {
      name: "aqmoney-api",
      ingress: [
        {
          hostname: publicUrl.hostname,
          service: Output.interpolate`http://${server.name}:${port}`,
        },
        { service: "http_status:404" },
      ],
    });
    yield* Cloudflare.DNS.Record("Address", {
      zoneId: zone.zoneId,
      name: publicUrl.hostname,
      type: "CNAME",
      content: Output.interpolate`${tunnel.tunnelId}.cfargotunnel.com`,
      proxied: true,
    });
    yield* Docker.Container("Connector", {
      context: host.name,
      name: "aqmoney-tunnel",
      image: "cloudflare/cloudflared:2026.11.2",
      command: ["tunnel", "--no-autoupdate", "run"],
      environment: { TUNNEL_TOKEN: tunnel.token },
      networks: [{ name: network.name }],
      restart: "unless-stopped",
      capDrop: ["ALL"],
      noNewPrivileges: true,
      start: true,
      ...logs,
    });

    return { url: publicUrl.origin, image: image.imageRef };
    // The volume, the containers and the address existed before Alchemy deployed them: take
    // them over rather than fail.
  }).pipe(adopt(true)),
);
