"""Service overrides and server-specific Emby links for the single worker."""
import hashlib
import os
import threading
from contextlib import nullcontext
from contextvars import ContextVar
from functools import wraps
from pathlib import Path
from urllib.parse import urlsplit

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from video_collection.database import build_db_config, get_db_connection


URL_ENV = {
    'emby': 'EMBY_SERVER_URL',
    'jackett': 'JACKETT_URL',
    'thunder': 'THUNDER_URL',
    'thunder_gateway': 'THUNDER_GATEWAY_URL',
}
KEY_DIR = Path('/var/lib/video-collection/keys')
EMBY_LOCK = threading.RLock()
_initialized = False
_media_prefix = ContextVar('emby_media_prefix', default='')


def serialized_emby_link(func):
    """A server switch must not split validation and persistence of a link."""
    @wraps(func)
    def locked(*args, **kwargs):
        with EMBY_LOCK:
            if not _initialized:
                return func(*args, **kwargs)
            url = get_service_url('emby')
            if not url:
                return args[0].dependencies.jsonify({
                    'success': False, 'message': 'Emby is unavailable. Check service settings.'
                }), 503
            prefix = server_key(url) + '~'
            token = _media_prefix.set(prefix)
            try:
                return func(*args, **kwargs)
            finally:
                _media_prefix.reset(token)
    return locked


def scoped_item_id(item_id):
    return _media_prefix.get() + item_id


def local_item_id(value):
    prefix = _media_prefix.get()
    return value[len(prefix):] if value.startswith(prefix) else ''


def server_key(url):
    return hashlib.sha256(url.encode('utf-8')).hexdigest()


def _switch_links(cursor, previous, current):
    if previous == current:
        return
    # Only inactive servers have archive rows. Move the target back to movies.
    cursor.execute("""
        INSERT INTO service_emby_links (server_key, movie_title, item_id)
        SELECT %s, title, emby_item_id FROM movies WHERE emby_item_id IS NOT NULL
        ON DUPLICATE KEY UPDATE item_id = VALUES(item_id)
    """, (previous,))
    cursor.execute("""
        UPDATE movies m LEFT JOIN service_emby_links l
          ON l.movie_title = m.title AND l.server_key = %s
        SET m.emby_item_id = l.item_id
        WHERE m.emby_item_id IS NOT NULL OR l.item_id IS NOT NULL
    """, (current,))
    cursor.execute("DELETE FROM service_emby_links WHERE server_key = %s", (current,))


def init_schema(cursor):
    global _initialized
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS service_settings (
            name VARCHAR(32) PRIMARY KEY,
            revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
            overridden BOOLEAN NOT NULL DEFAULT FALSE,
            enabled BOOLEAN NOT NULL DEFAULT FALSE,
            url VARCHAR(2048) NOT NULL DEFAULT '',
            username VARCHAR(255) NOT NULL DEFAULT '',
            password_cipher BLOB,
            active_server CHAR(64)
        ) ENGINE=InnoDB
    """)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS service_emby_links (
            server_key CHAR(64) NOT NULL,
            movie_title VARCHAR(255) NOT NULL,
            item_id VARCHAR(128) NOT NULL,
            PRIMARY KEY (server_key, movie_title),
            FOREIGN KEY (movie_title) REFERENCES movies(title)
                ON DELETE CASCADE ON UPDATE CASCADE
        ) ENGINE=InnoDB
    """)
    # Keep a revision even after reset. Lock existing rows on first save too.
    for name in URL_ENV:
        cursor.execute("""
            INSERT INTO service_settings (name) VALUES (%s)
            ON DUPLICATE KEY UPDATE name = VALUES(name)
        """, (name,))
    cursor.execute("SELECT active_server, overridden, url FROM service_settings WHERE name = 'emby' FOR UPDATE")
    previous, overridden, url = cursor.fetchone()
    current = server_key(url if overridden else _environment('emby')['url'])
    if previous:
        _switch_links(cursor, previous, current)
    cursor.execute("UPDATE service_settings SET active_server = %s WHERE name = 'emby'", (current,))
    _initialized = True


def _url(value):
    if not isinstance(value, str) or len(value) > 2048:
        raise ValueError('Invalid service URL')
    value = value.strip()
    if not value:
        return ''
    try:
        parsed = urlsplit(value)
        if (parsed.scheme not in ('http', 'https') or not parsed.hostname
                or parsed.username is not None or parsed.port == 0
                or any(c in value for c in '\\?#') or not value.isprintable()
                or any(c.isspace() for c in value) or '%' in parsed.netloc):
            raise ValueError
    except ValueError:
        raise ValueError('Invalid service URL') from None
    return value.rstrip('/')


def _environment(name):
    raw = os.environ.get(URL_ENV[name], '')
    try:
        url = _url(raw)
    except ValueError:
        url = ''
    username = os.environ.get('EMBY_USERNAME', '').strip() if name == 'emby' else ''
    password = os.environ.get('EMBY_PASSWORD', '') if name == 'emby' else ''
    return dict(name=name, url=url, username=username, password=password,
                source='env' if raw or username or password else 'unset',
                enabled=bool(url), revision=0, key_error=False, has_password=bool(password))


