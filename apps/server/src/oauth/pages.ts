// The two pages a browser sees on its way through an authorization: sign in, then allow or
// deny. Plain HTML with inline style and no script, so the page's policy can forbid everything
// else. They are ours: ZenMoney's are its web app's.
import type { Pending } from "./OAuth.ts";

/** Escaping that holds in text and in a quoted attribute alike. */
export const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

const style = `
body{font:16px/1.5 system-ui,sans-serif;margin:0;background:#f4f5f7;color:#1b1d21}
main{max-width:24rem;margin:3rem auto;padding:2rem;background:#fff;border-radius:.75rem;box-shadow:0 1px 4px #0002}
h1{font-size:1.4rem;margin-top:0}
label{display:block;margin-top:1rem;font-weight:600}
input{box-sizing:border-box;width:100%;padding:.6rem;margin-top:.25rem;border:1px solid #767676;border-radius:.4rem;font:inherit}
.actions{display:flex;gap:.75rem;margin-top:1.5rem}
button{flex:1;padding:.7rem;border-radius:.4rem;border:1px solid #1f5fbf;font:inherit;cursor:pointer}
.allow{background:#1f5fbf;color:#fff}.deny{background:#fff;color:#1f5fbf}
:focus-visible{outline:3px solid #f5a623;outline-offset:2px}
.error{color:#a4000f;font-weight:600}
@media (prefers-color-scheme:dark){body{background:#15171a;color:#e8e8e8}main{background:#22252a}.deny{background:#22252a;color:#9cc2ff}input{background:#15171a;color:inherit}.error{color:#ff8a8a}}
`;

const page = (title: string, content: string): string => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} – AqMoney</title>
<style>${style}</style>
</head>
<body>
<main>
${content}
</main>
</body>
</html>
`;

/** Who asks, for what, and where the user ends up. */
const request = (pending: Pending): string =>
  `<p><strong>${escapeHtml(pending.clientName)}</strong>${
    pending.clientOrigin === undefined ? "" : ` (from ${escapeHtml(pending.clientOrigin)})`
  } asks for full access to your AqMoney data.
After you allow it, you return to <strong>${escapeHtml(pending.returnsTo)}</strong>.</p>`;

/** The sign-in form. It posts to its own URL, so the signed query stays in the address. */
export const login = (pending: Pending, email: string, error: string | undefined): string =>
  page(
    "Sign in",
    `<h1>Sign in to AqMoney</h1>
${request(pending)}
${error === undefined ? "" : `<p class="error" role="alert">${escapeHtml(error)}</p>`}
<form method="post">
<label for="email">Email</label>
<input id="email" name="email" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" required autofocus value="${escapeHtml(email)}">
<label for="password">Password</label>
<input id="password" name="password" type="password" autocomplete="current-password" required>
<div class="actions">
<button class="allow" type="submit">Sign in</button>
</div>
</form>`,
  );

/** The question itself, asked of whoever is signed in. */
export const consent = (pending: Pending): string =>
  page(
    "Allow access",
    `<h1>Allow access to AqMoney?</h1>
${request(pending)}
<form method="post">
<div class="actions">
<button class="allow" type="submit" name="action" value="allow">Allow</button>
<button class="deny" type="submit" name="action" value="deny">Deny</button>
</div>
</form>`,
  );

/** For a page opened without a live authorization: there is no client to go back to. */
export const expired = (): string =>
  page(
    "Expired",
    `<h1>This request has expired</h1>
<p class="error" role="alert">Go back to the app that sent you here and try again.</p>`,
  );
