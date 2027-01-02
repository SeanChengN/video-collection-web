"""Bounded, same-origin delivery of RSS pictures. Never accept a client-supplied URL."""
from collections import OrderedDict
import hashlib
import io
import ipaddress
import json
import socket
import threading
from time import monotonic
from urllib.parse import urlsplit

from flask import Response
from PIL import Image, ImageOps
import urllib3

from .database import build_db_config, get_db_connection
from .feed_pictures import image_url, MAX_IMAGES

_CACHE_BYTES = 64 * 1024 * 1024
_SOURCE_BYTES = 8 * 1024 * 1024
_DIMENSIONS = {'thumb': 300, 'view': 2200}
_cache = OrderedDict()
_cache_size = 0
_pending = set()
_lock = threading.Lock()


def _pictures(raw):
    if not raw:
        return [], ''
    try:
        urls = json.loads(raw)
    except ValueError:
        return [], ''
    if not isinstance(urls, list) or not urls or len(urls) > MAX_IMAGES:
        return [], ''
    return urls, hashlib.sha256(raw.encode()).hexdigest()[:24]


def attach_pictures(cur, posts):
    if not posts:
        return
    by_id = {p['id']: p for p in posts}
    marks = ','.join(['%s'] * len(posts))
    cur.execute(f'SELECT id,image_urls FROM feed_posts WHERE id IN ({marks})', tuple(by_id))
    for pid, raw in cur:
        urls, version = _pictures(raw)
        by_id[pid].update(image_count=len(urls), image_version=version)
    titles = {p['matched_titles'][0] for p in posts if p['collection'] == 'collected'}
    if not titles:
        return
    marks = ','.join(['%s'] * len(titles))
    cur.execute(f"""SELECT m.title, i.filename FROM movies m
                    JOIN movie_images i ON i.movie_title=m.title
                    WHERE m.title IN ({marks}) ORDER BY m.title,i.sort_order,i.filename""", tuple(titles))
    albums = {}
    for title, filename in cur:
        albums.setdefault(title, []).append(filename)
    for post in posts:
        if post['collection'] == 'collected':
            images = albums.get(post['matched_titles'][0], [])
            post['collection_images'] = images
            post['cover'] = images[0] if images else None


def _public_address(host):
    addresses = []
    for result in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM):
        ip = ipaddress.ip_address(result[4][0])
        if (not ip.is_global or ip.is_multicast or ip.is_reserved or ip.is_loopback
                or ip.is_link_local or getattr(ip, 'ipv4_mapped', None) or '%' in str(ip)):
            raise ValueError('Not a public image host')
        addresses.append(ip)
    if not addresses:
        raise ValueError('Missing image address')
    return str(next((ip for ip in addresses if ip.version == 4), addresses[0]))


class _DirectAllowed(Exception):
    """Only for an already validated public host that refused or timed out."""


def _download(url):
    deadline = monotonic() + 10
    visited = set()
    for _ in range(4):
        if not url or url in visited or monotonic() >= deadline:
            break
        visited.add(url)
        parsed = urlsplit(url)
        host = parsed.hostname.encode('idna').decode('ascii')
        address = _public_address(host)
        path = (parsed.path or '/') + ('?' + parsed.query if parsed.query else '')
        pool = urllib3.HTTPSConnectionPool(address, port=443, server_hostname=host, assert_hostname=host,
                                           cert_reqs='CERT_REQUIRED', timeout=urllib3.Timeout(
                                               total=max(.1, deadline-monotonic()), connect=3, read=4))
        try:
            with pool, pool.urlopen('GET', path, headers={'Host': host, 'Accept': 'image/*',
                                    'Accept-Encoding': 'identity'}, redirect=False, retries=False,
                                    preload_content=False) as response:
                if response.status in (301, 302, 303, 307, 308):
                    url = image_url(response.headers.get('Location'), url)
                    continue
                if response.status == 403:
                    raise _DirectAllowed(url)
                if (response.status != 200 or response.headers.get('Content-Encoding', 'identity') != 'identity'
                        or int(response.headers.get('Content-Length', 0)) > _SOURCE_BYTES):
                    raise ValueError('Invalid image response')
                body = bytearray()
                for chunk in response.stream(65536, decode_content=False):
                    if len(body) + len(chunk) > _SOURCE_BYTES or monotonic() > deadline:
                        raise ValueError('Image exceeds limits')
                    body.extend(chunk)
                return bytes(body)
        except (urllib3.exceptions.ReadTimeoutError, urllib3.exceptions.ConnectTimeoutError, TimeoutError):
            raise _DirectAllowed(url) from None
    raise ValueError('Invalid image redirect or deadline exceeded')


def _resize(body, size):
    with Image.open(io.BytesIO(body), formats=['JPEG', 'PNG', 'GIF', 'WEBP']) as image:
        if image.width * image.height > 20_000_000 or min(image.size) <= 2:
            raise ValueError('Invalid image dimensions')
        image.thumbnail((size, size))
        out = io.BytesIO()
        ImageOps.exif_transpose(image).convert('RGB').save(out, format='JPEG', quality=85)
        return out.getvalue()


def _result(body, direct=None):
    if direct:
        return Response(json.dumps({'direct': direct}), status=502, mimetype='application/json',
                        headers={'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'})
    if not body:
        return Response(status=404, headers={'Cache-Control': 'no-store'})
    return Response(body, mimetype='image/jpeg', headers={
        'Cache-Control': 'private, max-age=600', 'X-Content-Type-Options': 'nosniff'})


def _serve(url, variant):
    global _cache_size
    key = (hashlib.sha256(url.encode()).digest(), variant)
    with _lock:
        if key in _cache:
            expires, body, direct = _cache.pop(key)
            if expires > monotonic():
                _cache[key] = expires, body, direct
                return _result(body, direct)
            _cache_size -= len(body)
        # Do not tie up remaining application threads waiting for another download.
        if key in _pending or len(_pending) >= 2:
            return Response(status=503, headers={'Retry-After': '1', 'Cache-Control': 'no-store'})
        _pending.add(key)
    direct = None
    try:
        try:
            body = _resize(_download(url), _DIMENSIONS[variant])
        except _DirectAllowed as exc:
            body, direct = b'', exc.args[0]
        except (ValueError, OSError, urllib3.exceptions.HTTPError, Image.DecompressionBombError,
                SyntaxError, OverflowError):
            body = b''
        if variant == 'thumb' or not body:
            with _lock:
                _cache[key] = monotonic() + (86400 if body else 60), body, direct
                _cache_size += len(body)
                while _cache_size > _CACHE_BYTES or len(_cache) > 4096:
                    _cache_size -= len(_cache.popitem(last=False)[1][1])
        return _result(body, direct)
    finally:
        with _lock:
            _pending.discard(key)


def serve_picture(post_id, version, index, variant):
    if not 0 < post_id < 2**63 or variant not in _DIMENSIONS or not 0 <= index < MAX_IMAGES:
        return _result(None)
    with get_db_connection(build_db_config()) as conn:
        cur = conn.cursor()
        cur.execute('SELECT image_urls FROM feed_posts WHERE id=%s', (post_id,))
        row = cur.fetchone()
    urls, actual = _pictures(row[0] if row else None)
    if version != actual or index >= len(urls):
        return _result(None)
    url = image_url(urls[index])
    return _serve(url, variant) if url else _result(None)
