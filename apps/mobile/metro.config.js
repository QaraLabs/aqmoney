// oxlint-disable typescript/no-require-imports -- Metro reads its config as CommonJS
const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");

const config = getDefaultConfig(__dirname);

// The web app and React Native ask for different React versions, so packages/core sees the web's. In this app
// everything has to share one React, and with it one copy of the packages that keep state in its context.
const own = /^(react|@tanstack\/react-(db|query|store))($|\/)/;
const app = path.join(__dirname, "package.json");
const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, name, platform) => {
  const from = own.test(name) ? { ...context, originModulePath: app } : context;
  return (resolveRequest ?? context.resolveRequest)(from, name, platform);
};

module.exports = config;
