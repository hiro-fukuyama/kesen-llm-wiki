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
  html = html.replace(/!\[([^\]]*)\]\((https?:[^)\s]+)\)/g, '<figure><img src="$2" alt="$1" loading="lazy" style="max-width:100%;border-radius:8px"><figcaption>$1</figcaption></figure>');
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
    <a href="${prefix}categories.html">カテゴリー</a>
    <a href="${prefix}map.html">マップ</a>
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
  ${page.data.image ? `<figure><img src="${escapeHtml(page.data.image)}" alt="${escapeHtml(page.data.image_caption || page.data.title)}" style="max-width:100%;border-radius:12px"><figcaption>${escapeHtml(page.data.image_caption || '')}${page.data.image_credit ? `（${escapeHtml(page.data.image_credit)}）` : ''}</figcaption></figure>` : ''}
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
const cards = sortedPages.map((p) => `<a class="card" href="wiki/${p.data.slug}.html" data-search="${escapeHtml(`${p.data.title} ${p.data.summary} ${(p.data.tags || []).join(' ')} ${(p.data.municipalities || []).join(' ')} ${p.body.replace(/[#>*`\[\]()]/g, ' ')}`.toLowerCase())}">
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
  nodes: pages.map((p) => ({ id: p.data.slug, title: p.data.title, type: p.data.type, municipalities: p.data.municipalities || [], tags: p.data.tags || [] })),
  edges: pages.flatMap((p) => extractWikiLinks(p.body).filter((l) => pageBySlug.has(l.slug)).map((l) => ({ from: p.data.slug, to: l.slug })))
};
fs.writeFileSync(path.join(dist, 'graph.json'), JSON.stringify(graph, null, 2));
const graphBody = `<section><h1>ページのつながり</h1>
<p>ノードをクリックすると、つながっているページが光ります。ドラッグで移動、ホイールで拡大縮小、ダブルクリックでページを開きます。色は自治体（青=大船渡市、緑=住田町、橙=陸前高田市、紫=複数）です。</p>
<p><input id="gsearch" type="search" placeholder="ページ名で探す" style="padding:.5em;width:min(320px,90%)"> <button id="greset">全体表示に戻す</button> <span id="ginfo"></span></p>
<canvas id="graph" style="width:100%;height:70vh;border:1px solid #ccc;border-radius:8px;touch-action:none;background:#fafafa"></canvas>
<div id="gdetail" class="panel" style="margin-top:1em">ノードを選ぶと、ここに関連ページが表示されます。</div>
</section>
<script>
const G=${JSON.stringify(graph)};
const cv=document.getElementById('graph'),ctx=cv.getContext('2d');
let W,H,scale=1,ox=0,oy=0,selected=null,hover=null,dragNode=null,panning=null,alpha=1;
const nodes=G.nodes.map((n,i)=>({...n,x:Math.cos(i*2.4)*(120+ (i%7)*40),y:Math.sin(i*2.4)*(120+(i%5)*40),vx:0,vy:0,deg:0}));
const byId={};nodes.forEach(n=>byId[n.id]=n);
const edges=G.edges.filter(e=>byId[e.from]&&byId[e.to]&&e.from!==e.to);
edges.forEach(e=>{byId[e.from].deg++;byId[e.to].deg++});
const adj={};nodes.forEach(n=>adj[n.id]=new Set());
edges.forEach(e=>{adj[e.from].add(e.to);adj[e.to].add(e.from)});
function color(n){const m=n.municipalities;if(m.length>1)return '#8e6cc8';if(m.includes('大船渡市'))return '#2b6cb0';if(m.includes('住田町'))return '#2f855a';if(m.includes('陸前高田市'))return '#dd6b20';return '#718096'}
function resize(){const r=cv.getBoundingClientRect(),d=devicePixelRatio||1;W=r.width;H=r.height;cv.width=W*d;cv.height=H*d;ctx.setTransform(d,0,0,d,0,0)}
addEventListener('resize',resize);resize();
function tick(){
 for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){const a=nodes[i],b=nodes[j];let dx=a.x-b.x,dy=a.y-b.y,d2=dx*dx+dy*dy+1,d=Math.sqrt(d2),f=1400/d2;a.vx+=dx/d*f;a.vy+=dy/d*f;b.vx-=dx/d*f;b.vy-=dy/d*f}
 edges.forEach(e=>{const a=byId[e.from],b=byId[e.to];let dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1,f=(d-130)*0.008;a.vx+=dx/d*f*10;a.vy+=dy/d*f*10;b.vx-=dx/d*f*10;b.vy-=dy/d*f*10});
 nodes.forEach(n=>{if(n===dragNode)return;n.vx+=-n.x*0.0015;n.vy+=-n.y*0.0015;n.x+=n.vx*alpha;n.y+=n.vy*alpha;n.vx*=0.7;n.vy*=0.7});alpha*=0.985;if(alpha<0.02)alpha=0;
 draw();requestAnimationFrame(tick);
}
function draw(){
 ctx.clearRect(0,0,W,H);ctx.save();ctx.translate(W/2+ox,H/2+oy);ctx.scale(scale,scale);
 const nb=selected?adj[selected]:null;
 edges.forEach(e=>{const a=byId[e.from],b=byId[e.to];const hot=selected&&(e.from===selected||e.to===selected);
  ctx.strokeStyle=hot?'#d53f8c':(selected?'rgba(0,0,0,0.05)':'rgba(0,0,0,0.18)');ctx.lineWidth=hot?2.2/scale:1/scale;
  ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke()});
 nodes.forEach(n=>{const r=5+Math.min(10,n.deg*1.2);const dim=selected&&n.id!==selected&&!nb.has(n.id);
  ctx.globalAlpha=dim?0.25:1;ctx.fillStyle=color(n);ctx.beginPath();ctx.arc(n.x,n.y,r,0,7);ctx.fill();
  if(n.id===selected||n===hover){ctx.strokeStyle='#d53f8c';ctx.lineWidth=2.5/scale;ctx.stroke()}
  if(scale>0.55||n.id===selected||(nb&&nb.has(n.id))||n.deg>=6){ctx.fillStyle='#1a202c';ctx.font=(11/scale)+'px sans-serif';ctx.textAlign='center';ctx.fillText(n.title,n.x,n.y-r-3/scale)}
  ctx.globalAlpha=1});
 ctx.restore();
}
function pick(ev){const r=cv.getBoundingClientRect(),mx=(ev.clientX-r.left-W/2-ox)/scale,my=(ev.clientY-r.top-H/2-oy)/scale;
 let best=null,bd=1e9;nodes.forEach(n=>{const d=Math.hypot(n.x-mx,n.y-my);if(d<bd){bd=d;best=n}});return bd<22/scale?best:null}
function select(n){selected=n?n.id:null;const d=document.getElementById('gdetail');
 if(!n){d.textContent='ノードを選ぶと、ここに関連ページが表示されます。';return}
 const rel=[...adj[n.id]].map(id=>byId[id]);
 d.innerHTML='<h2><a href="wiki/'+n.id+'.html">'+n.title+'</a></h2><p>'+(n.municipalities.join('・')||'')+' ／ '+(n.tags.join('、')||'')+'</p><p>つながっているページ（'+rel.length+'件）：'+rel.map(m=>'<a href="wiki/'+m.id+'.html">'+m.title+'</a>').join(' ／ ')+'</p>';
 document.getElementById('ginfo').textContent=n.title+'：接続 '+rel.length+'件';}
cv.addEventListener('pointerdown',ev=>{const n=pick(ev);if(n){dragNode=n;select(n);alpha=Math.max(alpha,0.3)}else panning={x:ev.clientX-ox,y:ev.clientY-oy};cv.setPointerCapture(ev.pointerId)});
cv.addEventListener('pointermove',ev=>{if(dragNode){const r=cv.getBoundingClientRect();dragNode.x=(ev.clientX-r.left-W/2-ox)/scale;dragNode.y=(ev.clientY-r.top-H/2-oy)/scale;dragNode.vx=dragNode.vy=0}
 else if(panning){ox=ev.clientX-panning.x;oy=ev.clientY-panning.y}else hover=pick(ev)});
cv.addEventListener('pointerup',()=>{dragNode=null;panning=null});
cv.addEventListener('dblclick',ev=>{const n=pick(ev);if(n)location.href='wiki/'+n.id+'.html'});
cv.addEventListener('wheel',ev=>{ev.preventDefault();scale=Math.min(3,Math.max(0.25,scale*(ev.deltaY<0?1.12:0.89)))},{passive:false});
document.getElementById('greset').onclick=()=>{scale=1;ox=oy=0;select(null)};
document.getElementById('gsearch').addEventListener('input',ev=>{const q=ev.target.value.trim();if(!q)return;const n=nodes.find(n=>n.title.includes(q));if(n){select(n);ox=-n.x*scale;oy=-n.y*scale}});
tick();
</script>`;
fs.writeFileSync(path.join(dist, 'graph.html'), layout({ title: 'ページのつながり', body: graphBody }));

// Overview map: schematic geographic placement (approximate coordinates)
const coords = {
  'kesen-region':[39.08,141.62],'ofunato-city':[39.08,141.71],'sumita-town':[39.14,141.57],'rikuzentakata-city':[39.01,141.63],
  'kesen-river':[39.07,141.60],'kesen-gold':[39.10,141.64],'kesen-carpenters':[39.03,141.61],'folk-performing-arts':[39.08,141.66],
  'yoshihama-suneka':[39.13,141.82],'shimoza-daimyo-gyoretsu':[39.18,141.55],'kenka-tanabata':[39.01,141.65],
  'nemisaki-ladder-tiger-dance':[38.99,141.70],'sumita-museum':[39.14,141.56],'sato-reiho':[39.15,141.58],
  'rikuzentakata-fishing-tools':[39.00,141.62],'ofunato-port':[39.07,141.72],'great-east-japan-earthquake-kesen':[39.04,141.68],
  'ofunato-forest-fire-2025':[39.06,141.76],'topic-suneka-2027':[39.12,141.80],'topic-sumita-voting-2026':[39.13,141.54],
  'topic-kesen-minpaku-2026':[39.05,141.64],'sakari-gonen-matsuri':[39.08,141.72],'nagahama-shika-odori':[39.05,141.74],
  'kakinaisawa-shika-odori':[39.16,141.52],'goyo-nenbutsu-kenmai':[39.22,141.50],'tamayama-gold-mine':[39.03,141.58],
  'imaizumiyama-gold-mine':[39.15,141.78],'nojiri-gold-mine':[39.13,141.55],'kuriki-ironworks':[39.20,141.45],
  'taneyamagahara':[39.24,141.42],'takata-matsubara':[39.00,141.66],'yonesaki-apple':[39.02,141.68],
  'takata-no-yume':[38.99,141.60],'kamome-no-tamago':[39.09,141.70],'chile-tsunami-1960':[39.06,141.73]
};
const muniColor = (p) => (p.data.municipalities||[]).includes('住田町') && (p.data.municipalities||[]).length===1 ? '#2e7d32'
  : (p.data.municipalities||[]).includes('陸前高田市') && (p.data.municipalities||[]).length===1 ? '#b26a00'
  : (p.data.municipalities||[]).includes('大船渡市') && (p.data.municipalities||[]).length===1 ? '#1565c0' : '#6a4c93';
const proj = ([lat,lon]) => [((lon-141.35)/(141.90-141.35)*920+40).toFixed(1), ((39.30-lat)/(39.30-38.92)*560+30).toFixed(1)];
const centers = {'大船渡市':[39.08,141.71],'住田町':[39.14,141.57],'陸前高田市':[39.01,141.63]};
const coordOf = (p, i) => {
  if (p.data.lat && p.data.lng) return [Number(p.data.lat), Number(p.data.lng)];
  if (coords[p.data.slug]) return coords[p.data.slug];
  const c = centers[(p.data.municipalities||[])[0]] || [39.08,141.62];
  return [c[0] + ((i % 5) - 2) * 0.008, c[1] + ((Math.floor(i / 5) % 5) - 2) * 0.01];
};
const mapPoints = pages.map((p,i)=>{
  const [x,y]=proj(coordOf(p,i));
  return `<a href="wiki/${p.data.slug}.html"><circle cx="${x}" cy="${y}" r="7" fill="${muniColor(p)}" stroke="#fff" stroke-width="2"><title>${escapeHtml(p.data.title)}</title></circle><text x="${Number(x)+10}" y="${Number(y)+4}" font-size="12" fill="#222">${escapeHtml(p.data.title)}</text></a>`;
}).join('');
const byMuni = {};
for (const p of pages) for (const m of (p.data.municipalities||['未分類'])) (byMuni[m] ||= []).push(p);
const byType = {};
for (const p of pages) (byType[p.data.type||'未分類'] ||= []).push(p);
const mapBody = `<section><h1>気仙LLM-WIKI マップ</h1>
<p>登録ページ${pages.length}件と原資料${sources.length}件を俯瞰する模式図です。位置はおおよその目安で、点をクリックするとページへ移動します。KML（Googleマイマップ取込用）は<a href="kesen-llm-wiki-map.kml">こちら</a>、Googleマイマップ版は<a href="https://www.google.com/maps/d/u/0/viewer?mid=1P6KZqAKlhTRm4zcdmEUybXZrxVJDz_0" target="_blank" rel="noopener noreferrer">こちら</a>です。</p>
<p><span style="color:#1565c0">●</span> 大船渡市　<span style="color:#2e7d32">●</span> 住田町　<span style="color:#b26a00">●</span> 陸前高田市　<span style="color:#6a4c93">●</span> 複数市町・全域</p>
<svg viewBox="0 0 1000 620" style="width:100%;height:auto;background:linear-gradient(90deg,#eef6ee 0 62%,#e3f2fd 62% 100%);border:1px solid #ccc;border-radius:12px" role="img" aria-label="気仙地域の模式地図">
<text x="880" y="320" font-size="20" fill="#1565c0">太平洋</text>
<text x="120" y="60" font-size="16" fill="#555">住田町・種山ヶ原方面</text>
<text x="560" y="120" font-size="16" fill="#555">大船渡市・三陸町方面</text>
<text x="480" y="560" font-size="16" fill="#555">陸前高田市・広田湾方面</text>
${mapPoints}</svg>
<h2>市町別</h2>
${Object.entries(byMuni).map(([m,ps])=>`<div class="panel"><h3>${escapeHtml(m)}（${ps.length}件）</h3><p>${ps.map(p=>`<a href="wiki/${p.data.slug}.html">${escapeHtml(p.data.title)}</a>`).join(' ／ ')}</p></div>`).join('')}
<h2>種別</h2>
${Object.entries(byType).map(([t,ps])=>`<div class="panel"><h3>${escapeHtml(t)}（${ps.length}件）</h3><p>${ps.map(p=>`<a href="wiki/${p.data.slug}.html">${escapeHtml(p.data.title)}</a>`).join(' ／ ')}</p></div>`).join('')}
</section>`;
fs.writeFileSync(path.join(dist, 'map.html'), layout({ title: 'マップ', body: mapBody }));
const kmlLayers = {'大船渡市':[],'住田町':[],'陸前高田市':[],'全域・複数市町':[]};
pages.forEach((p,i)=>{
  const [lat,lon]=coordOf(p,i);
  const munis=p.data.municipalities||[];
  const layer = munis.length===1 && kmlLayers[munis[0]] ? munis[0] : '全域・複数市町';
  kmlLayers[layer].push(`<Placemark><name>${escapeHtml(p.data.title)}</name><description>${escapeHtml(p.data.summary||'')}\nhttps://hiro-fukuyama.github.io/kesen-llm-wiki/wiki/${p.data.slug}.html</description><Point><coordinates>${lon},${lat},0</coordinates></Point></Placemark>`);
});
const kml = `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>気仙LLM-WIKI マップ</name>${Object.entries(kmlLayers).map(([n,items])=>`<Folder><name>${n}</name>${items.join('')}</Folder>`).join('')}</Document></kml>`;
fs.writeFileSync(path.join(dist, 'kesen-llm-wiki-map.kml'), kml);


const byTag = {};
for (const p of pages) for (const t of (p.data.tags || [])) (byTag[t] ||= []).push(p);
const catOrder = ['技術','歴史','文化','芸能','祭り','復興','災害','産業','地理'];
const catNames = [...new Set([...catOrder.filter(c=>byTag[c]), ...Object.keys(byTag).sort()])];
const categoriesBody = `<section><h1>カテゴリー</h1><p>タグごとにページを俯瞰できます。「技術」は気仙大工、製鉄、金山、港湾・防波堤、漁具、スポーツ施設など、地域の技と仕組みに関するページです。</p>
${catNames.map(c=>`<div class="panel" id="${escapeHtml(c)}"><h2>${escapeHtml(c)}（${byTag[c].length}件）</h2><p>${byTag[c].map(p=>`<a href="wiki/${p.data.slug}.html">${escapeHtml(p.data.title)}</a>`).join(' ／ ')}</p></div>`).join('')}
</section>`;
fs.writeFileSync(path.join(dist, 'categories.html'), layout({ title: 'カテゴリー', body: categoriesBody }));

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
