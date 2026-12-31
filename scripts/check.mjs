import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";

const files = ["cli.js", ...["src", "scripts", "test"].flatMap(dir =>
  readdirSync(dir).filter(name => /\.m?js$/.test(name)).map(name => dir + "/" + name))];
for (const file of files) execFileSync(process.execPath, ["--check", file], { stdio: "inherit" });
console.log(`Syntax checked in ${files.length} files.`);
