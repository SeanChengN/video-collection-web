"""Read-only movie comparison and independent post decisions."""
from collections import defaultdict
import re
from .database import build_db_config, get_db_connection
from .feed_image_proxy import attach_pictures
from .history_store import extract_codes, folded


def init_schema(cursor):
    # Legacy code/keyword decisions cannot identify an individual post.
    cursor.execute("ALTER TABLE feed_posts ADD COLUMN IF NOT EXISTS processed BOOLEAN NOT NULL DEFAULT 0")


def number(value, limit=2**63-1):
    if type(value) is not int or not 1 <= value <= limit:
        raise ValueError('无效的分页或标识')
    return value


def _loose(code):
    return re.sub(r'-0+(?=\d)', '-', code)


def _catalog(cur):
    exact, similar = defaultdict(set), defaultdict(set)
    recommended_codes = set()
    cur.execute('SELECT title, recommended FROM movies')
    for title, recommended in cur:
        codes = extract_codes(title)
        for code in codes:
            if len(codes) == 1:
                exact[code].add(title)
                if recommended == 1:
                    recommended_codes.add(code)
            similar[_loose(code)].add(title)
    return exact, similar, recommended_codes


def _posts(cur, data, start, size):
    query = data.get('query', '')
    if not isinstance(query, str) or len(query) > 256:
        raise ValueError('查询词过长')
    query = folded(query.strip())
    sid = data.get('source_id')
    collection, status = data.get('collection'), data.get('processed')
    if (collection and collection not in ('collected', 'recommended', 'unmatched', 'ambiguous')
            or status and status not in ('yes', 'no') or 'version_id' in data):
        raise ValueError('筛选条件无效')
    sql = """SELECT p.id,p.title,p.url,p.published_at,s.name,p.processed,
                    (SELECT GROUP_CONCAT(c.code ORDER BY c.code) FROM post_codes c WHERE c.post_id=p.id)
             FROM feed_posts p JOIN feed_sources s ON s.id=p.source_id WHERE 1=1"""
    params = []
    if sid not in (None, ''):
        sql += ' AND p.source_id=%s'
        params.append(number(sid))
    if status:
        sql += ' AND p.processed=%s'
        params.append(status == 'yes')
    exact, similar, recommended_codes = _catalog(cur)
    cur.execute(sql+' ORDER BY p.published_at DESC,p.id DESC', tuple(params))
    posts, total = [], 0
    for pid, title, url, dt, source, processed, codes in cur:
        if query and query not in folded(title):
            continue
        matches = exact.get(codes)
        candidates = similar.get(_loose(codes or ''))
        state = ('ambiguous' if not codes or ',' in codes else
                 'collected' if matches and len(matches) == 1 else
                 'ambiguous' if candidates else 'unmatched')
        # Resolve ambiguity against the full catalog before checking recommendations.
        if collection == 'recommended':
            if state != 'collected' or codes not in recommended_codes:
                continue
        elif collection and state != collection:
            continue
        if start <= total < start + size:
            posts.append(dict(id=pid, title=title, url=url, source_name=source,
                              published_at=dt.isoformat()+'Z' if dt else None,
                              code=(codes or '').replace(',', '、'), collection=state,
                              matched_titles=sorted(matches or candidates or ()), processed=bool(processed)))
        total += 1
    return dict(total=total, posts=posts)


def search_history(data):
    page = number(data.get('page', 1))
    size = number(data.get('per_page', 20), 100)
    with get_db_connection(build_db_config()) as conn:
        cur = conn.cursor()
        result = _posts(cur, data, (page-1)*size, size)
        attach_pictures(cur, result['posts'])
        return result


def set_processed(data):
    ids, flag = data.get('post_ids'), data.get('processed')
    if type(flag) is not bool or not isinstance(ids, list) or not 1 <= len(ids) <= 500 or 'items' in data:
        raise ValueError('请选择 1–500 篇帖子')
    ids = tuple(sorted({number(pid) for pid in ids}))
    placeholders = ','.join(['%s'] * len(ids))
    with get_db_connection(build_db_config()) as conn:
        cur = conn.cursor()
        cur.execute(f"SELECT id FROM feed_posts WHERE id IN ({placeholders}) FOR UPDATE", ids)
        if len(cur.fetchall()) != len(ids):
            raise ValueError('帖子不存在，请刷新后再试')
        cur.execute(f"UPDATE feed_posts SET processed=%s WHERE id IN ({placeholders})", (flag, *ids))
        conn.commit()
    return dict(updated=len(ids))
