"""Offline tests for exact native image permissions and proxy diagnostics."""
from collections import OrderedDict
from contextlib import contextmanager
import json
from unittest.mock import MagicMock

import pytest

import app
from video_collection import feed_hosts as policy, feed_image_proxy as proxy


@pytest.fixture
def storage(monkeypatch):
    conn = MagicMock()
    cur = conn.cursor.return_value
    cur.fetchone.return_value = None

    def execute(sql, params=None):
        if sql.startswith('INSERT INTO service_settings'):
            assert "VALUES ('feed_hosts',%s)" in sql and 'ON DUPLICATE KEY UPDATE' in sql
            cur.fetchone.return_value = params
        else:
            assert sql == "SELECT feed_hosts FROM service_settings WHERE name='feed_hosts'"

    @contextmanager
    def database(config):
        yield conn

    cur.execute.side_effect = execute
    monkeypatch.setattr(policy, 'build_db_config', lambda: {})
    monkeypatch.setattr(policy, 'get_db_connection', database)
    monkeypatch.setattr(policy, 'PRESET_HOSTS', ('fixed.example',))
    return conn


def test_host_policy_reuses_snapshot_table():
    cursor = MagicMock()
    for _ in range(2):
        policy.init_schema(cursor)
    assert cursor.execute.call_count == 2
    for call in cursor.execute.call_args_list:
        assert 'ALTER TABLE service_settings ADD COLUMN IF NOT EXISTS feed_hosts MEDIUMTEXT NULL' in call.args[0]


@pytest.mark.parametrize('event', [1040, 1041])
def test_host_event_method_auth_and_csrf(monkeypatch, event):
    client = app.app.test_client()
    monkeypatch.setenv('APP_ACCESS_TOKEN', 'configured')
    assert client.post('/api', json={'e': event}).status_code == 401
    with client.session_transaction() as session:
        session[app.AUTH_SESSION_KEY] = True
        session[app.CSRF_SESSION_KEY] = 'test'
    assert client.post('/api', json={'e': event}).status_code == 400
    response = client.post('/api', json={'e': event, 'm': 'GET'}, headers={'X-CSRF-Token': 'test'})
    assert response.status_code == 405 and response.headers['Allow'] == 'POST'


def test_global_host_replace_normalize_and_clear(storage, monkeypatch):
    monkeypatch.setenv('APP_ACCESS_TOKEN', '')
    client = app.app.test_client()
    empty = dict(success=True, preset=['fixed.example'], hosts=[])
    assert client.post('/api', json={'e': 1040}).get_json() == empty
    hosts = [' FIXED.example. ', ' CDN.example. ', 'cdn.example', 'bücher.example']
    expected = dict(empty, hosts=['cdn.example', 'xn--bcher-kva.example'])
    assert client.post('/api', json=dict(e=1041, d=dict(hosts=hosts))).get_json() == expected
    assert json.loads(storage.cursor().fetchone.return_value[0]) == expected['hosts']
    assert app.app.test_client().post('/api', json={'e': 1040}).get_json() == expected
    monkeypatch.setattr(policy, 'PRESET_HOSTS', ('fixed.example', 'cdn.example'))
    assert policy.list_feed_hosts({})['hosts'] == ['xn--bcher-kva.example']
    assert policy.save_feed_hosts({'hosts': []})['hosts'] == []
    assert policy.list_feed_hosts({})['hosts'] == []
    assert storage.commit.call_count == 2


@pytest.mark.parametrize('hosts', [None, 'cdn.example', {}, [1], [''], ['localhost'],
                                    ['*.example'], ['cdn.example:443'], ['https://cdn.example'],
                                    ['cdn.example/path'], ['user@cdn.example'], ['127.0.0.1'],
                                    ['[::1]'], ['127.1'], ['0x7f.0x1'], ['ok.example', 'a%2eb.example']])
