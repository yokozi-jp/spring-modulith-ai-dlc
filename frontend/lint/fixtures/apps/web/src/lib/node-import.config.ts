import { readFileSync } from "node:fs";

const config = { version: readFileSync("version.txt", "utf8") };

export default config;
