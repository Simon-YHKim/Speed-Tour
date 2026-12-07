// npm install sharp in the invoking environment. Run after build.py.
const fs = require('node:fs')
const path = require('node:path')
const sharp = require('sharp')
const root = path.resolve(__dirname,'..')
const {assets} = JSON.parse(fs.readFileSync(path.join(root,'manifest.json')))
async function render() {
 for (const asset of assets) {
  for (const scale of [1,2,3]) {
   const dest = path.join(root,asset.png[scale])
   fs.mkdirSync(path.dirname(dest),{recursive:true})
   await sharp(path.join(root,asset.svg), {density:72*scale}).resize(asset.width*scale,asset.height*scale).png().toFile(dest)
  }
 }
}
render().catch(e => { console.error(e); process.exitCode = 1 })
