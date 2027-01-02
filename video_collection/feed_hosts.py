"""Global exact-domain policy for native RSS image previews only."""
import json
import re

import idna
from mysql.connector import Error as DatabaseError

from .database import build_db_config, get_db_connection

PRESET_HOSTS = ('aimb.oct2026pic.com',)


def init_schema(cursor):
    # Store the policy in the existing snapshot boundary. Restoring an older
    # service_settings table must not leave newer native permissions behind.
    cursor.execute("ALTER TABLE service_settings ADD COLUMN IF NOT EXISTS feed_hosts MEDIUMTEXT NULL")


def domain(value):
    if not isinstance(value, str):
        raise ValueError('请输入有效的图片域名')
    try:
        host = idna.encode(value.strip(), uts46=True, std3_rules=True).decode('ascii').lower()
    except idna.IDNAError:
        raise ValueError('请输入有效的图片域名') from None
    host = host.removesuffix('.')
    # WHATWG treats numeric (including hexadecimal) final labels as IPv4 candidates.
    if '.' not in host or re.fullmatch(r'(?:[0-9]+|0x[0-9a-f]*)', host.rsplit('.', 1)[1]):
        raise ValueError('请使用完整域名，不支持 IP 地址')
    return host


def _normalize(values):
    if not isinstance(values, (list, tuple)):
        raise ValueError('域名列表格式无效')
    return list(dict.fromkeys(domain(value) for value in values))


def _custom(values, preset):
    return [host for host in _normalize(values) if host not in preset]


def _stored(preset):
    with get_db_connection(build_db_config()) as conn:
        cur = conn.cursor()
        cur.execute("SELECT feed_hosts FROM service_settings WHERE name='feed_hosts'")
        row = cur.fetchone()
    return _custom(json.loads(row[0]), preset) if row and row[0] is not None else []


def list_feed_hosts(data):
    preset = _normalize(PRESET_HOSTS)
    return dict(preset=preset, hosts=_stored(preset))


def save_feed_hosts(data):
    if not isinstance(data, dict) or not isinstance(data.get('hosts'), list):
        raise ValueError('域名列表格式无效')
    preset = _normalize(PRESET_HOSTS)
    hosts = _custom(data['hosts'], preset)
    payload = json.dumps(hosts)
    if len(payload) > 0xffffff:
        raise ValueError('域名列表过长')
    with get_db_connection(build_db_config()) as conn:
        cur = conn.cursor()
        cur.execute("""INSERT INTO service_settings (name,feed_hosts) VALUES ('feed_hosts',%s)
                       ON DUPLICATE KEY UPDATE feed_hosts=VALUES(feed_hosts)""", (payload,))
        conn.commit()
    return dict(preset=preset, hosts=hosts)


def trusted(host):
    try:
        preset = _normalize(PRESET_HOSTS)
        return host in preset or host in _stored(preset)
    except (DatabaseError, ValueError, KeyError, TypeError):
        # A policy read failure must never expand native access.
        return False
