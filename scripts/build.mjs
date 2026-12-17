import fs from 'node:fs';
import path from 'node:path';
import { root, readConfig, loadCollection, escapeHtml, extractWikiLinks } from './lib.mjs';

const config = readConfig();
const pages = loadCollection('wiki');
const sources = loadCollection('sources');
const sourceBySlug = new Map(sources.map((s) => [s.data.slug, s]));
const pageBySlug = new Map(pages.map((p) => [p.data.slug, p]));
const dist = path.join(root, 'dist');

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
fs.mkdirSync(path.join(dist, 'wiki'), { recursive: true });
fs.mkdirSync(path.join(dist, 'sources'), { recursive: true });
for (const file of fs.readdirSync(path.join(root, 'public', 'assets'))) {
  fs.copyFileSync(path.join(root, 'public', 'assets', file), path.join(dist, 'assets', file));
}

function inline(text) {
  let html = escapeHtml(text);
  html = html.replace(/\[\[([a-z0-9-]+)(?:\|([^\]]+))?\]\]/g, (_, slug, label) => {
    const target = pageBySlug.get(slug);
    const textLabel = label || target?.data.title || slug;
    const cls = target ? 'wiki-link' : 'wiki-link missing';
    return `<a class="${cls}" href="../wiki/${slug}.html">${escapeHtml(textLabel)}</a>`;
  });
  html = html.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  return html;
}

function markdown(body) {
  const lines = body.split('\n');
  const out = [];
  let list = null;
  let quote = [];
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  const flushQuote = () => {
    if (quote.length) { out.push(`<blockquote>${quote.map(inline).join('<br>')}</blockquote>`); quote = []; }
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) { closeList(); flushQuote(); continue; }
    if (line.startsWith('> ')) { closeList(); quote.push(line.slice(2)); continue; }
    flushQuote();
    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      closeList();
      const level = Math.min(heading[1].length + 1, 5);
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      continue;
    }
    const bullet = line.match(/^[-*]\s+(.+)$/);
    const numbered = line.match(/^\d+\.\s+(.+)$/);
    if (bullet || numbered) {
      const kind = bullet ? 'ul' : 'ol';
      if (list !== kind) { closeList(); out.push(`<${kind}>`); list = kind; }
      out.push(`<li>${inline((bullet || numbered)[1])}</li>`);
      continue;
    }
    closeList();
    if (line === '---') { out.push('<hr>'); continue; }
    out.push(`<p>${inline(line)}</p>`);
  }
  closeList(); flushQuote();
  return out.join('\n');
}

function layout({ title, description, body, depth = 0 }) {
  const prefix = depth ? '../' : '';
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} | ${escapeHtml(config.title)}</title>
<meta name="description" content="${escapeHtml(description || config.description)}">
<link rel="stylesheet" href="${prefix}assets/style.css">
</head>
<body>
<header class="site-header">
  <a class="brand" href="${prefix}index.html">${escapeHtml(config.title)}</a>
  <nav>
    <a href="${prefix}index.html#pages">ページ</a>
    <a href="${prefix}topics.html">現在の話題</a>
    <a href="${prefix}graph.html">つながり</a>
    <a href="${prefix}sources.html">原資料</a>
    <a href="${prefix}about.html">編集方針</a>
  </nav>
</header>
<main>${body}</main>
<footer>
  <p>出典を確認し、人間が差分を承認して公開する地域知識ベースです。誤りや追加資料の提案を歓迎します。</p>
</footer>
<script src="${prefix}assets/app.js"></script>
</body>
</html>`;
}

const backlinks = new Map(pages.map((p) => [p.data.slug, []]));
for (const page of pages) {
  for (const link of extractWikiLinks(page.body)) {
    if (backlinks.has(link.slug)) backlinks.get(link.slug).push(page);
  }
}

function badges(data) {
  const values = [data.type, data.status, ...(data.municipalities || []), ...(data.tags || [])].filter(Boolean);
  return `<div class="badges">${values.map((v) => `<span>${escapeHtml(v)}</span>`).join('')}</div>`;
}

function sourceList(page) {
  const refs = page.data.sources || [];
  if (!refs.length) return '<p class="notice">出典はまだ整備中です。このページは種ページとして扱ってください。</p>';
  return `<ul>${refs.map((slug) => {
    const source = sourceBySlug.get(slug);
    if (!source) return `<li>${escapeHtml(slug)}（原資料カード未作成）</li>`;
    const url = source.data.url ? ` <a href="${escapeHtml(source.data.url)}" target="_blank" rel="noopener noreferrer">原資料を開く</a>` : '';
    return `<li><a href="../sources/${slug}.html">${escapeHtml(source.data.title)}</a>${source.data.publisher ? `（${escapeHtml(source.data.publisher)}）` : ''}${url}</li>`;
  }).join('')}</ul>`;
}

for (const page of pages) {
  const linksFrom = backlinks.get(page.data.slug) || [];
  const body = `
