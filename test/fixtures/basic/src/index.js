import { chunk } from "lodash";
import thing from "@scope/thing/deep/path";

export const value = chunk([1, 2, 3], 2).length + thing;
