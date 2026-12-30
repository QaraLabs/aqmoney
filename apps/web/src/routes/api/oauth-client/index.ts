// GET /api/oauth-client: the app's client ID metadata document, which AqMoney servers fetch to learn where to send a
// reader back after signing in (shared/api/aqmoney/oauth.ts). A server route rather than a static file because the
// document names the origin it is served from, and the app runs on many: production, each pull request's preview, a
// self-hosted copy. It reads nothing but the request's URL and holds no data.
import { createFileRoute } from "@tanstack/react-router";

import { clientMetadata } from "@aqmoney/core/shared/api/aqmoney/oauth.ts";

export const Route = createFileRoute("/api/oauth-client/")({
  server: {
    handlers: {
      GET: ({ request }) =>
        Response.json(clientMetadata(new URL(request.url).origin), {
          headers: { "Cache-Control": "public, max-age=86400, s-maxage=86400" },
        }),
    },
  },
});
