// The pages a browser sees on its way through an authorization: sign in or sign up, then allow
// or deny. Plain HTML with inline style and no script, so the page's policy can forbid everything
// else. They are ours: ZenMoney's are its web app's. They look like the web app's connect screen
// (DESIGN.md, Sign in): the colours are the tokens of apps/web/src/styles.css.
import { minPasswordLength } from "../auth/options.ts";
import type { Pending } from "./OAuth.ts";

const messages = {
  en: {
    signInTitle: "Sign in",
    signInLead: (to: string) => `To continue to ${to}`,
    email: "Email",
    password: "Password",
    signIn: "Sign in",
    noAccount: "No account yet?",
    create: "Create account",
    signUpTitle: "New AqMoney account",
    signUpLead: "Your data is kept on this AqMoney server.",
    passwordHelp: `At least ${minPasswordLength} characters. A password manager is a good place for it: it cannot be reset by email yet.`,
    currency: "Main currency",
    haveAccount: "Already have an account?",
    closedTitle: "Sign-up is closed",
    closedLead: "This server does not take new accounts now.",
    allowTitle: "Allow access?",
    asks: (who: string) => `${who} asks for full access to your AqMoney data.`,
    from: (host: string) => `(from ${host})`,
    returns: (to: string) => `You will return to ${to}.`,
    allow: "Allow",
    deny: "Deny",
    expiredTitle: "This request has expired",
    expiredLead: "Go back to the app that sent you here and try again.",
    wrongCredentials: "Wrong email or password.",
    tooManyAttempts: "Too many attempts. Please try again later.",
    emailTaken: "There is already an account with this email. Sign in instead.",
    invalidEmail: "Check the email address.",
    invalidPassword: `The password must be ${minPasswordLength} to 128 characters long.`,
    currencyUnavailable: "This currency is not available yet. Choose another one.",
    signUpRefused: "The account could not be created. Check the fields and try again.",
  },
  ru: {
    signInTitle: "Вход",
    signInLead: (to: string) => `Чтобы продолжить в ${to}`,
    email: "Почта",
    password: "Пароль",
    signIn: "Войти",
    noAccount: "Ещё нет аккаунта?",
    create: "Создать аккаунт",
    signUpTitle: "Новый аккаунт AqMoney",
    signUpLead: "Ваши данные будут храниться на этом сервере AqMoney.",
    passwordHelp: `Не короче ${minPasswordLength} символов. Сохраните его в менеджере паролей: сбросить пароль по почте пока нельзя.`,
    currency: "Основная валюта",
    haveAccount: "Уже есть аккаунт?",
    closedTitle: "Регистрация закрыта",
    closedLead: "Сейчас этот сервер не принимает новые аккаунты.",
    allowTitle: "Разрешить доступ?",
    asks: (who: string) => `${who} запрашивает полный доступ к вашим данным в AqMoney.`,
    from: (host: string) => `(${host})`,
    returns: (to: string) => `После этого вы вернётесь в ${to}.`,
    allow: "Разрешить",
    deny: "Отклонить",
    expiredTitle: "Запрос устарел",
    expiredLead: "Вернитесь в приложение, из которого вы пришли, и попробуйте снова.",
    wrongCredentials: "Неверная почта или пароль.",
    tooManyAttempts: "Слишком много попыток. Попробуйте позже.",
    emailTaken: "Аккаунт с этой почтой уже есть. Войдите в него.",
    invalidEmail: "Проверьте адрес почты.",
    invalidPassword: `Пароль должен быть от ${minPasswordLength} до 128 символов.`,
    currencyUnavailable: "Эта валюта пока недоступна. Выберите другую.",
    signUpRefused: "Не удалось создать аккаунт. Проверьте поля и попробуйте снова.",
  },
  kk: {
    signInTitle: "Кіру",
    signInLead: (to: string) => `Жалғастыру үшін кіріңіз: ${to}`,
    email: "Пошта",
    password: "Құпиясөз",
    signIn: "Кіру",
    noAccount: "Әлі аккаунтыңыз жоқ па?",
    create: "Аккаунт жасау",
    signUpTitle: "Жаңа AqMoney аккаунты",
    signUpLead: "Деректеріңіз осы AqMoney серверінде сақталады.",
    passwordHelp: `Кемінде ${minPasswordLength} таңба. Оны құпиясөз менеджерінде сақтаңыз: пошта арқылы қалпына келтіру әзірге мүмкін емес.`,
    currency: "Негізгі валюта",
    haveAccount: "Аккаунтыңыз бар ма?",
    closedTitle: "Тіркелу жабық",
    closedLead: "Бұл сервер қазір жаңа аккаунт қабылдамайды.",
    allowTitle: "Қолжетімділікке рұқсат беру керек пе?",
    asks: (who: string) => `${who} AqMoney деректеріңізге толық қолжетімділік сұрайды.`,
    from: (host: string) => `(${host})`,
    returns: (to: string) => `Содан кейін мына жерге ораласыз: ${to}.`,
    allow: "Рұқсат беру",
    deny: "Бас тарту",
    expiredTitle: "Сұраудың мерзімі өтті",
    expiredLead: "Сізді осында жіберген қолданбаға оралып, қайталап көріңіз.",
    wrongCredentials: "Пошта не құпиясөз қате.",
    tooManyAttempts: "Әрекет тым көп. Кейінірек қайталаңыз.",
    emailTaken: "Бұл поштамен аккаунт бар. Оған кіріңіз.",
    invalidEmail: "Пошта мекенжайын тексеріңіз.",
    invalidPassword: `Құпиясөз ${minPasswordLength} мен 128 таңба аралығында болуы керек.`,
    currencyUnavailable: "Бұл валюта әзірге қолжетімсіз. Басқасын таңдаңыз.",
    signUpRefused: "Аккаунт жасау мүмкін болмады. Өрістерді тексеріп, қайталап көріңіз.",
  },
};

