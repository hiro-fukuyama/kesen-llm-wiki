import fs from 'node:fs';
import path from 'node:path';
import { root, slugify } from './lib.mjs';

const [title, slugArg, url = ''] = process.argv.slice(2);
if (!title) {
  console.error('Usage: npm run new:source -- "資料名" source-slug https://example.com');
  process.exit(1);
}
const slug = slugArg || slugify(title);
const file = path.join(root, 'content', 'sources', `${slug}.md`);
if (fs.existsSync(file)) throw new Error(`Already exists: ${file}`);
const today = new Date().toISOString().slice(0, 10);
fs.writeFileSync(file, `---\ntitle: ${title}\nslug: ${slug}\npublisher: 未記録\npublished: \nurl: ${url}\naccessed: ${today}\nsource_type: official\nrights: リンクと要約のみ。転載条件は未確認。\n---\n\n# ${title}\n\n## 要約\n\n## この資料から確認できること\n\n-\n\n## 関連ページ候補\n\n-\n\n## 注意点\n\n- 資料の立場、対象年、定義、古さを確認する。\n`);
console.log(file);
