const {createHash} = require('node:crypto');
const {copyFile, mkdir, readFile, rename, unlink, writeFile} = require('node:fs/promises');
const {dirname, join} = require('node:path');
const {version} = require('@browsermt/bergamot-translator/package.json');
const {assetPath, models} = require('../src/features/communications/lib/private-message-translation-assets.json');

const modelHost = 'https://firefox-settings-attachments.cdn.mozilla.net/main-workspace/translations-models/';
const source = join(dirname(require.resolve('@browsermt/bergamot-translator/package.json')), 'worker');
const destination = join(__dirname, '..', 'public', assetPath);
const digest = bytes => 'sha256-'+createHash('sha256').update(bytes).digest('base64');

async function prepareModel({file, integrity}) {
  const path = join(destination,file);
  const existing = await readFile(path).catch(error=>{
    if (error.code === 'ENOENT') return undefined;
    throw error;
  });
  if (existing && digest(existing) === integrity) return;
  const response = await fetch(modelHost+file,{signal:AbortSignal.timeout(120000)});
  if (!response.ok) throw new Error('Translation asset download failed ('+response.status+') for '+file);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (digest(bytes) !== integrity) throw new Error('Translation asset integrity check failed for '+file);
  const temporaryPath = path+'.'+process.pid+'.tmp';
  try {
    await writeFile(temporaryPath,bytes);
    await rename(temporaryPath,path);
  } finally {
    await unlink(temporaryPath).catch(error=>{
      if (error.code !== 'ENOENT') throw error;
    });
  }
}

async function prepare() {
  if (assetPath !== '/message-translation/bergamot-'+version+'/') throw new Error('Translation runtime and asset versions differ.');
  await mkdir(destination,{recursive:true});
  await Promise.all([
    ...['translator-worker.js','bergamot-translator-worker.js','bergamot-translator-worker.wasm'].map(file=>
      copyFile(join(source,file),join(destination,file))),
    ...Object.values(models).flat().map(prepareModel),
  ]);
}

prepare().catch(error=>{
  console.error(error.message);
  process.exitCode=1;
});
