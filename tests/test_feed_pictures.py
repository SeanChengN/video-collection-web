"""Offline tests for subscription pictures and gap acknowledgement."""
from collections import OrderedDict
from contextlib import contextmanager
from io import BytesIO
from unittest.mock import MagicMock

from PIL import Image
import pytest

import app
from video_collection import feed_collector as feeds, feed_image_proxy as proxy
from video_collection.feed_pictures import image_url


def test_rss_collects_only_ordered_post_images():
    raw = b"""<rss xmlns:media="http://search.yahoo.com/mrss/"
        xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>
        <image><url>https://example.org/channel.png</url></image>
        <item><title>ABC-001</title><link>https://example.org/post</link>
        <description><![CDATA[<img src="/a.jpg"><img src="/pixel.gif" width="1">
        <img data-src="//img.example.org/b.jpg" src="about:blank">
        <img src="https://[bad"><img src="javascript:void(0)">]]></description>
        <media:content medium="image" url="https://example.org/a.jpg#dup"/>
        <media:thumbnail url="https://example.org/c.jpg"/>
        <enclosure type="video/mp4" url="https://example.org/trailer.mp4"/>
        <enclosure type="image/jpeg" url="https://example.org/d.jpg"/>
        <content:encoded><![CDATA[<img src="/e.jpg">]]></content:encoded>
        </item></channel></rss>"""
    post, = feeds.parse_feed(raw)
    assert post['images'] == ['https://example.org/a.jpg', 'https://img.example.org/b.jpg',
                              'https://example.org/c.jpg', 'https://example.org/d.jpg',
                              'https://example.org/e.jpg']


@pytest.mark.parametrize('url', ['http://example.org/1.jpg', 'file:///x', 'data:image/png,abc',
                                 'https://user@example.org/x', 'https://example.org:8888/x'])
def test_invalid_image_url(url):
    assert image_url(url) is None


def test_private_resolution_blocked_even_for_allowed_feed(monkeypatch):
    monkeypatch.setenv('RSS_ALLOWED_HOSTS', 'example.org')
    monkeypatch.setattr(proxy.socket, 'getaddrinfo', lambda *a, **k: [
        (None, None, None, None, (ip, 443)) for ip in ['8.8.8.8', '127.0.0.1']])
    with pytest.raises(ValueError):
        proxy._public_address('example.org')


def test_download_pins_address_and_rejects_redirects_and_large_images(monkeypatch):
    pool = MagicMock()
    response = pool.return_value.urlopen.return_value.__enter__.return_value
    monkeypatch.setattr(proxy.urllib3, 'HTTPSConnectionPool', pool)
    monkeypatch.setattr(proxy, '_public_address', lambda host: '8.8.8.8')
    response.status = 200
    response.headers = {}
    response.stream.return_value = [b'image']
    assert proxy._download('https://example.org/a') == b'image'
    assert pool.call_args.args == ('8.8.8.8',)
    assert pool.call_args.kwargs['assert_hostname'] == 'example.org'
    assert not pool.return_value.urlopen.call_args.kwargs['redirect']
    response.status = 302
    with pytest.raises(ValueError):
        proxy._download('https://example.org/a')
    response.status = 200
    monkeypatch.setattr(proxy, '_SOURCE_BYTES', 3)
    with pytest.raises(ValueError):
        proxy._download('https://example.org/a')


def test_redirect_revalidates_host_and_keeps_original_limits(monkeypatch):
    pool = MagicMock()
    responses = pool.return_value.urlopen.return_value
    responses.__enter__.side_effect = [
        MagicMock(status=302, headers={'Location': '/next'}),
        MagicMock(status=307, headers={'Location': 'https://cdn.example.org/end'}),
        MagicMock(status=200, headers={}, stream=MagicMock(return_value=[b'photo']))]
    resolve = MagicMock(return_value='8.8.8.8')
    monkeypatch.setattr(proxy, '_public_address', resolve)
    monkeypatch.setattr(proxy.urllib3, 'HTTPSConnectionPool', pool)
    assert proxy._download('https://example.org/start') == b'photo'
    assert [call.args[0] for call in resolve.call_args_list] == [
        'example.org', 'example.org', 'cdn.example.org']
    assert pool.call_args.kwargs['assert_hostname'] == 'cdn.example.org'


@pytest.mark.parametrize('location', ['http://example.org/b', 'https://127.0.0.1/b',
                                      '/loop', 'https://user@example.org/b'])
def test_unsafe_or_looping_redirect_never_allows_direct(monkeypatch, location):
    pool = MagicMock()
    response = pool.return_value.urlopen.return_value.__enter__.return_value
    response.status, response.headers = 302, {'Location': location}
    monkeypatch.setattr(proxy.urllib3, 'HTTPSConnectionPool', pool)
    monkeypatch.setattr(proxy.socket, 'getaddrinfo', lambda host, *a, **k: [
        (None, None, None, None, ('8.8.8.8' if host == 'example.org' else '127.0.0.1', 443))])
    with pytest.raises(ValueError):
        proxy._download('https://example.org/loop')
    assert pool.call_count == 1


