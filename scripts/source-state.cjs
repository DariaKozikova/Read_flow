const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
module.exports = function sourceState() {
  const files = [
    'package.json',
    'package-lock.json',
    '.nvmrc',
    'forge.config.mts',
    'vite.main.config.mts',
    'vite.preload.config.mts',
    'vite.renderer.config.mts',
    'index.html',
    'tsconfig.json',
    '.github/workflows/verify.yml',
  ];
  function walk(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(file);
      else files.push(file);
    }
  }
  for (const directory of ['src', 'scripts', 'database']) walk(directory);
  const hash = crypto.createHash('sha256');
  for (const file of files.sort()) {
    hash.update(file.replaceAll('\\', '/') + '\0');
    hash.update(
      fs.readFileSync(file).toString('utf8').replaceAll('\r\n', '\n'),
    );
    hash.update('\0');
  }
  let commit = null,
    dirty = null;
  try {
    commit = execFileSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8',
    }).trim();
    dirty = Boolean(
      execFileSync('git', ['status', '--porcelain'], {
        encoding: 'utf8',
      }).trim(),
    );
  } catch {
    if (fs.existsSync('verification-source.json')) {
      const original = JSON.parse(
        fs.readFileSync('verification-source.json', 'utf8'),
      );
      commit = original.commit;
      dirty = original.dirtyWorktree;
    }
  }
  return { commit, dirtyWorktree: dirty, sourceSha256: hash.digest('hex') };
};
