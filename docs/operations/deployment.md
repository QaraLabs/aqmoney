# Deploying your own

This page is about the app. The API it can keep its data on is a Worker of its own: see [server.md](server.md#run-it-on-cloudflare).

The app runs on Cloudflare's free plan as one Worker, `aqmoney`. [Alchemy](https://alchemy.run) deploys it from `apps/web/alchemy.run.ts`; what the Worker is (its entry, compatibility settings, routing and the receipt rate limit) lives in `apps/web/worker.config.ts`, which `vp dev` and `vp build` read too. `.github/workflows/deploy-web.yml` deploys `main` to production, once the checks in `ci.yml` pass, and uploads every pull request as a preview (or, run by hand, the chosen branch) at `https://<branch>-aqmoney.<your-subdomain>.workers.dev`.

Alchemy keeps what it deployed in a state store inside the Cloudflare account, created on the first deploy. CI and a maintainer's machine therefore see the same state. The stage `prod` is the Worker itself. Any other stage is a pull request's preview: a version of the production Worker that takes no traffic, named after the branch. Deploy `prod` once before the first preview.

1. Fork the repository and sign up at Cloudflare. A custom domain is optional; its zone must be on the same Cloudflare account.
2. Create an API token from the **Edit Cloudflare Workers** template (scope its zone policy to your domain).
3. In the fork's **Settings → Secrets and variables → Actions**, add:

| Name                    | Kind               | Value                                                |
| ----------------------- | ------------------ | ---------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | secret             | the token                                            |
| `CLOUDFLARE_ACCOUNT_ID` | secret             | your account id                                      |
| `APP_DOMAIN`            | variable, optional | the app's custom domain, such as `money.example.com` |

4. Push to `main`. Without the token the deploy workflow skips itself, so a fork that only wants CI needs none of this.
5. With a custom domain, turn off what Cloudflare measures by itself. For a new domain it turns on Web Analytics, which adds a script to every page, and Network Error Logging, which makes browsers report failed connections. The app's pages refuse the script, but the server's API reference does not. With the domain's zone id and a token that may edit its zone settings:

```sh
zone=https://api.cloudflare.com/client/v4/zones/$ZONE_ID/settings
curl -X PATCH "$zone/rum" -H "Authorization: Bearer $TOKEN" --json '{"value":"off"}'
curl -X PATCH "$zone/nel" -H "Authorization: Bearer $TOKEN" --json '{"value":{"enabled":false}}'
```

By hand, from `apps/web`, with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` set, or after adding the account to Alchemy's profile with `vp exec alchemy profile edit --add Cloudflare`:

```sh
APP_DOMAIN=money.example.com vp run deploy --stage prod
```

Without `--stage`, Alchemy deploys a stage of your own, `live_<user>`, as a preview of `prod` at `https://live-<user>-aqmoney.<your-subdomain>.workers.dev`.
