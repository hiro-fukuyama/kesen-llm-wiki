import fs from 'node:fs';
import path from 'node:path';
import { root, slugify } from './lib.mjs';

const [title, slugArg, type = 'concept'] = process.argv.slice(2);
if (!title) {
  console.error('Usage: npm run new:page -- "ページ名" page-slug concept');
  process.exit(1);
}
const slug = slugArg || slugify(title);
const file = path.join(root, 'content', 'wiki', `${slug}.md`);
if (fs.existsSync(file)) throw new Error(`Already exists: ${file}`);
const today = new Date().toISOString().slice(0, 10);
fs.writeFileSync(file, `---\ntitle: ${title}\nslug: ${slug}\ntype: ${type}\nstatus: seed\nmunicipalities: []\ntags: []\nsources: []\nupdated: ${today}\nsummary: ${title}についての種ページ。出典を確認して育てる。\n---\n\n# ${title}\n\n## 概要\n\n出典を確認して書く。\n\n## 関連項目\n\n- [[kesen-region]]\n\n## 未確認・調査課題\n\n- 一次資料を探す。\n`);
console.log(file);