export type Locale = keyof typeof messages;
export type Problem =
  | "wrongCredentials"
  | "tooManyAttempts"
  | "emailTaken"
  | "invalidEmail"
  | "invalidPassword"
  | "currencyUnavailable"
  | "signUpRefused";

/** The first language of `ui_locales` (space-separated) or Accept-Language that there are pages in. */
export const localeOf = (uiLocales: string | null, acceptLanguage: string | undefined): Locale => {
  for (const tag of `${uiLocales ?? ""} ${acceptLanguage ?? ""}`.toLowerCase().split(/[\s,]+/)) {
    if (/^ru\b/.test(tag)) {
      return "ru";
    }
    if (/^kk\b/.test(tag)) {
      return "kk";
    }
    if (/^en\b/.test(tag)) {
      return "en";
    }
  }
  return "en";
};

/** Currencies offered for a new account: those of the web app's readers, then the common ones. */
const signUpCurrencies = [
  "KZT",
  "RUB",
  "USD",
  "EUR",
  "UZS",
  "KGS",
  "BYN",
  "UAH",
  "GEL",
  "AMD",
  "AZN",
  "TRY",
  "CNY",
  "GBP",
];

/** Escaping that holds in text and in a quoted attribute alike. */
export const escapeHtml = (text: string): string =>
  text.replaceAll(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

const style = `
:root{color-scheme:light dark;--bg:#f4f4f2;--raised:#efefed;--line:#cfcfcb;--ink:#111113;--muted:#6b6b70;--on:#fff;--wash:rgb(0 0 0/.05);--bad:#d93f36;--brand:#e9b949}
@media (prefers-color-scheme:dark){:root{--bg:#0b0b0c;--raised:#1b1b1e;--line:#3a3a40;--ink:#ededeb;--muted:#8e8e93;--on:#0b0b0c;--wash:rgb(255 255 255/.06);--bad:#f2685f}}
*{box-sizing:border-box}
body{margin:0;min-height:100dvh;display:flex;padding:40px 16px 12vh;background:var(--bg);color:var(--ink);font:16px/1.5 Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
main{width:100%;max-width:384px;margin:auto;display:flex;flex-direction:column;gap:24px}
svg{height:36px;width:36px;display:block}
h1{margin:0;font-size:clamp(20px,1.6vw + 14px,26px);line-height:1.24;font-weight:500;letter-spacing:-.02em}
p{margin:0;color:var(--muted);overflow-wrap:anywhere}
strong{color:var(--ink);font-weight:500}
header{display:flex;flex-direction:column;gap:8px}
form{display:flex;flex-direction:column;gap:28px}
.field{display:flex;flex-direction:column;gap:12px}
label{font-size:14px;line-height:1.375;font-weight:500}
small{font-size:14px;color:var(--muted)}
input,select{width:100%;height:40px;padding:4px 16px;border:1px solid var(--line);border-radius:10px;background:transparent;color:inherit;font:inherit}
select{appearance:none;padding-right:40px}
.select{position:relative}
.select::after{content:"";position:absolute;right:18px;top:13px;width:8px;height:8px;border:solid var(--muted);border-width:0 1.5px 1.5px 0;transform:rotate(45deg);pointer-events:none}
select option{background:var(--bg)}
input:hover,select:hover{background-color:var(--wash)}
button{flex:1;height:48px;padding:0 20px;border:1px solid transparent;border-radius:10px;background:var(--ink);color:var(--on);font:inherit;font-weight:500;cursor:pointer}
button:hover{opacity:.9}
.deny{border-color:var(--line);background:transparent;color:inherit}
.actions{display:flex;gap:12px}
.foot{font-size:14px;text-align:center}
a{color:inherit;text-underline-offset:4px}
a:hover{color:var(--ink)}
:focus-visible{outline:3px solid color-mix(in srgb,var(--brand) 50%,transparent);border-color:var(--brand)}
.error{padding:12px 16px;border-radius:12px;background:color-mix(in srgb,var(--bad) 12%,transparent);color:var(--bad);font-size:14px}
`;

// The mark of apps/web/src/components/logo.tsx.
const logo = `<svg viewBox="16 16 68 68" role="img" aria-label="AqMoney"><path fill="#e9b949" d="M46 46H31A15 15 0 0 1 16 31A15 15 0 0 1 31 16A15 15 0 0 1 46 31ZM54 54H69A15 15 0 0 1 84 69A15 15 0 0 1 69 84A15 15 0 0 1 54 69Z"/><path fill="currentColor" d="M54 46V31A15 15 0 0 1 69 16A15 15 0 0 1 84 31A15 15 0 0 1 69 46ZM46 54V69A15 15 0 0 1 31 84A15 15 0 0 1 16 69A15 15 0 0 1 31 54Z"/></svg>`;

/** `title` is text, `lead` and `content` are HTML. */
const page = (locale: Locale, title: string, lead: string, content: string): string =>
  `<!DOCTYPE html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · AqMoney</title>
<style>${style}</style>
</head>
<body>
<main>
${logo}
<header><h1>${escapeHtml(title)}</h1><p>${lead}</p></header>
${content}
</main>
</body>
</html>
`;

const strong = (text: string): string => `<strong>${escapeHtml(text)}</strong>`;

/** Who asks, for what, and where the user ends up. The web app is not a third party: just where to. */
const request = (locale: Locale, pending: Pending): string => {
  const m = messages[locale];
  if (pending.firstParty) {
    return m.signInLead(strong(pending.returnsTo));
  }
  const who = `${strong(pending.clientName)}${
    pending.clientOrigin === undefined ? "" : ` ${m.from(escapeHtml(pending.clientOrigin))}`
  }`;
  return `${m.asks(who)} ${m.returns(strong(pending.returnsTo))}`;
};

const alert = (locale: Locale, problem: Problem | undefined): string =>
  problem === undefined
    ? ""
    : `<div class="error" role="alert">${escapeHtml(messages[locale][problem])}</div>`;

const emailField = (locale: Locale, email: string): string =>
  `<div class="field"><label for="email">${messages[locale].email}</label>
<input id="email" name="email" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" required autofocus value="${escapeHtml(email)}"></div>`;

/**
 * The sign-in form. It posts to its own URL, so the signed query stays in the address. `signUp`
 * is the address of the sign-up page, when the server takes new accounts.
 */
export const login = (
  locale: Locale,
  pending: Pending,
  options: {
    readonly email?: string;
    readonly problem?: Problem;
    readonly signUp: string | undefined;
  },
): string => {
  const m = messages[locale];
  return page(
    locale,
    m.signInTitle,
    request(locale, pending),
    `<form method="post">
${emailField(locale, options.email ?? "")}
<div class="field"><label for="password">${m.password}</label>
<input id="password" name="password" type="password" autocomplete="current-password" required></div>
${alert(locale, options.problem)}
<div class="actions"><button type="submit">${m.signIn}</button></div>
</form>
${options.signUp === undefined ? "" : `<p class="foot">${m.noAccount} <a href="${escapeHtml(options.signUp)}">${m.create}</a></p>`}`,
  );
};

/** The sign-up form. `signIn` is the address of the sign-in page. */
export const signUp = (
  locale: Locale,
  options: {
    readonly email?: string;
    readonly currency?: string;
    readonly problem?: Problem;
    readonly signIn: string;
  },
): string => {
  const m = messages[locale];
  const names = new Intl.DisplayNames([locale], { type: "currency" });
  const chosen = options.currency ?? "KZT";
  const currencies = signUpCurrencies.map(
    (code) =>
      `<option value="${code}"${code === chosen ? " selected" : ""}>${code} · ${escapeHtml(
        locale === "ru" && code === "KZT" ? "казахстанский теңге" : (names.of(code) ?? code),
      )}</option>`,
  );
  return page(
    locale,
    m.signUpTitle,
    m.signUpLead,
    `<form method="post">
${emailField(locale, options.email ?? "")}
<div class="field"><label for="password">${m.password}</label>
<input id="password" name="password" type="password" autocomplete="new-password" minlength="${minPasswordLength}" maxlength="128" required aria-describedby="password-help">
<small id="password-help">${m.passwordHelp}</small></div>
<div class="field"><label for="currency">${m.currency}</label>
<div class="select"><select id="currency" name="currency">${currencies.join("")}</select></div></div>
${alert(locale, options.problem)}
<div class="actions"><button type="submit">${m.create}</button></div>
</form>
<p class="foot">${m.haveAccount} <a href="${escapeHtml(options.signIn)}">${m.signIn}</a></p>`,
  );
};

/** In place of the sign-up form on a server that takes no new accounts. */
export const signUpClosed = (locale: Locale, signIn: string): string => {
  const m = messages[locale];
  return page(
    locale,
    m.closedTitle,
    m.closedLead,
    `<p class="foot">${m.haveAccount} <a href="${escapeHtml(signIn)}">${m.signIn}</a></p>`,
  );
};

/** The question itself, asked of whoever is signed in. */
export const consent = (locale: Locale, pending: Pending): string => {
  const m = messages[locale];
  return page(
    locale,
    m.allowTitle,
    request(locale, pending),
    `<form method="post">
<div class="actions">
<button class="deny" type="submit" name="action" value="deny">${m.deny}</button>
<button type="submit" name="action" value="allow">${m.allow}</button>
</div>
</form>`,
  );
};

/** For a page opened without a live authorization: there is no client to go back to. */
export const expired = (locale: Locale): string =>
  page(locale, messages[locale].expiredTitle, messages[locale].expiredLead, "");
