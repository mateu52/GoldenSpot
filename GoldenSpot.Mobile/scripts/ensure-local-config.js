// Creates the local, gitignored config files from their templates when they are missing
// (fresh clone, CI). Runs on `npm install` (package.json "postinstall"). Never overwrites.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const files = [
  ['app.example.json', 'app.json'],
  ['src/config.example.ts', 'src/config.ts'],
];

for (const [template, target] of files) {
  const targetPath = path.join(root, target);
  if (fs.existsSync(targetPath)) continue;
  fs.copyFileSync(path.join(root, template), targetPath);
  console.log(`[goldenspot] created ${target} from ${template}; edit it for your setup`);
}
