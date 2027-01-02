"""One bounded, recoverable polling loop per production worker."""
from datetime import timezone
from time import monotonic
from email.utils import parsedate_to_datetime
import hashlib
import ipaddress
import json
import logging
import os
import socket
import threading
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET

import urllib3

from .database import build_db_config, get_db_connection
from .feed_pictures import extract_images
from .history_store import ingest_posts, valid_link, parse_time

_started = False
_wake = threading.Event()
_generation = 0
_log = logging.getLogger(__name__)


def init_schema(cur):
    cur.execute("""CREATE TABLE IF NOT EXISTS feed_sources (
        id BIGINT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(128) NOT NULL,
        url TEXT NOT NULL, url_hash BINARY(32) UNIQUE NOT NULL, enabled BOOLEAN NOT NULL,
        interval_minutes INT NOT NULL DEFAULT 10, next_run DATETIME NOT NULL,
        last_success DATETIME NULL, last_error VARCHAR(255) DEFAULT '',
        gap BOOLEAN DEFAULT 0, last_count INT DEFAULT 0, failures INT DEFAULT 0,
        snapshot MEDIUMTEXT, ticket CHAR(32), lease_until DATETIME,
        INDEX due(enabled,next_run)
    ) DEFAULT CHARSET=utf8mb4""")
    cur.execute("""ALTER TABLE feed_sources
        ADD COLUMN IF NOT EXISTS gap_at DATETIME NULL,
        ADD COLUMN IF NOT EXISTS gap_revision BIGINT NOT NULL DEFAULT 0""")


def set_gap_reviewed(data):
    sid, revision = data.get('id'), data.get('revision')
    if (type(sid) is not int or not 0 < sid < 2**63 or
            type(revision) is not int or not 0 <= revision < 2**63):
        raise ValueError('来源或提醒序号无效')
    with get_db_connection(build_db_config()) as conn:
        cur = conn.cursor()
        cur.execute("""UPDATE feed_sources SET gap=0, gap_at=NULL
                       WHERE id=%s AND gap=1 AND gap_revision=%s""", (sid, revision))
        cleared = cur.rowcount == 1
        conn.commit()
    return dict(cleared=cleared)


def _check(url, resolve=False):
    if not isinstance(url,str) or not valid_link(url) or '#' in url:
        raise ValueError('请输入有效的 HTTP(S) 订阅地址')
    u = urlsplit(url)
    if not resolve:
        return
    allowed = {s.strip().lower() for s in os.getenv('RSS_ALLOWED_HOSTS', '').split(',')}
    addresses = []
    for addr in socket.getaddrinfo(u.hostname,u.port or (443 if u.scheme=='https' else 80),type=socket.SOCK_STREAM):
        ip = ipaddress.ip_address(addr[4][0])
        addresses.append(ip)
        if ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_unspecified or (
                not ip.is_global and u.netloc.lower() not in allowed):
            raise ValueError('内网订阅地址需在 RSS_ALLOWED_HOSTS 中明确允许主机和端口')
    if not addresses:
        raise ValueError('无法解析来源地址')
    return str(next((ip for ip in addresses if ip.version == 4), addresses[0]))


def list_feed_sources(data):
    with get_db_connection(build_db_config()) as conn:
        cur = conn.cursor(dictionary=True)
        cur.execute("""SELECT id,name,url,enabled,interval_minutes,last_success,last_error,gap,gap_at,gap_revision,next_run,last_count
                       FROM feed_sources ORDER BY id""")
        return dict(sources=cur.fetchall())


def save_feed_source(data):
    sid, name, url = data.get('id'), data.get('name'), data.get('url')
    interval, enabled = data.get('interval_minutes',10), data.get('enabled',True)
    if not isinstance(name,str) or not 1 <= len(name.strip()) <= 128 or type(enabled) is not bool:
        raise ValueError('名称需为 1–128 字')
    if type(interval) is not int or not 1 <= interval <= 10080:
        raise ValueError('采集间隔需为 1–10080 分钟')
    _check(url)
    values = (name.strip(),url,hashlib.sha256(url.encode()).digest(),enabled,interval)
    with get_db_connection(build_db_config()) as conn:
        cur = conn.cursor()
        cur.execute('SELECT id FROM feed_sources WHERE url_hash=%s',(values[2],))
        exists = cur.fetchone()
        if exists and exists[0] != sid:
            raise ValueError('订阅源已存在')
        if sid is None:
            cur.execute("""INSERT INTO feed_sources(name,url,url_hash,enabled,interval_minutes,next_run)
                           VALUES(%s,%s,%s,%s,%s,UTC_TIMESTAMP())""", values)
            sid = cur.lastrowid
        elif type(sid) is int and sid > 0:
            cur.execute('SELECT id FROM feed_sources WHERE id=%s', (sid,))
            if not cur.fetchone():
                raise ValueError('来源不存在')
            cur.execute("""UPDATE feed_sources SET snapshot=IF(url_hash=%s,snapshot,NULL),
                           name=%s,url=%s,url_hash=%s,enabled=%s,interval_minutes=%s,
                           next_run=UTC_TIMESTAMP(),ticket=NULL,lease_until=NULL WHERE id=%s""",
                        (values[2],)+values+(sid,))
        else:
            raise ValueError('来源无效')
        conn.commit()
    _wake.set()
    return dict(id=sid)


def request_feed_refresh(data):
    sid = data.get('id')
    if type(sid) is not int or sid<1:
        raise ValueError('来源无效')
    with get_db_connection(build_db_config()) as conn:
        cur = conn.cursor()
        cur.execute("SELECT enabled FROM feed_sources WHERE id=%s",(sid,))
        row = cur.fetchone()
        if not row or not row[0]:
            raise ValueError('请先启用订阅源')
        cur.execute("UPDATE feed_sources SET next_run=UTC_TIMESTAMP() WHERE id=%s",(sid,))
        conn.commit()
    _wake.set()
    return {}


