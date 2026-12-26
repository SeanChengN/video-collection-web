from contextlib import contextmanager
from unittest.mock import Mock

import pytest
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from video_collection import service_settings as settings
from video_collection.api_handlers_integrations import ApiIntegrationHandlersMixin
from video_collection.emby import EmbyClient


@pytest.fixture
def store(monkeypatch):
    for variable in settings.URL_ENV.values():
        monkeypatch.delenv(variable, raising=False)
    monkeypatch.setenv('EMBY_SERVER_URL', 'https://old.example/')
    monkeypatch.setenv('EMBY_USERNAME', 'user')
    monkeypatch.setenv('EMBY_PASSWORD', 'old-secret')
    monkeypatch.setenv('JACKETT_URL', 'https://jackett.example/')
    monkeypatch.setattr(settings, '_initialized', True)
    key = AESGCM.generate_key(bit_length=256)
    monkeypatch.setattr(settings, '_cipher', lambda create=False: AESGCM(key))
    rows = {name: dict(name=name, revision=0, overridden=False,
                       active_server=settings.server_key('https://old.example') if name == 'emby' else None)
            for name in settings.URL_ENV}

    class Cursor:
        def execute(self, sql, params=()):
            query = ' '.join(sql.split())
            if query.startswith('SELECT * FROM service_settings'):
                self.row = rows[params[0]] if params else None
            elif query.startswith('UPDATE service_settings SET overridden'):
                override, url, user, enabled, cipher, server, name = params
                rows[name].update(overridden=override, url=url, username=user, enabled=enabled,
                                  password_cipher=cipher, active_server=server,
                                  revision=rows[name]['revision'] + 1)
            else:
                raise AssertionError(query)

        def fetchone(self):
            return self.row

        def fetchall(self):
            return list(rows.values())

    @contextmanager
    def connect(config):
        yield Mock(cursor=Mock(return_value=Cursor()))

    monkeypatch.setattr(settings, 'get_db_connection', connect)
    return rows


def test_isolation_disable_stale_save_and_reset(store):
    result = settings.get_service_settings({})
    assert [s['name'] for s in result['services']] == list(settings.URL_ENV)
    assert result['services'][0]['source'] == 'env'
    assert result['services'][-1]['source'] == 'unset'
    assert 'old-secret' not in repr(result)
    data = dict(name='jackett', enabled=False, revision=0, url='https://new.example')
    assert settings.save_service_settings(data) == {'revision': 1}
    assert settings.get_service_url('jackett') == ''
    assert settings.get_emby_settings()['password'] == 'old-secret'
    with pytest.raises(ValueError, match='Reload'):
        settings.save_service_settings(data)
    settings.save_service_settings(dict(name='jackett', reset=True, revision=1))
    assert settings.get_service_url('jackett') == 'https://jackett.example'
    assert settings.get_service_settings({})['services'][1]['revision'] == 2


def test_keep_replace_clear_and_key_loss(store, monkeypatch):
    data = dict(name='emby', enabled=True, username='user', revision=0, password_action='keep')
    with pytest.raises(ValueError, match='changing servers'):
        settings.save_service_settings(dict(data, url='https://other.example'))
    data['url'] = 'https://old.example'
    settings.save_service_settings(data)
    assert settings.get_emby_settings()['password'] == 'old-secret'
    assert b'old-secret' not in store['emby']['password_cipher']
    settings.save_service_settings(dict(data, revision=1, password_action='replace', password='new-secret'))
    assert settings.get_emby_settings()['password'] == 'new-secret'
    assert 'new-secret' not in repr(settings.get_service_settings({}))
    with monkeypatch.context() as m:
        m.setattr(settings, '_cipher', Mock(side_effect=FileNotFoundError))
        assert settings.get_service_settings({})['services'][0]['key_error']
        assert not settings.get_service_url('emby')
        assert settings.get_service_url('jackett')
        with pytest.raises(ValueError):
            settings.get_emby_settings()
        with pytest.raises(ValueError, match='key unavailable'):
            settings.save_service_settings(dict(data, revision=2))
    store['emby']['url'] = 'https://tampered.example'
    assert settings.get_service_settings({})['services'][0]['key_error']
    store['emby']['url'] = data['url']
    settings.save_service_settings(dict(data, revision=2, password_action='clear'))
    assert not settings.get_service_settings({})['services'][0]['has_password']
    assert not settings.get_service_url('emby')


@pytest.mark.parametrize('url', ['file:///tmp/x', 'https://user:pw@host', 'http://host:65536',
                                 'https://host\\@evil', 'https://host?key=value', 'https://'])
def test_invalid_url(store, url):
    with pytest.raises(ValueError):
        settings.save_service_settings(dict(name='thunder_gateway', revision=0, enabled=True, url=url))


