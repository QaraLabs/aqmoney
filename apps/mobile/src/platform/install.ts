// Puts the browser APIs packages/core uses in place, before it loads.
import "expo"; // its own `fetch` goes in first, for ours to wrap

import "@formatjs/intl-locale/polyfill-force.js";
import "@formatjs/intl-pluralrules/polyfill-force.js";
import "@formatjs/intl-pluralrules/locale-data/en.js";
import "@formatjs/intl-pluralrules/locale-data/kk.js";
import "@formatjs/intl-pluralrules/locale-data/ru.js";
import "@formatjs/intl-relativetimeformat/polyfill-force.js";
import "@formatjs/intl-relativetimeformat/locale-data/en.js";
import "@formatjs/intl-relativetimeformat/locale-data/kk.js";
import "@formatjs/intl-relativetimeformat/locale-data/ru.js";
import "@formatjs/intl-displaynames/polyfill-force.js";
import "@formatjs/intl-displaynames/locale-data/en.js";
import "@formatjs/intl-displaynames/locale-data/kk.js";
import "@formatjs/intl-displaynames/locale-data/ru.js";

import { digest, getRandomValues, randomUUID } from "expo-crypto";

import { browserFetch } from "./fetch.ts";
import { installIntl } from "./intl.ts";
import { installLocale } from "./locale.ts";
import { deviceLocalStorage, memoryLocalStorage } from "./local-storage.ts";

Object.defineProperties(globalThis, {
  fetch: { value: browserFetch(globalThis.fetch), configurable: true, writable: true },
  localStorage: { value: deviceLocalStorage(), configurable: true },
  sessionStorage: { value: memoryLocalStorage(), configurable: true },
  crypto: {
    configurable: true,
    value: {
      getRandomValues,
      randomUUID,
      subtle: { digest },
    },
  },
});

if (typeof Array.prototype.toSorted !== "function") {
  Object.defineProperty(Array.prototype, "toSorted", {
    configurable: true,
    writable: true,
    value<T>(this: ReadonlyArray<T>, compare?: (a: T, b: T) => number): Array<T> {
      return [...this].sort(compare);
    },
  });
}

installIntl();
installLocale();