def test_invalid_host_never_partially_saved(storage, hosts):
    with pytest.raises(ValueError):
        policy.save_feed_hosts({'hosts': hosts})
    storage.commit.assert_not_called()
    storage.cursor().execute.assert_not_called()


@pytest.fixture
def upstream(monkeypatch, storage):
    monkeypatch.setattr(proxy, '_cache', OrderedDict())
    monkeypatch.setattr(proxy, '_cache_size', 0)
    monkeypatch.setattr(proxy, '_public_address', MagicMock(return_value='8.8.8.8'))
    pool = MagicMock()
    monkeypatch.setattr(proxy.urllib3, 'HTTPSConnectionPool', pool)
    pool.return_value.urlopen.return_value.__enter__.return_value.status = 403
    return pool.return_value.urlopen


def test_cached_failure_rechecks_exact_trust(upstream, storage):
    url = 'https://cdn.example/photo'
    assert proxy._serve(url, 'thumb').get_json() == dict(direct=url)
    policy.save_feed_hosts({'hosts': ['CDN.EXAMPLE']})
    assert proxy._serve(url, 'thumb').get_json() == dict(direct=url, native=True, native_host='cdn.example')
    policy.save_feed_hosts({'hosts': []})
    assert proxy._serve(url, 'thumb').get_json() == dict(direct=url)
    storage.cursor().execute.side_effect = policy.DatabaseError('private detail')
    assert proxy._serve(url, 'thumb').get_json() == dict(direct=url)
    assert upstream.call_count == 1


def test_only_final_canonical_authority_can_grant_native(upstream):
    upstream.return_value.__enter__.side_effect = [
        MagicMock(status=302, headers={'Location': 'https://FIXED.example.:443//other.example/x'}),
        MagicMock(status=403)]
    response = proxy._serve('https://other.example/photo', 'view')
    assert response.get_json() == dict(direct='https://fixed.example//other.example/x',
                                       native=True, native_host='fixed.example')
    assert proxy._public_address.call_args.args == ('fixed.example',)


@pytest.mark.parametrize('host', ['sub.fixed.example', 'fixed.example.evil', 'notfixed.example'])
def test_no_suffix_or_subdomain_permissions(upstream, host):
    url = f'https://{host}/photo'
    assert proxy._serve(url, 'view').get_json() == {'direct': url}


def test_browser_authority_cannot_differ_from_dns(upstream):
    policy.save_feed_hosts({'hosts': ['fass.example']})
    result = proxy._serve('https://faß.example/photo', 'thumb')
    assert result.get_json() == {'direct': 'https://xn--fa-hia.example/photo'}
    assert proxy._public_address.call_args.args == ('xn--fa-hia.example',)
    result = proxy._serve('https://fixed%2eexample/photo', 'thumb')
    assert result.status_code == 404 and result.headers['X-Feed-Reason'] == 'blocked_target'
    assert upstream.call_count == 1


def test_dns_failure_is_sanitized_and_cached(upstream):
    proxy._public_address.side_effect = proxy.socket.gaierror('private detail')
    for _ in range(2):
        result = proxy._serve('https://fixed.example/photo', 'thumb')
        assert result.status_code == 404 and not result.data
        assert result.headers['X-Feed-Reason'] == 'dns'
    assert proxy._public_address.call_count == 1
    upstream.assert_not_called()


@pytest.mark.parametrize('status,headers,reason', [
    (302, {}, 'redirect'), (429, {}, 'upstream_status'),
    (200, {'Content-Length': str(9 * 1024 * 1024)}, 'size_limit'),
    (200, {'Content-Encoding': 'gzip'}, 'encoding')])
def test_non_direct_failures_stay_closed(upstream, status, headers, reason):
    response = upstream.return_value.__enter__.return_value
    response.status, response.headers = status, headers
    result = proxy._serve('https://fixed.example/photo', 'thumb')
    assert result.status_code == 404 and not result.data
    assert result.headers['X-Feed-Reason'] == reason