<article class="article">
  ${badges(page.data)}
  <h1>${escapeHtml(page.data.title)}</h1>
  <p class="summary">${escapeHtml(page.data.summary || '')}</p>
  <p class="meta">最終更新: ${escapeHtml(page.data.updated || '未記録')}${page.data.review_by ? ` ／ 再確認日: ${escapeHtml(page.data.review_by)}` : ''}</p>
  ${markdown(page.body.replace(/^#\s+.+\n?/, ''))}
  <section class="panel"><h2>出典</h2>${sourceList(page)}</section>
  <section class="panel"><h2>このページへリンクしているページ</h2>
  ${linksFrom.length ? `<ul>${linksFrom.map((p) => `<li><a href="${p.data.slug}.html">${escapeHtml(p.data.title)}</a></li>`).join('')}</ul>` : '<p>まだありません。関連ページからリンクを増やしましょう。</p>'}
  </section>
</article>`;
  fs.writeFileSync(path.join(dist, 'wiki', `${page.data.slug}.html`), layout({ title: page.data.title, description: page.data.summary, body, depth: 1 }));
}

for (const source of sources) {
  const body = `<article class="article">
    <div class="badges"><span>原資料</span><span>${escapeHtml(source.data.source_type || '')}</span></div>
    <h1>${escapeHtml(source.data.title)}</h1>
    <dl class="source-meta">
      <dt>発行者</dt><dd>${escapeHtml(source.data.publisher || '未記録')}</dd>
      <dt>発行日</dt><dd>${escapeHtml(source.data.published || '未記録')}</dd>
      <dt>確認日</dt><dd>${escapeHtml(source.data.accessed || '未記録')}</dd>
      <dt>URL</dt><dd>${source.data.url ? `<a href="${escapeHtml(source.data.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.data.url)}</a>` : '未記録'}</dd>
      <dt>利用条件</dt><dd>${escapeHtml(source.data.rights || '未確認')}</dd>
    </dl>
    ${markdown(source.body.replace(/^#\s+.+\n?/, ''))}
  </article>`;
  fs.writeFileSync(path.join(dist, 'sources', `${source.data.slug}.html`), layout({ title: source.data.title, body, depth: 1 }));
}

const sortedPages = [...pages].sort((a, b) => String(b.data.updated).localeCompare(String(a.data.updated)));
const cards = sortedPages.map((p) => `<a class="card" href="wiki/${p.data.slug}.html" data-search="${escapeHtml(`${p.data.title} ${p.data.summary} ${(p.data.tags || []).join(' ')} ${(p.data.municipalities || []).join(' ')}`.toLowerCase())}">
  <span class="card-type">${escapeHtml(p.data.type || '')} / ${escapeHtml(p.data.status || '')}</span>
  <h3>${escapeHtml(p.data.title)}</h3>
  <p>${escapeHtml(p.data.summary || '')}</p>
  <small>${escapeHtml((p.data.municipalities || []).join('・'))}</small>
</a>`).join('');

const indexBody = `
<section class="hero">
  <p class="eyebrow">OFUNATO · SUMITA · RIKUZENTAKATA</p>
  <h1>${escapeHtml(config.title)}</h1>
  <p class="lead">${escapeHtml(config.subtitle)}</p>
  <p>資料を1つ入れるたびに、人物・場所・出来事・産業・芸能がつながり、次の調査課題が生まれる。気仙地域の記憶と現在を、出典とともに育てるWikiです。</p>
  <div class="stats">
    <div><strong>${pages.length}</strong><span>Wikiページ</span></div>
    <div><strong>${sources.length}</strong><span>原資料カード</span></div>
    <div><strong>${pages.reduce((sum, p) => sum + extractWikiLinks(p.body).length, 0)}</strong><span>相互リンク</span></div>
  </div>
  <label class="search"><span>ページを探す</span><input id="search" type="search" placeholder="例：気仙大工、スネカ、産金、復興"></label>
</section>
<section id="pages"><h2>育ちつつあるページ</h2><div class="grid" id="cards">${cards}</div></section>
<section class="panel"><h2>このWikiの育て方</h2>
<ol>
<li>原資料カードを作る</li>
<li>確認できる事実だけをページへ反映する</li>
<li>関連項目へリンクし、未作成の重要項目を種として残す</li>
<li>矛盾や未確認事項を消さず、調査課題として残す</li>
<li>人間が差分を確認して公開する</li>
</ol></section>`;
fs.writeFileSync(path.join(dist, 'index.html'), layout({ title: 'トップ', body: indexBody }));

const topics = pages.filter((p) => p.data.type === 'topic');
const topicsBody = `<section><h1>現在の話題</h1><p>鮮度が重要な情報です。再確認日を過ぎたものは、最新情報を確認してから利用してください。</p>
<div class="grid">${topics.map((p) => `<a class="card" href="wiki/${p.data.slug}.html"><span class="card-type">再確認日 ${escapeHtml(p.data.review_by || '未設定')}</span><h3>${escapeHtml(p.data.title)}</h3><p>${escapeHtml(p.data.summary || '')}</p></a>`).join('') || '<p>現在の話題はまだありません。</p>'}</div></section>`;
fs.writeFileSync(path.join(dist, 'topics.html'), layout({ title: '現在の話題', body: topicsBody }));

const graph = {
  nodes: pages.map((p) => ({ id: p.data.slug, title: p.data.title, type: p.data.type })),
  edges: pages.flatMap((p) => extractWikiLinks(p.body).filter((l) => pageBySlug.has(l.slug)).map((l) => ({ from: p.data.slug, to: l.slug })))
};
fs.writeFileSync(path.join(dist, 'graph.json'), JSON.stringify(graph, null, 2));
const graphBody = `<section><h1>ページのつながり</h1><p>リンク関係を一覧で確認できます。孤立しているページは、次の編集で関連項目を増やす候補です。</p>
${pages.map((p) => {
  const out = extractWikiLinks(p.body);
  return `<div class="panel"><h2><a href="wiki/${p.data.slug}.html">${escapeHtml(p.data.title)}</a></h2><p>${out.length ? out.map((l) => pageBySlug.has(l.slug) ? `<a href="wiki/${l.slug}.html">${escapeHtml(pageBySlug.get(l.slug).data.title)}</a>` : `<span class="missing">${escapeHtml(l.label)}（未作成）</span>`).join(' → ') : 'リンク先はまだありません。'}</p></div>`;
}).join('')}</section>`;
fs.writeFileSync(path.join(dist, 'graph.html'), layout({ title: 'ページのつながり', body: graphBody }));

const sourcesBody = `<section><h1>原資料</h1><p>Wikiの主張を検証するための入口です。資料そのものの転載ではなく、書誌情報と要約を記録します。</p>
<div class="grid">${sources.map((s) => `<a class="card" href="sources/${s.data.slug}.html"><span class="card-type">${escapeHtml(s.data.source_type || '')}</span><h3>${escapeHtml(s.data.title)}</h3><p>${escapeHtml(s.data.publisher || '')}</p><small>確認日 ${escapeHtml(s.data.accessed || '未記録')}</small></a>`).join('')}</div></section>`;
fs.writeFileSync(path.join(dist, 'sources.html'), layout({ title: '原資料', body: sourcesBody }));

const aboutBody = `<article class="article"><h1>編集方針</h1>
<p>このWikiは、LLMが資料の抽出・要約・相互リンク・矛盾検出・調査課題の生成を補助し、人間が公開前に差分を確認する運用を前提にしています。</p>
<h2>守ること</h2>
<ul>
<li>出典のない事実を創作しない</li>
<li>伝承と史実を分ける</li>
<li>現在の話題には確認日と再確認日を付ける</li>
<li>個人情報、聞き書きの同意、写真・資料の権利を確認する</li>
<li>宣伝文を中立的な事実として転載しない</li>
</ul>
<h2>増殖の考え方</h2>
<p>新しい資料を取り込むときは、要約ページを1枚作るだけでなく、関連する人物・場所・出来事・概念のページを更新し、未作成の重要項目と次の問いを残します。</p>
</article>`;
fs.writeFileSync(path.join(dist, 'about.html'), layout({ title: '編集方針', body: aboutBody }));

fs.writeFileSync(path.join(dist, 'search.json'), JSON.stringify(pages.map((p) => ({
  slug: p.data.slug, title: p.data.title, summary: p.data.summary, tags: p.data.tags || [], municipalities: p.data.municipalities || []
})), null, 2));

console.log(`Built ${pages.length} wiki pages and ${sources.length} source cards into dist/`);
