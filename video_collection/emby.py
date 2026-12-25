import hashlib
import os
import re
import threading

from video_collection.service_settings import server_key


class EmbyClient:
    def __init__(
        self,
        environ=None,
        requests_module=None,
        client_name='video-collection',
        device_name='video-collection-server',
        device_id=None,
        client_version='1.0.0',
        settings_provider=None
    ):
        if requests_module is None:
            import requests as requests_module

        self.environ = environ or os.environ
        self.requests = requests_module
        self.settings_provider = settings_provider
        self._auth_lock = threading.Lock()
        self._cache_key = None
        self._redirect_options = {'allow_redirects': False} if settings_provider or (
            getattr(requests_module, '__name__', '') == 'requests'
        ) else {}
        self.client_name = client_name
        self.device_name = device_name
        self.device_id = device_id or self.environ.get('EMBY_DEVICE_ID', 'video-collection-server')
        self.client_version = client_version
        self.token_cache = {
            'access_token': None,
            'user_id': None
        }

    def get_server_url(self):
        if self.settings_provider:
            return self.settings_provider()['url']
        server_url = self.environ.get('EMBY_SERVER_URL', '').strip().rstrip('/')
        if not server_url:
            raise ValueError('EMBY_SERVER_URL is not configured')
        return server_url

    def get_credentials(self):
        if self.settings_provider:
            config = self.settings_provider()
            return self._credentials(config['username'], config['password'])
        username = self.environ.get('EMBY_USERNAME', '').strip()
        password = self.environ.get('EMBY_PASSWORD', '')
        return self._credentials(username, password)

    @staticmethod
    def _credentials(username, password):
        if not username or not password:
            raise ValueError('EMBY_USERNAME or EMBY_PASSWORD is not configured')
        return username, password

    def get_headers(self, access_token=None, accept_json=True):
        auth_value = (
            f'MediaBrowser Client="{self.client_name}", '
            f'Device="{self.device_name}", '
            f'DeviceId="{self.device_id}", '
            f'Version="{self.client_version}"'
        )
        if access_token:
            auth_value = f'{auth_value}, Token="{access_token}"'
        headers = {
            'X-Emby-Authorization': auth_value
        }
        if accept_json:
            headers['Accept'] = 'application/json'
        if access_token:
            headers['X-Emby-Token'] = access_token
        return headers

    def authenticate(self, force_refresh=False):
        return self._session(force_refresh)[1:]

    def _session(self, force_refresh, media_key=None):
        with self._auth_lock:
            if self.settings_provider:
                config = self.settings_provider()
                url = config['url']
                username, password = self._credentials(config['username'], config['password'])
                revision = config['revision']
            else:
                url = self.get_server_url()
                username, password = self.get_credentials()
                revision = 0
            if media_key is not None and media_key != server_key(url):
                raise ValueError('Emby server changed')
            key = (url, revision, username, hashlib.sha256(password.encode('utf-8')).digest())
            if key != self._cache_key or force_refresh:
                self.token_cache.update(access_token=None, user_id=None)
                self._cache_key = key
            return url, *self._authenticate(url, username, password)

    def _authenticate(self, server_url, username, password):
        if self.token_cache['access_token']:
            return self.token_cache['access_token'], self.token_cache['user_id']

        response = self.requests.post(
            f'{server_url}/emby/Users/AuthenticateByName',
            json={'Username': username, 'Pw': password},
            headers=self.get_headers(),
            timeout=10,
            **self._redirect_options
        )

        if not response.ok or response.status_code >= 300:
            self.token_cache['access_token'] = None
            self.token_cache['user_id'] = None
            raise RuntimeError(f'Emby authentication failed: HTTP {response.status_code}')

        auth_data = response.json()
        access_token = auth_data.get('AccessToken')
        user = auth_data.get('User') or {}
        user_id = user.get('Id') or auth_data.get('UserId')
        if not access_token:
            raise RuntimeError('Emby authentication did not return an access token')

        self.token_cache['access_token'] = access_token
        self.token_cache['user_id'] = user_id
        return access_token, user_id

    def request(self, method, path, params=None, headers=None, stream=False, timeout=15, force_refresh=False):
        original_path = path
        media_key = None
        if self.settings_provider and stream:
            match = re.fullmatch(
                r'(/emby/(?:Items|Videos)/)([a-f0-9]{64})~([A-Za-z0-9_-]{1,128})(/Images/Primary|/stream)',
                path)
            if not match:
                raise ValueError('Invalid Emby media link')
            prefix, media_key, item_id, suffix = match.groups()
            path = prefix + item_id + suffix
        server_url, access_token, _ = self._session(force_refresh, media_key)
        request_headers = self.get_headers(access_token, accept_json=not stream)
        if headers:
            request_headers.update(headers)

        response = self.requests.request(
            method,
            f'{server_url}{path}',
            params=params,
            headers=request_headers,
            stream=stream,
            timeout=timeout,
            **self._redirect_options
        )

        if 300 <= response.status_code < 400:
            response.close()
            raise RuntimeError('Emby redirect refused')

        if response.status_code == 401 and not force_refresh:
            response.close()
            return self.request(
                method,
                original_path,
                params=params,
                headers=headers,
                stream=stream,
                timeout=timeout,
                force_refresh=True
            )

        return response
