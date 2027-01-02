import m0 from "../../drizzle/20261207084446_auth/migration.sql";
import m1 from "../../drizzle/20261207090222_sync/migration.sql";
import m2 from "../../drizzle/20261207093430_suggest/migration.sql";
import m3 from "../../drizzle/20261207093547_zenmoney_import/migration.sql";
import m4 from "../../drizzle/20261207100249_oauth/migration.sql";
import m5 from "../../drizzle/20261207170510_mcp/migration.sql";
import m6 from "../../drizzle/20261207174156_banks/migration.sql";
import m7 from "../../drizzle/20261212120729_members/migration.sql";
import m8 from "../../drizzle/20261214123305_saved_setups/migration.sql";
import m9 from "../../drizzle/20261214124922_saved_preferences/migration.sql";
import m10 from "../../drizzle/20261217102129_cool_annihilus/migration.sql";
import m11 from "../../drizzle/20261230093601_jittery_domino/migration.sql";
import m12 from "../../drizzle/20261230114039_last_whirlwind/migration.sql";
import m13 from "../../drizzle/20270102043129_vaults/migration.sql";
import m14 from "../../drizzle/20270102103551_passkeys/migration.sql";
import m15 from "../../drizzle/20270102110501_blind_only/migration.sql";

export const migrations = {
  "20261207084446_auth": m0,
  "20261207090222_sync": m1,
  "20261207093430_suggest": m2,
  "20261207093547_zenmoney_import": m3,
  "20261207100249_oauth": m4,
  "20261207170510_mcp": m5,
  "20261207174156_banks": m6,
  "20261212120729_members": m7,
  "20261214123305_saved_setups": m8,
  "20261214124922_saved_preferences": m9,
  "20261217102129_cool_annihilus": m10,
  "20261230093601_jittery_domino": m11,
  "20261230114039_last_whirlwind": m12,
  "20270102043129_vaults": m13,
  "20270102103551_passkeys": m14,
  "20270102110501_blind_only": m15,
};
