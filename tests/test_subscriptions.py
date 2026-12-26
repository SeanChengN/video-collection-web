"""Offline coverage. No production DB, remote requests or filesystem fixtures."""
from io import BytesIO


import pytest

import app
from video_collection import feed_collector as feeds, history_store as store, history_search as history
from video_collection.backup_database_ops import require_subscription_snapshot, IncompatibleSnapshot


@pytest.mark.parametrize('value,expected', [
    ('ＡｂＰ－００１', 'ABP-001'), ('T38‑078', 'T38-078'),
    ('MXGS-1459', 'MXGS-1459'), ('ABP-001 高清版', ''), ('ABP-0010', 'ABP-0010')
])
def test_full_code(value, expected):
    assert store.normalize_code(value) == expected


def test_title_keeps_distinct_candidates():
    assert store.extract_codes('【abp-001】 ABP-001 / ABP-0010') == ['ABP-001', 'ABP-0010']
    assert store.extract_codes('ABP-001A') == []


def test_xml_reads_titles_only():
    raw = b"""<rss><channel><item><title>ABP-001</title><description>LTX</description>
        <link>https://example.org/post</link><guid>a</guid>
        <pubDate>Fri, 25 Dec 2026 12:00:00 +0800</pubDate></item></channel></rss>"""
    post, = feeds.parse_feed(raw)
    assert post['title']=='ABP-001' and post['published_at'].hour==4
    assert 'description' not in post


@pytest.mark.parametrize('raw', [b'<rss/>',b'<!DOCTYPE rss><rss/>',
                                 b'<rss><channel><item><title>X</title><link>javascript:bad</link></item></channel></rss>'])
def test_invalid_feed_keeps_checkpoint(raw):
    with pytest.raises(ValueError):
        feeds.parse_feed(raw)


def test_import_validation_before_writes():
    for text in ['ABP-001', '\t'.join(store.HEADER)+'\r\nABP-001\tABP-001\thttps://example.org\t\t']:
        with pytest.raises(ValueError):
            store.confirm_history_import(dict(source_id=1,text=text,digest='bad'))


def test_auth_and_method_are_enforced(monkeypatch):
    client = app.app.test_client()
    monkeypatch.setenv('APP_ACCESS_TOKEN','')
    assert client.post('/api',json=dict(e=1036,m='GET')).status_code == 405
    assert client.post('/api',json=dict(e=1038,d={'items':[]})).status_code == 400
    assert client.post('/api',json=dict(e=1028,d={'name':'bogus'})).status_code == 400
    monkeypatch.setenv('APP_ACCESS_TOKEN','configured')
    assert client.post('/api',json=dict(e=1027)).status_code == 401
    with client.session_transaction() as session:
        session[app.AUTH_SESSION_KEY] = True
        session[app.CSRF_SESSION_KEY] = 'test'
    assert client.post('/api',json=dict(e=1038)).status_code == 400
    assert client.post('/api',json=dict(e=1038,m='GET'),headers={'X-CSRF-Token':'test'}).status_code == 405


def test_old_dump_must_be_upgraded_separately():
    with pytest.raises(IncompatibleSnapshot):
        require_subscription_snapshot(BytesIO(b'CREATE TABLE \x60movies\x60 (\n'))


class Results:
    def __init__(self, recommended=1, extra_movies=()):
        self.rows = iter([
            [('ABP-001 高清版', recommended), ('ABP-2', 1), ('ABP-00101', 0), *extra_movies],
            [(i, (code or '')+' '+word, 'https://example.org/'+str(i), None, 'demo', i == 1, code)
             for i, (code, word) in enumerate([('ABP-001','ltx'), ('ABP-001','LTX'),
                 ('ABP-001','V2'), ('ABP-0010','LTX'), ('ABP-002','LTX'),
                 (None,'LTX'), ('ABP-001,ABP-002','LTX')], 1)]
        ])

    def execute(self, *_):
        self.results = next(self.rows)

    def __iter__(self):
        return iter(self.results)

    def fetchall(self):
        return self.results


def test_exact_collection_and_independent_posts():
    result = history._posts(Results(), {'query':'ＬＴＸ'}, 0, 20)
    assert result['total'] == 6
    assert [p['collection'] for p in result['posts']] == [
        'collected', 'collected', 'unmatched', 'ambiguous', 'ambiguous', 'ambiguous']
    assert [p['processed'] for p in result['posts'][:2]] == [True, False]
    assert result['posts'][-1]['code'] == 'ABP-001、ABP-002'
    page = history._posts(Results(), {'query':'ltx', 'collection':'collected'}, 1, 1)
    assert page['total'] == 2 and page['posts'][0]['id'] == 2


def test_recommended_filters_before_paging_and_preserves_post_state():
    filters = {'query': 'ＬＴＸ', 'collection': 'recommended'}
    movies = [('ABP-0010', 0)]
    first = history._posts(Results(extra_movies=movies), filters, 0, 1)
    second = history._posts(Results(extra_movies=movies), filters, 1, 1)
    assert first['total'] == second['total'] == 2
    assert [(p['id'], p['collection'], p['processed']) for p in first['posts'] + second['posts']] == [
        (1, 'collected', True), (2, 'collected', False)]
    assert history._posts(Results(extra_movies=movies), filters, 2, 1)['posts'] == []


@pytest.mark.parametrize('flag', [0, None])
def test_unrecommended_movies_remain_collected(flag):
    filters = {'query': 'ltx', 'collection': 'recommended'}
    assert history._posts(Results(flag), filters, 0, 20)['total'] == 0
    filters['collection'] = 'collected'
    assert history._posts(Results(flag), filters, 0, 20)['total'] == 2


def test_recommended_cannot_disambiguate_duplicate_codes():
    movies = [('ＡＢＰ－００１ 另一条记录', 0)]
    filters = {'query': 'LTX', 'collection': 'recommended'}
    assert history._posts(Results(extra_movies=movies), filters, 0, 20)['total'] == 0
    filters['collection'] = 'ambiguous'
    result = history._posts(Results(extra_movies=movies), filters, 0, 20)
    assert [p['id'] for p in result['posts']] == [1, 2, 5, 6, 7]


@pytest.mark.parametrize('ids', [[], [False], [0], ['1'], [1]*501, [{'version_id':1,'code':'ABP-001'}]])
def test_reject_invalid_post_ids(ids):
    with pytest.raises(ValueError):
        history.set_processed(dict(post_ids=ids, processed=True))


@pytest.mark.parametrize('legacy', [True, False])
def test_subscription_restore_accepts_both_schemas(legacy):
    tables = ['service_settings','service_emby_links','feed_sources','feed_posts','feed_post_ids','post_codes']
    if legacy:
        tables.extend(['version_keywords','processing_state'])
    def dump(names):
        return BytesIO(''.join(f'CREATE TABLE `{name}` (\n' for name in names).encode())
    require_subscription_snapshot(dump(tables))
    with pytest.raises(IncompatibleSnapshot):
        require_subscription_snapshot(dump(tables[1:]))


def test_localhost_not_fetched(monkeypatch):
    monkeypatch.setattr(feeds.socket,'getaddrinfo',lambda *a,**k:[(None,None,None,None,('127.0.0.1',80))])
    with pytest.raises(ValueError):
        feeds._check('http://example.org',True)
