"""Local multimodal retrieval web app for Project 4 (standard library only).

Run:  python -B web_app.py
Open: http://127.0.0.1:8000

Reuses the completed P4 CLIP encoder. Only NumPy + Pillow + standard library.
"""
import os
os.environ.setdefault('OPENBLAS_NUM_THREADS', '4')
os.environ.setdefault('OMP_NUM_THREADS', '4')

import io
import json
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, unquote, parse_qs

import numpy as np
from PIL import Image

from clip import CLIP

ROOT = Path(__file__).resolve().parent
WEB = ROOT / 'web'
DEMO = ROOT / 'demo_data'
IMAGES = DEMO / 'images'

print('Loading OpenCLIP weights and encoding the 10 demo images...', flush=True)
MODEL = CLIP()
with (DEMO / 'cases.json').open(encoding='utf-8') as f:
    GALLERY = json.load(f)['gallery']

# Pre-encode once at startup so every query is just a matrix multiply.
GALLERY_IMAGES = np.concatenate(
    [MODEL.encode_image(DEMO / row['image']) for row in GALLERY]
)
GALLERY_TEXTS = np.concatenate(
    [MODEL.encode_text(row['text']) for row in GALLERY]
)
print('Ready. Open http://127.0.0.1:8000', flush=True)


def gallery_meta():
    return [
        {
            'index': i,
            'article_id': row['article_id'],
            'image': '/images/' + Path(row['image']).name,
            'caption': row['caption'],
            'headline': row['headline'],
            'url': row['url'],
            'topic': row.get('topic', ''),
        }
        for i, row in enumerate(GALLERY)
    ]


def packs(scores, order, top_k=10):
    """Build result cards for the given ranking."""
    scores = np.asarray(scores).ravel()
    out = []
    for rank, idx in enumerate(order[:top_k], start=1):
        meta = gallery_meta()[int(idx)]
        meta['score'] = round(float(scores[int(idx)]), 6)
        meta['rank'] = rank
        out.append(meta)
    return out


def text_search(query, top_k=10):
    query = (query or '').strip()
    if not query:
        return {'error': 'empty query'}
    vec = MODEL.encode_text(query)
    scores = (GALLERY_IMAGES @ vec.T).ravel()
    order = MODEL.rank(scores)
    return {
        'kind': 'text-to-image',
        'query': query,
        'results': packs(scores, order, top_k),
    }


def image_search_bytes(raw, top_k=10):
    if not raw:
        return {'error': 'empty image'}
    try:
        with tempfile.NamedTemporaryFile(suffix='.jpg', delete=False) as tmp:
            tmp.write(raw)
            tmp_path = tmp.name
        try:
            vec = MODEL.encode_image(tmp_path)
        finally:
            os.unlink(tmp_path)
    except Exception as exc:
        return {'error': 'cannot decode image: %s' % exc}
    scores = (GALLERY_TEXTS @ vec.T).ravel()
    order = MODEL.rank(scores)
    return {
        'kind': 'image-to-text',
        'results': packs(scores, order, top_k),
    }


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass  # quiet server

    def _send(self, code, body, ctype):
        if isinstance(body, str):
            body = body.encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _json(self, obj, code=200):
        self._send(code, json.dumps(obj, ensure_ascii=False),
                   'application/json; charset=utf-8')

    def do_GET(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        if path in ('/', '/index.html'):
            return self._send(200, (WEB / 'index.html').read_text(encoding='utf-8'),
                              'text/html; charset=utf-8')
        if path == '/app.js':
            return self._send(200, (WEB / 'app.js').read_text(encoding='utf-8'),
                              'application/javascript; charset=utf-8')
        if path == '/style.css':
            return self._send(200, (WEB / 'style.css').read_text(encoding='utf-8'),
                              'text/css; charset=utf-8')
        if path == '/api/gallery':
            return self._json({'items': gallery_meta()})
        if path.startswith('/images/'):
            name = path[len('/images/'):]
            candidate = (IMAGES / name).resolve()
            try:
                candidate.relative_to(IMAGES.resolve())
            except ValueError:
                return self._send(403, 'forbidden', 'text/plain; charset=utf-8')
            if candidate.is_file():
                data = candidate.read_bytes()
                ctype = 'image/jpeg' if candidate.suffix.lower() in ('.jpg', '.jpeg') else 'image/png'
                return self._send(200, data, ctype)
            return self._send(404, 'not found', 'text/plain; charset=utf-8')
        if path == '/api/search':
            qs = parse_qs(parsed.query)
            q = qs.get('q', [''])[0]
            return self._json(text_search(q))
        return self._send(404, 'not found', 'text/plain; charset=utf-8')

    def do_POST(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        length = int(self.headers.get('Content-Length', 0))
        if path == '/api/search':
            content_type = self.headers.get('Content-Type', '')
            if 'multipart/form-data' in content_type:
                return self._json(self._parse_multipart(length, content_type))
            body = self.rfile.read(length).decode('utf-8')
            try:
                data = json.loads(body)
            except Exception:
                data = {}
            if 'image' in data:
                import base64
                raw = base64.b64decode(data['image'])
                return self._json(image_search_bytes(raw))
            return self._json(text_search(data.get('q', '')))
        if path == '/api/search/image':
            return self._json(self._parse_multipart(length, self.headers.get('Content-Type', '')))
        return self._send(404, 'not found', 'text/plain; charset=utf-8')

    def _parse_multipart(self, length, content_type):
        raw = self.rfile.read(length)
        marker = None
        for part in content_type.split(';'):
            part = part.strip()
            if part.startswith('boundary='):
                marker = part.split('=', 1)[1].strip('"')
                break
        if not marker:
            return {'error': 'no boundary'}
        delimiter = ('--' + marker).encode('utf-8')
        for chunk in raw.split(delimiter):
            if b'Content-Disposition' in chunk and b'\r\n\r\n' in chunk:
                head, _, data = chunk.partition(b'\r\n\r\n')
                if b'filename=' in head:
                    image_bytes = data.rstrip(b'\r\n')
                    return image_search_bytes(image_bytes)
        return {'error': 'no image part'}


if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1', 8000), Handler)
    print('Serving on http://127.0.0.1:8000 (Ctrl+C to stop)', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\nStopped.', flush=True)
