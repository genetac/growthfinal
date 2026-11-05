import { readFile } from "node:fs/promises";
import { evaluateReadiness } from "../src/readiness.mjs";
const file = process.argv[2],
  input = file ? JSON.parse(await readFile(file, "utf8")) : {};
const result = evaluateReadiness(input);
console.log(JSON.stringify(result, null, 2));
process.exitCode = result.ready ? 0 : 2;