def parse_feed(raw):
    text = raw.decode('utf-8-sig')
    if '<!DOCTYPE' in text.upper() or '<!ENTITY' in text.upper() or '\0' in text:
        raise ValueError('不支持包含 DTD 的订阅')
    root = ET.fromstring(text)
    posts = {}
    for node in root.findall('./channel/item'):
        url = (node.findtext('link') or '').strip()
        title = (node.findtext('title') or '').strip()
        guid = (node.findtext('guid') or url).strip() or url
        if not title or not valid_link(url) or len(title)>4096 or len(guid)>4096:
            raise ValueError('帖子缺少标题、链接或字段过长')
        raw_date = node.findtext('pubDate')
        stamp = None
        if raw_date:
            try:
                dt = parsedate_to_datetime(raw_date)
                stamp = dt.astimezone(timezone.utc).replace(tzinfo=None) if dt.tzinfo else dt
            except (TypeError,ValueError,OverflowError):
                try:
                    stamp = parse_time(raw_date)
                except (ValueError,OverflowError):
                    pass
        posts[guid] = dict(title=title,url=url,guid=guid,published_at=stamp,
                           images=extract_images(node, url))
    if not posts or len(posts)>2000:
        raise ValueError('订阅为空或超过 2000 条')
    return list(posts.values())


def _fetch(url):
    # Connect to the validated address, retaining Host and TLS SNI for virtual hosts.
    address = _check(url, True)
    u = urlsplit(url)
    options = dict(host=address, port=u.port, timeout=urllib3.Timeout(connect=5, read=15))
    if u.scheme == 'https':
        pool = urllib3.HTTPSConnectionPool(**options, server_hostname=u.hostname,
                                           assert_hostname=u.hostname, cert_reqs='CERT_REQUIRED')
    else:
        pool = urllib3.HTTPConnectionPool(**options)
    path = (u.path or '/') + ('?' + u.query if u.query else '')
    start = monotonic()
    with pool, pool.urlopen('GET', path, headers={'Host': u.netloc, 'User-Agent': 'VideoCollection/1.0'},
                            preload_content=False, redirect=False, retries=False) as response:
        if response.status != 200:
            raise ValueError(f'HTTP {response.status}，请检查订阅地址')
        body = bytearray()
        for chunk in response.stream(65536):
            body.extend(chunk)
            if monotonic() - start > 45:
                raise ValueError('订阅读取超时')
            if len(body) > 12 * 1024 * 1024:
                raise ValueError('订阅响应超过 12 MB')
        return parse_feed(body)


def invalidate_jobs():
    global _generation
    _generation += 1


def poll_once(lock):
    with lock, get_db_connection(build_db_config()) as conn:
        generation = _generation
        cur = conn.cursor(dictionary=True)
        cur.execute("""SELECT id,url,snapshot,interval_minutes,failures FROM feed_sources
                       WHERE enabled=1 AND next_run<=UTC_TIMESTAMP()
                       AND (lease_until IS NULL OR lease_until<UTC_TIMESTAMP())
                       ORDER BY next_run,id LIMIT 1 FOR UPDATE""")
        src = cur.fetchone()
        if not src:
            return False
        key = (os.urandom(16).hex(),src['id'])
        cur.execute('UPDATE feed_sources SET ticket=%s,lease_until=UTC_TIMESTAMP()+INTERVAL 5 MINUTE WHERE id=%s',key)
        conn.commit()
    try:
        posts = _fetch(src['url'])
        error = ''
    except Exception as exc:
        error = str(exc)[:180] if type(exc) is ValueError else '读取失败，请检查网络、地址和 XML 格式'
    with lock, get_db_connection(build_db_config()) as conn:
        if generation != _generation:
            return False
        cur = conn.cursor()
        cur.execute('SELECT id FROM feed_sources WHERE ticket=%s AND id=%s FOR UPDATE',key)
        if not cur.fetchone():
            return False
        delay = src['interval_minutes']
        if error:
            delay = min(delay*2**min(4,src['failures']),max(60,delay))
            cur.execute('UPDATE feed_sources SET failures=failures+1,last_error=%s WHERE id=%s',(error,key[1]))
        else:
            stats = ingest_posts(cur,key[1],posts)
            ids = [hashlib.sha256(p['guid'].encode()).hexdigest() for p in posts]
            prev = json.loads(src['snapshot'] or '[]')
            gap = bool(prev and set(prev).isdisjoint(ids))
            cur.execute("""UPDATE feed_sources SET last_success=UTC_TIMESTAMP(),snapshot=%s,
                           failures=0,last_error=%s,gap=(gap OR %s),
                           gap_at=IF(%s,UTC_TIMESTAMP(),gap_at),gap_revision=gap_revision+%s,last_count=%s WHERE id=%s""",
                        (json.dumps(ids),'部分文章标识冲突' if stats['conflicts'] else '',gap,gap,gap,stats['added'],key[1]))
        cur.execute("""UPDATE feed_sources SET ticket=NULL,lease_until=NULL,
                       next_run=UTC_TIMESTAMP()+INTERVAL %s MINUTE WHERE id=%s""",(delay,key[1]))
        conn.commit()
    return True


def start_collector(lock):
    global _started
    def run():
        while True:
            try:
                if poll_once(lock):
                    continue
            except Exception as exc:
                _log.warning('Feed worker paused (%s)',type(exc).__name__)
            _wake.wait(20)
            _wake.clear()
    with lock:
        if not _started:
            threading.Thread(target=run,name='feed-collector',daemon=True).start()
            _started = True
