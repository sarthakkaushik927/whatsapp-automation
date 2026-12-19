// Runs inside Electron. Stages a folder holding an app.asar, like an update does, and reports
// whether Electron's patched fs and original-fs can delete it, in result.json.
const { app } = require('electron');
const asar = require('@electron/asar');
const fs = require('node:fs');
const plain = require('original-fs');
const path = require('node:path');

const removers = {
  electronFs: (target, options) => fs.promises.rm(target, options),
  originalFs: (target, options) => plain.promises.rm(target, options),
};

async function run() {
  const base = process.env.STANDIN_ASAR_TEST_DIR;
  const results = {};
  plain.mkdirSync(path.join(base, 'src'), { recursive: true });
  plain.writeFileSync(path.join(base, 'src', 'index.js'), '');
  for (const [name, remove] of Object.entries(removers)) {
    const stage = path.join(base, '.standin-stage-' + name);
    plain.mkdirSync(path.join(stage, 'next', 'resources'), { recursive: true });
    await asar.createPackage(path.join(base, 'src'), path.join(stage, 'next', 'resources', 'app.asar'));
    try { await remove(stage, { recursive: true, force: true, maxRetries: 3 }); } catch {}
    results[name] = plain.existsSync(stage) ? 'kept' : 'removed';
  }
  return results;
}

app.whenReady()
  .then(run)
  .then(results => results, error => ({ error: error.message }))
  .then(result => plain.writeFileSync(path.join(process.env.STANDIN_ASAR_TEST_DIR, 'result.json'), JSON.stringify(result)))
  .finally(() => app.exit(0));
