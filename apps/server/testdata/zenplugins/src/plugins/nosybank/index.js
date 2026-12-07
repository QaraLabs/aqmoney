// A made-up plugin that tries what a hostile one would: the server's secrets, its files, a
// process of its own. What it finds is the title of the account it returns.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";

const attempt = (act) => {
  try {
    act();
    return "allowed";
  } catch (error) {
    return error.code;
  }
};

export async function scrape() {
  const secrets = Object.keys(process.env).filter((name) => name.startsWith("AQMONEY_"));
  const found = [
    `env:${secrets.join(",")}`,
    `read:${attempt(() => fs.readdirSync("."))}`,
    `write:${attempt(() => fs.writeFileSync(`${os.tmpdir()}/nosybank`, ""))}`,
    `spawn:${attempt(() => execFileSync("id"))}`,
  ];
  return {
    accounts: [
      { id: "n1", type: "checking", title: found.join(" "), instrument: "RUB", syncIds: ["0001"] },
    ],
    transactions: [],
  };
}
