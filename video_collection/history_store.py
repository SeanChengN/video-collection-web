"""Shared normalization and idempotent RSS / TSV ingestion."""
import csv
import hashlib
import io
import json
import re
import unicodedata
from datetime import datetime, timezone, timedelta
from urllib.parse import urlsplit

from .database import build_db_config, get_db_connection

HEADER = ['番号', '原始标题', '原帖链接', '发布时间', '文章ID']
CODE = re.compile(r'(?<![A-Z0-9])([A-Z][A-Z0-9]{0,31}-[0-9]{1,16})(?![A-Z0-9])')
CST = timezone(timedelta(hours=8))


def init_schema(cursor):
    cursor.execute("""CREATE TABLE IF NOT EXISTS feed_posts (
        id BIGINT AUTO_INCREMENT PRIMARY KEY, source_id BIGINT NOT NULL,
        title TEXT NOT NULL, url TEXT NOT NULL, published_at DATETIME NULL,
        first_seen DATETIME DEFAULT CURRENT_TIMESTAMP, last_seen DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX by_source (source_id, published_at)
    ) DEFAULT CHARSET=utf8mb4""")
    cursor.execute("ALTER TABLE feed_posts ADD COLUMN IF NOT EXISTS image_urls MEDIUMTEXT NULL")
    cursor.execute("""CREATE TABLE IF NOT EXISTS feed_post_ids (
        source_id BIGINT NOT NULL, kind VARCHAR(10) NOT NULL, digest BINARY(32) NOT NULL,
        post_id BIGINT NOT NULL, PRIMARY KEY(source_id,kind,digest),
        FOREIGN KEY(post_id) REFERENCES feed_posts(id)
    )""")
    cursor.execute("""CREATE TABLE IF NOT EXISTS post_codes (
        post_id BIGINT NOT NULL, code VARCHAR(64) NOT NULL, original VARCHAR(128) NOT NULL,
        PRIMARY KEY(post_id,code), INDEX by_code(code),
        FOREIGN KEY(post_id) REFERENCES feed_posts(id)
    ) DEFAULT CHARSET=utf8mb4""")


def folded(value):
    return re.sub('[‐‑‒–—−﹣]', '-', unicodedata.normalize('NFKC', value).upper())


def normalize_code(value):
    code = folded(value.strip())
    return code if CODE.fullmatch(code) else ''


def extract_codes(title):
    return list(dict.fromkeys(CODE.findall(folded(title))))


def valid_link(link):
    try:
        u = urlsplit(link)
        return (len(link) <= 4096 and u.scheme in ('http', 'https') and u.hostname
                and u.username is None and not re.search(r'[\s\\\x00-\x1f]', link)
                and u.port != 0)
    except ValueError:
        return False


def parse_time(raw):
    if not raw:
        return None
    dt = datetime.fromisoformat(raw)
    if not dt.tzinfo:
        dt = dt.replace(tzinfo=CST)
    dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
    if dt.year < 1000:
        raise ValueError()
    return dt


def identities(post):
    for kind in ('url', 'guid', 'article'):
        if post.get(kind):
            yield kind, hashlib.sha256(post[kind].encode('utf-8')).digest()


