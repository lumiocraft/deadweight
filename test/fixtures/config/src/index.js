import fs from "node:fs";

export const exists = (path) => fs.existsSync(path);
