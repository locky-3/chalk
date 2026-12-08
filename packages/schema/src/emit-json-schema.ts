// Build step: writes dist/*.schema.json next to the compiled code.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { allJsonSchemas } from "./json-schema.js";

const here = dirname(fileURLToPath(import.meta.url));
for (const [name, schema] of Object.entries(allJsonSchemas())) {
  writeFileSync(join(here, `${name}.schema.json`), JSON.stringify(schema, null, 2) + "\n");
}
