'use strict';

let mode = 'text';
let gallery = [];

const $ = (id) => document.getElementById(id);

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function setMode(next) {
  mode = next;
  document.querySelectorAll('.tab').forEach((b) =>
    b.classList.toggle('active', b.dataset.mode === next));
  $('text-panel').classList.toggle('hidden', next !== 'text');
  $('image-panel').classList.toggle('hidden', next !== 'image');
  $('status').innerHTML = '';
  $('results').innerHTML = '';
}

document.querySelectorAll('.tab').forEach((b) =>
  b.addEventListener('click', () => setMode(b.dataset.mode)));

function setStatus(text, kind) {
  $('status').innerHTML = text
    ? '<div class="status-' + (kind || 'info') + '">' + esc(text) + '</div>'
    : '';
}

function scoreBar(score) {
  // Cosine scores here are small positive values; normalize relative to top.
  return Math.max(0, Math.min(100, (score + 0.02) / 0.72 * 100));
}

function renderResults(data) {
  const box = $('results');
  if (data.error) {
    setStatus('出错了：' + data.error, 'error');
    return;
  }
  const rs = data.results || [];
  const kindLabel = data.kind === 'text-to-image'
    ? '文字 → 图片' : '图片 → 文字';
  let html = '<div class="result-head"><h2>检索结果</h2>' +
    '<span class="badge">' + kindLabel + ' · ' + rs.length + ' 条</span></div>';
  html += '<div class="cards">';
  rs.forEach((r) => {
    const pct = scoreBar(r.score);
    if (data.kind === 'text-to-image') {
      html += '<article class="card">' +
        '<div class="rank">#' + r.rank + '</div>' +
        '<a href="' + esc(r.url) + '" target="_blank" rel="noopener">' +
        '<img src="' + esc(r.image) + '" alt="' + esc(r.headline) + '"></a>' +
        '<div class="card-body">' +
        '<div class="score-row"><span>匹配分</span><b>' + r.score.toFixed(4) + '</b></div>' +
        '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
        '<h3><a href="' + esc(r.url) + '" target="_blank" rel="noopener">' +
        esc(r.headline) + '</a></h3>' +
        '<p class="caption">' + esc(r.caption) + '</p>' +
        '<div class="topic">' + esc(r.topic) + '</div>' +
        '</div></article>';
    } else {
      html += '<article class="card text-card">' +
        '<div class="rank">#' + r.rank + '</div>' +
        '<img src="' + esc(r.image) + '" alt="matched image">' +
        '<div class="card-body">' +
        '<div class="score-row"><span>匹配分</span><b>' + r.score.toFixed(4) + '</b></div>' +
        '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
        '<h3>' + esc(r.headline) + '</h3>' +
        '<p class="caption">' + esc(r.caption) + '</p>' +
        '</div></article>';
    }
  });
  html += '</div>';
  box.innerHTML = html;
}

async function textQuery(q) {
  q = (q || '').trim();
  if (!q) { setStatus('请输入搜索文字', 'error'); return; }
  setStatus('正在检索「' + q + '」…', 'info');
  try {
    const resp = await fetch('/api/search?q=' + encodeURIComponent(q));
    const data = await resp.json();
    setStatus('');
    renderResults(data);
  } catch (e) {
    setStatus('请求失败：' + e.message, 'error');
  }
}

$('search-btn').addEventListener('click', () => textQuery($('q').value));
$('q').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') textQuery($('q').value);
});

document.querySelectorAll('.chip').forEach((b) =>
  b.addEventListener('click', () => {
    setMode('text');
    $('q').value = b.textContent;
    textQuery(b.textContent);
  }));

const drop = $('drop');
const fileInput = $('file');
drop.addEventListener('click', () => fileInput.click());
['dragenter', 'dragover'].forEach((ev) =>
  drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('drag'); }));
['dragleave', 'drop'].forEach((ev) =>
  drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('drag'); }));

async function imageQuery(file) {
  if (!file) return;
  setStatus('正在分析图片「' + file.name + '」…', 'info');
  $('results').innerHTML = '';
  const reader = new FileReader();
  reader.onload = async () => {
    const b64 = String(reader.result).split(',')[1];
    try {
      const resp = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: b64 })
      });
      const data = await resp.json();
      setStatus('');
      $('preview').innerHTML =
        '<div class="preview-label">查询图片</div>' +
        '<img src="' + reader.result + '" alt="query">';
      $('preview').classList.remove('hidden');
      renderResults(data);
    } catch (e) {
      setStatus('请求失败：' + e.message, 'error');
    }
  };
  reader.readAsDataURL(file);
}

fileInput.addEventListener('change', () => imageQuery(fileInput.files[0]));
drop.addEventListener('drop', (e) => {
  if (e.dataTransfer.files.length) imageQuery(e.dataTransfer.files[0]);
});

async function loadGallery() {
  try {
    const resp = await fetch('/api/gallery');
    const data = await resp.json();
    gallery = data.items || [];
    const g = $('gallery');
    g.innerHTML = gallery.map((it) =>
      '<div class="thumb" data-idx="' + it.index + '" title="' + esc(it.headline) + '">' +
      '<img src="' + esc(it.image) + '" alt="' + esc(it.headline) + '">' +
      '<span>' + esc(it.headline) + '</span></div>').join('');
    g.querySelectorAll('.thumb').forEach((el) =>
      el.addEventListener('click', () => {
        const item = gallery[Number(el.dataset.idx)];
        setMode('image');
        setStatus('正在用图库图片检索相似文字…', 'info');
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = img.width; canvas.height = img.height;
          canvas.getContext('2d').drawImage(img, 0, 0);
          const b64 = canvas.toDataURL('image/jpeg').split(',')[1];
          fetch('/api/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ image: b64 })
          }).then((r) => r.json()).then((data) => {
            setStatus('');
            $('preview').innerHTML =
              '<div class="preview-label">查询图片</div>' +
              '<img src="' + esc(item.image) + '" alt="query">';
            $('preview').classList.remove('hidden');
            renderResults(data);
          });
        };
        img.src = item.image;
      }));
  } catch (e) {
    // gallery is optional
  }
}

loadGallery();