@pytest.mark.parametrize('timeout', [False, True])
def test_only_verified_host_can_offer_direct_on_timeout_or_denial(monkeypatch, timeout):
    monkeypatch.setattr(proxy, '_cache', OrderedDict())
    monkeypatch.setattr(proxy, '_cache_size', 0)
    monkeypatch.setattr(proxy.feed_hosts, 'trusted', lambda host: False)
    pool = MagicMock()
    call = pool.return_value.urlopen
    if timeout:
        call.side_effect = TimeoutError()
    else:
        call.return_value.__enter__.return_value.status = 403
    monkeypatch.setattr(proxy.urllib3, 'HTTPSConnectionPool', pool)
    monkeypatch.setattr(proxy, '_public_address', lambda host: '8.8.8.8')
    for _ in range(2):
        result = proxy._serve('https://example.org/photo', 'thumb')
        assert result.status_code == 502 and result.get_json() == {'direct': 'https://example.org/photo'}
        assert result.cache_control.no_store
        assert result.headers['X-Feed-Reason'] == ('timeout' if timeout else 'forbidden')
    assert call.call_count == 1
    monkeypatch.setattr(proxy, '_public_address', MagicMock(side_effect=ValueError()))
    assert proxy._serve('https://blocked.example.org/p', 'thumb').status_code == 404


def test_cached_thumbnails_and_limits(monkeypatch):
    monkeypatch.setattr(proxy, '_cache', OrderedDict())
    monkeypatch.setattr(proxy, '_cache_size', 0)
    clock = [0]
    monkeypatch.setattr(proxy, 'monotonic', lambda: clock[0])
    image = BytesIO()
    Image.new('RGB', (600, 400)).save(image, format='PNG')
    download = MagicMock(return_value=image.getvalue())
    monkeypatch.setattr(proxy, '_download', download)
    url = 'https://example.org/a'
    first = proxy._serve(url, 'thumb')
    assert Image.open(BytesIO(first.data)).size == (300, 200)
    assert proxy._serve(url, 'thumb').data == first.data
    assert download.call_count == 1
    clock[0] = 86401
    assert proxy._serve(url, 'thumb').status_code == 200
    assert download.call_count == 2
    monkeypatch.setattr(proxy, '_CACHE_BYTES', len(first.data))
    proxy._serve(url + '2', 'thumb')
    assert len(proxy._cache) == 1 and proxy._cache_size == len(first.data)
    download.return_value = b'<html>invalid</html>'
    for _ in range(2):
        result = proxy._serve(url + '3', 'thumb')
        assert result.status_code == 404 and result.headers['X-Feed-Reason'] == 'decode'
    assert download.call_count == 4
    monkeypatch.setattr(proxy, '_pending', {'a', 'b'})
    result = proxy._serve(url + '4', 'thumb')
    assert result.status_code == 503 and result.headers['X-Feed-Reason'] == 'busy'


def test_page_only_fetches_covers_for_unique_matches():
    posts = [dict(id=1, collection='collected', matched_titles=['A']),
             dict(id=2, collection='ambiguous', matched_titles=['A', 'B'])]
    cur = MagicMock()
    cur.__iter__.side_effect = [iter([(1, None), (2, '["https://example.org/img"]')]),
                                iter([('A', 'cover.jpg'), ('A', 'next.jpg')])]
    proxy.attach_pictures(cur, posts)
    assert posts[0]['cover'] == 'cover.jpg' and posts[0]['image_count'] == 0
    assert posts[0]['collection_images'] == ['cover.jpg', 'next.jpg']
    assert 'ORDER BY m.title,i.sort_order,i.filename' in cur.execute.call_args.args[0]
    assert 'collection_images' not in posts[1]
    assert 'cover' not in posts[1] and posts[1]['image_count'] == 1
    assert 'example.org' not in str(posts)
    assert cur.execute.call_args.args[1] == ('A',)


def test_gap_review_and_images_require_auth(monkeypatch):
    client = app.app.test_client()
    monkeypatch.setenv('APP_ACCESS_TOKEN', 'example')
    assert client.get('/feed-images/1/abc/0/thumb').status_code == 401
    assert client.post('/api', json=dict(e=1039)).status_code == 401
    monkeypatch.setenv('APP_ACCESS_TOKEN', '')
    assert client.post('/api', json=dict(e=1039, m='GET')).status_code == 405
    for data in [{'id': 1}, {'id': True, 'revision': 1}, {'id': 1, 'revision': -1}]:
        assert client.post('/api', json=dict(e=1039, d=data)).status_code == 400


def test_gap_review_guard(monkeypatch):
    conn = MagicMock()
    cur = conn.cursor.return_value
    @contextmanager
    def database(config):
        yield conn
    monkeypatch.setattr(feeds, 'get_db_connection', database)
    for count in [0, 1]:
        cur.rowcount = count
        assert feeds.set_gap_reviewed({'id': 7, 'revision': 0}) == {'cleared': bool(count)}
        sql, params = cur.execute.call_args.args
        assert 'gap_revision=%s' in sql and params == (7, 0)
        assert 'last_error' not in sql