def _cipher(create=False):
    path = KEY_DIR / 'services.key'
    if create and not path.exists():
        KEY_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
        # Publish a complete key only. Writers hold the Emby row lock.
        pending = KEY_DIR / (os.urandom(16).hex() + '.pending')
        with os.fdopen(os.open(pending, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), 'wb') as f:
            f.write(AESGCM.generate_key(bit_length=256))
            f.flush()
            os.fsync(f.fileno())
        os.replace(pending, path)
    key = path.read_bytes()
    if len(key) != 32:
        raise ValueError('Invalid service key')
    return AESGCM(key)


def _aad(url, username):
    return f'emby\0{url}\0{username}'.encode('utf-8')


def _effective(name, row):
    if row is None or not row['overridden']:
        result = _environment(name)
        if row:
            result['revision'] = int(row['revision'])
        return result
    url, username = _url(row['url']), row['username']
    blob = row['password_cipher']
    password, key_error = '', False
    if blob is not None:
        try:
            blob = bytes(blob)
            password = _cipher().decrypt(blob[:12], blob[12:], _aad(url, username)).decode('utf-8')
        except (InvalidTag, OSError, ValueError):
            key_error = True
    return dict(name=name, source='database', revision=int(row['revision']),
                url=url, username=username, password=password, enabled=bool(row['enabled']),
                key_error=key_error, has_password=blob is not None)


def _read(name):
    with get_db_connection(build_db_config()) as conn:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM service_settings WHERE name = %s", (name,))
        return _effective(name, cursor.fetchone())


def get_emby_settings():
    config = _read('emby')
    if not config['enabled'] or config['key_error'] or not config['url']:
        raise ValueError('Emby is unavailable. Check service settings.')
    return config


def get_service_url(name):
    if name not in URL_ENV:
        return ''
    # Redirect helpers are also used standalone before application startup.
    if not _initialized and name != 'emby':
        return _environment(name)['url']
    try:
        config = _read(name)
    except Exception:
        # Keep the catalog usable on a settings read error. Never retry via env.
        return ''
    if not config['enabled'] or config['key_error']:
        return ''
    if name == 'emby' and not (config['username'] and config['password']):
        return ''
    return config['url']


def get_service_settings(data):
    if not isinstance(data, dict):
        raise ValueError('Invalid settings request')
    with get_db_connection(build_db_config()) as conn:
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM service_settings")
        rows = {row['name']: row for row in cursor.fetchall()}
    services = []
    for name in URL_ENV:
        config = _effective(name, rows.get(name))
        config.pop('password')
        services.append(config)
    return {'services': services}


def _replacement(data, old):
    url = _url(data.get('url', ''))
    enabled = data.get('enabled')
    username = data.get('username', '')
    password = data.get('password', '')
    action = data.get('password_action', 'keep')
    if type(enabled) is not bool or (enabled and not url):
        raise ValueError('An enabled service requires a URL')
    if (not isinstance(username, str) or len(username) > 255 or '\0' in username
            or not isinstance(password, str) or len(password) > 4096
            or action not in ('keep', 'replace', 'clear')):
        raise ValueError('Invalid credentials or password action')
    username = username.strip()
    if old['name'] != 'emby' and (username or password or action == 'replace'):
        raise ValueError('Only Emby supports credentials')
    if action == 'keep':
        if old['key_error']:
            raise ValueError('Service key unavailable. Replace or clear the password.')
        if old['has_password'] and url != old['url']:
            raise ValueError('Replace or clear the password when changing servers')
        password = old['password']
    elif action == 'clear':
        password = ''
    elif not password:
        raise ValueError('A replacement password is required')
    blob = None
    if password:
        nonce = os.urandom(12)
        try:
            blob = nonce + _cipher(create=True).encrypt(
                nonce, password.encode('utf-8'), _aad(url, username))
        except (OSError, ValueError):
            raise ValueError('Cannot store the service password. Check the service key.') from None
    return url, username, enabled, blob


def save_service_settings(data):
    if (not isinstance(data, dict) or not isinstance(data.get('name'), str)
            or data['name'] not in URL_ENV):
        raise ValueError('Invalid service name')
    name = data['name']
    revision, reset = data.get('revision'), data.get('reset', False)
    if type(revision) is not int or revision < 0 or type(reset) is not bool:
        raise ValueError('Invalid revision or reset flag')
    with EMBY_LOCK if name == 'emby' else nullcontext():
        with get_db_connection(build_db_config()) as conn:
            cursor = conn.cursor(dictionary=True)
            cursor.execute("SELECT * FROM service_settings WHERE name = %s FOR UPDATE", (name,))
            row = cursor.fetchone()
            if not row or revision != row['revision']:
                raise ValueError('Settings changed. Reload before saving.')
            if reset:
                url, username, enabled, blob = '', '', False, None
            else:
                url, username, enabled, blob = _replacement(data, _effective(name, row))
            active = None
            if name == 'emby':
                active = server_key(_environment(name)['url'] if reset else url)
                _switch_links(cursor, row['active_server'], active)
            cursor.execute("""
                UPDATE service_settings SET overridden = %s, url = %s, username = %s,
                    enabled = %s, password_cipher = %s, active_server = %s, revision = revision + 1
                WHERE name = %s
            """, (not reset, url, username, enabled, blob, active, name))
            conn.commit()
    return {'revision': revision + 1}
