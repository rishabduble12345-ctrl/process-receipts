/* Writes the assistant's corpus (/data/corpus/<fund-id>/*.md) from the data. npm run build-corpus */
const fs = require('fs'), path = require('path');
const store = require('../server/store'), docgen = require('../shared/docgen');
const C = path.join(store.DATA, 'corpus');
fs.rmSync(C, { recursive: true, force: true });
let n = 0;
const wr = (dir, d) => { fs.mkdirSync(path.join(C, dir), { recursive: true }); fs.writeFileSync(path.join(C, dir, d.id + '.md'), d.md); n++; };
const rows = store.list();
for (const F of store.all()) for (const d of docgen.buildDocs(F)) wr(F.id, d);
for (const d of docgen.siteDocs(rows)) wr('_site', d);
console.log('corpus files written:', n);