def ingest_posts(cursor, source_id, posts, preview=False):
    counts = dict(added=0, duplicates=0, conflicts=0)
    seen = {}
    for index, post in enumerate(posts, 1):
        keys = list(identities(post))
        matches = set()
        for kind, digest in keys:
            if (kind, digest) in seen:
                matches.add(seen[kind, digest])
            else:
                cursor.execute('SELECT post_id FROM feed_post_ids WHERE source_id=%s AND kind=%s AND digest=%s',
                               (source_id, kind, digest))
                row = cursor.fetchone()
                if row:
                    matches.add(row[0])
        if len(matches) > 1:
            counts['conflicts'] += 1
            continue
        pid = next(iter(matches), -index)
        if matches:
            counts['duplicates'] += 1
        else:
            counts['added'] += 1
        if not preview:
            fields = (post['title'], post['url'], post['published_at'])
            if not matches:
                cursor.execute('INSERT INTO feed_posts(title,url,published_at,source_id) VALUES(%s,%s,%s,%s)',
                               fields + (source_id,))
                pid = cursor.lastrowid
            elif 'guid' in post:
                cursor.execute("""UPDATE feed_posts SET title=%s,url=%s,published_at=COALESCE(%s,published_at),
                               last_seen=CURRENT_TIMESTAMP WHERE id=%s""", fields + (pid,))
            if post.get('images'):
                cursor.execute('UPDATE feed_posts SET image_urls=%s WHERE id=%s',
                               (json.dumps(post['images'], ensure_ascii=False), pid))
            if not matches or 'guid' in post:
                title = post['title']
                candidates = {}
                for match in CODE.finditer(folded(title)):
                    raw = title[match.start():match.end()]
                    code = match.group()
                    candidates[code] = raw if normalize_code(raw) == code else code
                if post.get('code'):
                    candidates[post['code']] = post['original']
                if matches:
                    cursor.execute('DELETE FROM post_codes WHERE post_id=%s', (pid,))
                for code, original in candidates.items():
                    cursor.execute('INSERT INTO post_codes(post_id,code,original) VALUES(%s,%s,%s)',
                                   (pid, code, original))
            for kind, digest in keys:
                cursor.execute("""INSERT INTO feed_post_ids(source_id,kind,digest,post_id)
                               VALUES(%s,%s,%s,%s) ON DUPLICATE KEY UPDATE post_id=post_id""",
                               (source_id, kind, digest, pid))
        for key in keys:
            seen[key] = pid
    return counts


def _import(data, preview):
    source_id, text = data.get('source_id'), data.get('text')
    if type(source_id) is not int or source_id <= 0 or not isinstance(text, str) or len(text) > 2000000:
        raise ValueError('请选择订阅源，文件不超过 200 万字符')
    reader = csv.reader(io.StringIO(text.lstrip('\ufeff')), delimiter='\t', quoting=csv.QUOTE_NONE)
    if next(reader, []) != HEADER:
        raise ValueError('首行应使用制表符分隔：' + '、'.join(HEADER))
    posts, errors = [], []
    for line, row in enumerate(reader, 2):
        if line > 5001:
            raise ValueError('每批最多 5000 条')
        if not row:
            continue
        try:
            raw, title, url, stamp, article = (x.strip() for x in row)
            code = normalize_code(raw)
            found = extract_codes(title)
            if (not code or not title or not valid_link(url) or len(title) > 4096 or len(article) > 1024
                    or (found and found != [code])):
                raise ValueError()
            posts.append(dict(original=raw, code=code, title=title, url=url,
                              published_at=parse_time(stamp), article=article))
        except (ValueError, OverflowError):
            errors.append(dict(line=line, message='五列格式、编号与标题、原帖链接或时间不正确'))
    if not posts and not errors:
        raise ValueError('没有数据行')
    digest = hashlib.sha256(f'{source_id}:{text}'.encode('utf-8')).hexdigest()
    if not preview and (errors or digest != data.get('digest')):
        raise ValueError('请修正错误并重新预览')
    with get_db_connection(build_db_config()) as conn:
        cur = conn.cursor()
        cur.execute('SELECT id FROM feed_sources WHERE id=%s', (source_id,))
        if not cur.fetchone():
            raise ValueError('来源不存在')
        stats = ingest_posts(cur, source_id, posts, preview)
        if not preview:
            if stats['conflicts']:
                raise ValueError('文章标识和链接冲突，已取消导入')
            conn.commit()
    return dict(**stats, errors=errors, digest=digest)


def preview_history_import(data):
    return _import(data, True)


def confirm_history_import(data):
    return _import(data, False)
