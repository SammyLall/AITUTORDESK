// Copies the browser build of supabase-js into public/vendor so the static pages can load it from your own site.
const fs = require("fs"), path = require("path");
const src = path.join(__dirname, "..", "node_modules", "@supabase", "supabase-js", "dist", "umd", "supabase.js");
const dir = path.join(__dirname, "..", "public", "vendor");
fs.mkdirSync(dir, { recursive: true });
fs.copyFileSync(src, path.join(dir, "supabase.js"));
console.log("Copied supabase.js to public/vendor");
