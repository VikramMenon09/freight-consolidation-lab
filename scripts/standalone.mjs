import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { Script } from "node:vm";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");

// The app uses only named imports and declarations. Bundle the same sources
// into closures for browsers that block file:// module requests.
export function standalone() {
  const modules = ["version", "model", "inputs", "report", "app"];
  const scripts = modules.map(name => {
    const code = read(`src/${name}.js`);
    const names = [];
    const body = code
      .replace(/^import \{ ([\w, ]+) \} from "\.\/(\w+)\.js";$/gm, "const { $1 } = $2Module;")
      .replace(/^export (const|function) (\w+)/gm, (_, kind, id) => {
        names.push(id);
        return `${kind} ${id}`;
      });
    return `const ${name}Module = (() => {\n${body}\nreturn { ${names.join(", ")} };\n})();`;
  });
  const js = `(() => {\n"use strict";\n${scripts.join("\n")}\n})();`;
  new Script(js); // Fail the build on unsupported syntax or duplicate declarations.
  const css = read("src/style.css");
  const license = read("LICENSE");
  const styleSlot = '<link rel="stylesheet" href="./src/style.css">';
  const scriptSlot = '<script type="module" src="./src/app.js"></script>';
  const html = read("index.html");
  if (html.split(styleSlot).length !== 2 || html.split(scriptSlot).length !== 2
      || /<\/script/i.test(js) || /<\/style/i.test(css) || license.includes("-->")) {
    throw new Error("Cannot safely embed assets in the page.");
  }
  return html.replace("<html", () => `<!--\n${license}-->\n<html`)
    .replace(styleSlot, () => `<style>\n${css}</style>`)
    .replace(scriptSlot, () => `<script>\n${js}\n</script>`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const filename = "freight-consolidation-lab.html";
  try {
    writeFileSync(filename, standalone(), { flag: "wx" });
    console.log(`Open ${filename} in your browser.`);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    console.error(`${filename} already exists. Move the existing copy before rebuilding.`);
    process.exitCode = 1;
  }
}
