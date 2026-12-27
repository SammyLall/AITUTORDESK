// Copies the browser build of supabase-js into public/vendor so the static pages can load it from your own site.
const fs = require("fs"), path = require("path");
const src = path.join(__dirname, "..", "node_modules", "@supabase", "supabase-js", "dist", "umd", "supabase.js");
const dir = path.join(__dirname, "..", "public", "vendor");
fs.mkdirSync(dir, { recursive: true });
fs.copyFileSync(src, path.join(dir, "supabase.js"));
console.log("Copied supabase.js to public/vendor");
// PowerPoint maker for the lesson-plan slide show.
fs.copyFileSync(path.join(__dirname, "..", "node_modules", "pptxgenjs", "dist", "pptxgen.bundle.js"), path.join(dir, "pptxgen.bundle.js"));
console.log("Copied pptxgen.bundle.js to public/vendor");
// PDF and Word makers, served from your own site so school and office web filters can't block them.
fs.copyFileSync(path.join(__dirname, "..", "node_modules", "jspdf", "dist", "jspdf.umd.min.js"), path.join(dir, "jspdf.umd.min.js"));
fs.copyFileSync(path.join(__dirname, "..", "node_modules", "jszip", "dist", "jszip.min.js"), path.join(dir, "jszip.min.js"));
console.log("Copied jspdf and jszip to public/vendor");
