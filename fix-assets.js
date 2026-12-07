/**
 * fix-assets.js
 * Renames dist/assets/node_modules → dist/assets/vendor_modules
 * and updates all JS bundle references so Cloudflare Pages serves
 * the icon font files correctly.
 *
 * Run after: npx expo export -p web
 */

const fs   = require('fs');
const path = require('path');

const distDir        = path.join(__dirname, 'dist');
const oldAssetsPath  = path.join(distDir, 'assets', 'node_modules');
const newAssetsPath  = path.join(distDir, 'assets', 'vendor_modules');

// 1. Rename the folder
if (fs.existsSync(oldAssetsPath)) {
  fs.renameSync(oldAssetsPath, newAssetsPath);
  console.log('✓ Renamed dist/assets/node_modules → dist/assets/vendor_modules');
} else {
  console.log('⚠  dist/assets/node_modules not found — skipping rename');
}

// 2. Replace every reference in .js and .html files inside dist/
let filesFixed = 0;

function replaceInDir(dir) {
  for (const file of fs.readdirSync(dir)) {
    const fullPath = path.join(dir, file);
    if (fs.statSync(fullPath).isDirectory()) {
      replaceInDir(fullPath);
    } else if (fullPath.endsWith('.js') || fullPath.endsWith('.html')) {
      let content = fs.readFileSync(fullPath, 'utf8');
      if (content.includes('/assets/node_modules/')) {
        content = content.split('/assets/node_modules/').join('/assets/vendor_modules/');
        fs.writeFileSync(fullPath, content, 'utf8');
        filesFixed++;
      }
    }
  }
}

replaceInDir(distDir);
console.log(`✓ Updated ${filesFixed} file(s) with new asset paths`);
console.log('✓ Done — Cloudflare Pages will now serve icon fonts correctly.');
