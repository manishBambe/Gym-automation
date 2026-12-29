// Runs supabase/tests/*.sql against the local Supabase database (needs `npm run db:start`).
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";

const config = readFileSync("supabase/config.jsonc", "utf8");
const projectId = config.match(/"project_id":\s*"([^"]+)"/)[1];
let failed = false;

for (const file of readdirSync("supabase/tests").filter((f) => f.endsWith(".sql")).sort()) {
  const run = spawnSync(
    "docker",
    ["exec", "-i", `supabase_db_${projectId}`, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q"],
    { input: readFileSync(`supabase/tests/${file}`), encoding: "utf8" },
  );
  const passed = (run.stderr.match(/NOTICE: {2}ok - /g) ?? []).length;
  if (run.status === 0) {
    console.log(`PASS ${file} (${passed} checks)`);
  } else {
    failed = true;
    console.log(run.stderr.replace(/^.*NOTICE: {2}ok - .*$\n?/gm, ""));
    console.log(`FAIL ${file} after ${passed} checks`);
  }
}
process.exit(failed ? 1 : 0);