def test_read_failure_never_uses_env(store, monkeypatch):
    monkeypatch.setattr(settings, 'get_db_connection', Mock(side_effect=RuntimeError))
    assert not settings.get_service_url('jackett')
    with pytest.raises(RuntimeError):
        settings.get_emby_settings()


def test_cache_and_scoped_links(store, monkeypatch):
    transport = Mock()
    transport.post.return_value.status_code = 200
    transport.post.return_value.json.side_effect = [
        {'AccessToken': token} for token in ('first', 'second', 'third')]
    transport.request.return_value.status_code = 200
    client = EmbyClient(requests_module=transport, settings_provider=settings.get_emby_settings)
    client.request('GET', '/emby/Items')
    client.request('GET', '/emby/Items')
    assert transport.post.call_count == 1
    assert transport.post.call_args.kwargs['allow_redirects'] is False
    store['emby']['revision'] += 1
    client.request('GET', '/emby/Items')
    assert transport.request.call_args.kwargs['headers']['X-Emby-Token'] == 'second'

    @settings.serialized_emby_link
    def candidate():
        return ApiIntegrationHandlersMixin().emby_item_payload({'Id': '42'})

    item = candidate()
    path = f"/emby/Videos/{item['id']}/stream"
    client.request('GET', path, stream=True)
    assert transport.request.call_args.args[1] == 'https://old.example/emby/Videos/42/stream'
    switch = Mock()
    monkeypatch.setattr(settings, '_switch_links', switch)
    settings.save_service_settings(dict(name='emby', url='https://new.example', revision=1,
                                        username='other', enabled=True, password_action='replace',
                                        password='new-secret'))
    assert switch.call_args.args[1:] == (settings.server_key('https://old.example'),
                                         settings.server_key('https://new.example'))
    with pytest.raises(ValueError, match='server changed'):
        client.request('GET', path, stream=True)
    assert candidate()['id'] != item['id']
    assert transport.post.call_count == 2
    client.request('GET', '/emby/Items')
    assert transport.post.call_args.kwargs['json']['Pw'] == 'new-secret'
    assert transport.request.call_args.kwargs['headers']['X-Emby-Token'] == 'third'
    assert transport.request.call_args.kwargs['allow_redirects'] is False


def test_config_returns_only_availability_and_routes(store):
    handlers = ApiIntegrationHandlersMixin()
    handlers.dependencies = Mock(
        jsonify=lambda value: value,
        get_service_url=lambda name: '' if name == 'emby' else settings.get_service_url(name))
    settings.save_service_settings(dict(name='thunder_gateway', url='https://gateway.example',
                                        enabled=True, revision=0))
    config = handlers.get_services_config_handler({})['data']
    assert config['services']['emby'] is True
    assert config['service_routes']['emby'] == '/services/emby'
    assert 'old.example' not in repr(config) and 'old-secret' not in repr(config)
    assert config['services']['thunder_gateway'] is True
    assert config['service_routes']['thunder_gateway'] == '/services/thunder_gateway'
    assert 'gateway.example' not in repr(config)


def test_emby_external_link_uses_only_enabled_server_root(store, monkeypatch):
    import app
    monkeypatch.setenv('APP_ACCESS_TOKEN', '')
    monkeypatch.setenv('EMBY_SERVER_URL', 'https://old.example/media/')
    client = app.app.test_client()
    response = client.get('/services/emby?path=/unexpected&token=ignored')
    assert response.status_code == 302
    assert response.headers['Location'] == 'https://old.example/media/'
    store['emby'].update(overridden=True, enabled=False, url='https://old.example/media/',
                         username='user', password_cipher=None)
    assert client.get('/services/emby').status_code == 404


def test_schema_restart_and_env_server_change(store, monkeypatch):
    cursor = Mock()
    key = settings.server_key('https://old.example')
    cursor.fetchone.return_value = (key, False, '')
    settings.init_schema(cursor)
    settings.init_schema(cursor)
    assert not any('UPDATE movies' in call.args[0] for call in cursor.execute.call_args_list)
    monkeypatch.setenv('EMBY_SERVER_URL', 'https://different.example')
    settings.init_schema(cursor)
    operations = [(call.args[0].strip().split()[0], call.args[1])
                  for call in cursor.execute.call_args_list
                  if 'service_emby_links' in call.args[0] and len(call.args) > 1]
    target = settings.server_key('https://different.example')
    assert operations == [('INSERT', (key,)), ('UPDATE', (target,)), ('DELETE', (target,))]


def test_auth_redirect_is_rejected(store):
    transport = Mock()
    transport.post.return_value.status_code = 307
    client = EmbyClient(requests_module=transport, settings_provider=settings.get_emby_settings)
    with pytest.raises(RuntimeError, match='307'):
        client.request('GET', '/emby/Items')
    transport.request.assert_not_called()
    assert transport.post.call_args.kwargs['allow_redirects'] is False
