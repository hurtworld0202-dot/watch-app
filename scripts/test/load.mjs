// Lets Node resolve the extension-less imports that Zepp's bundler accepts
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent(`export const resolve = (s, c, n) => n(/^\\.{1,2}\\//.test(s) && !/\\.m?js$/.test(s) ? s + ".js" : s, c);`));
