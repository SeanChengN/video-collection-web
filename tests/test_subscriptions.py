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
    def __init__(self):
        self.rows = iter([
            [('ABP-001 高清版',),('ABP-2',),('ABP-00101',)],
            [(1,'LTX'),(2,'V2')], [('ABP-001',1)],
            [(code+' '+word,'https://example.org/'+str(i),None,'demo',code,1)
             for i,(code,word) in enumerate([('ABP-001','ltx'),('ABP-001','LTX'),
                 ('ABP-001','V2'),('ABP-0010','LTX'),('ABP-002','LTX')])]
        ])

    def execute(self, *_):
        self.results = next(self.rows)

    def __iter__(self):
        return iter(self.results)

    def fetchall(self):
        return self.results


def test_exact_collection_and_independent_versions():
    groups = history._groups(Results(),{'query':'LTX'},False)
    assert [g['collection'] for g in groups] == ['collected','unmatched','ambiguous']
    assert groups[0]['count']==2 and groups[0]['versions'][0]['processed']
    other, = history._groups(Results(),{'collection':'collected','processed':'no'},False)
    assert other['versions'][0]['keyword']=='V2' and other['count']==1
    assert history._groups(Results(),{'collection':'collected','query':'LTX','processed':'no'},False)==[]


def test_localhost_not_fetched(monkeypatch):
    monkeypatch.setattr(feeds.socket,'getaddrinfo',lambda *a,**k:[(None,None,None,None,('127.0.0.1',80))])
    with pytest.raises(ValueError):
        feeds._check('http://example.org',True)
