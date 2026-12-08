import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Lesson } from "@chalk/schema";

const dirs = [join(__dirname, "../test-fixtures"), join(__dirname, "../../../examples")];

describe("fixtures and examples match the Lesson schema", () => {
  for (const dir of dirs) {
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
      it(file, () => {
        const result = Lesson.safeParse(JSON.parse(readFileSync(join(dir, file), "utf8")));
        expect(result.success ? "ok" : JSON.stringify(result.error.issues.slice(0, 3))).toBe("ok");
      });
    }
  }
});
