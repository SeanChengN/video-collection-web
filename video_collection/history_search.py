"""Read-only movie comparison, version tags and manual processing decisions."""
from collections import defaultdict
import re
from .database import build_db_config, get_db_connection
from .history_store import extract_codes, normalize_code, folded


def init_schema(cursor):
    cursor.execute("""CREATE TABLE IF NOT EXISTS version_keywords (
        id BIGINT AUTO_INCREMENT PRIMARY KEY, keyword VARCHAR(80) UNIQUE NOT NULL,
        enabled BOOLEAN NOT NULL DEFAULT 1
    ) DEFAULT CHARSET=utf8mb4""")
    cursor.execute("INSERT IGNORE INTO version_keywords(keyword) VALUES('LTX')")
    cursor.execute("""CREATE TABLE IF NOT EXISTS processing_state (
        code VARCHAR(64) NOT NULL, version_id BIGINT NOT NULL,
        processed BOOLEAN NOT NULL, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY(code,version_id), FOREIGN KEY(version_id) REFERENCES version_keywords(id)
    )""")


def list_version_keywords(data):
    with get_db_connection(build_db_config()) as conn:
        cur = conn.cursor(dictionary=True)
        cur.execute('SELECT id,keyword,enabled FROM version_keywords ORDER BY id')
        return dict(keywords=cur.fetchall())


def save_version_keyword(data):
    kid, word, enabled = data.get('id'), data.get('keyword'), data.get('enabled')
    if not isinstance(word, str) or not 1 <= len(word.strip()) <= 80 or type(enabled) is not bool:
        raise ValueError('请输入 1–80 字的版本关键词')
    with get_db_connection(build_db_config()) as conn:
        cur = conn.cursor()
        if kid is None:
            cur.execute("INSERT INTO version_keywords(keyword,enabled) VALUES(%s,%s) ON DUPLICATE KEY UPDATE enabled=%s",
                        (word.strip(), enabled, enabled))
        else:
            number(kid)
            cur.execute('UPDATE version_keywords SET enabled=%s WHERE id=%s', (enabled, kid))
        conn.commit()
    return {}


def number(value, limit=2**63-1):
    if type(value) is not int or not 1 <= value <= limit:
        raise ValueError('无效的分页或标识')
    return value


def _loose(code):
    return re.sub(r'-0+(?=\d)', '-', code)


def _catalog(cur):
    exact, similar = defaultdict(set), defaultdict(set)
    cur.execute('SELECT title FROM movies')
    for title, in cur:
        codes = extract_codes(title)
        for code in codes:
            if len(codes) == 1:
                exact[code].add(title)
            similar[_loose(code)].add(title)
    return exact, similar


def _groups(cur, data, details):
    query = data.get('query', '')
    if not isinstance(query, str) or len(query) > 256:
        raise ValueError('查询词过长')
    query = folded(query.strip())
    vid, sid = data.get('version_id'), data.get('source_id')
    if vid not in (None, ''):
        number(vid)
    if sid not in (None, ''):
        number(sid)
    collection, status = data.get('collection'), data.get('processed')
    if collection and collection not in ['collected','unmatched','ambiguous','unknown'] or status and status not in ['yes','no']:
        raise ValueError('筛选条件无效')
    exact, similar = _catalog(cur)
    cur.execute("SELECT id,keyword FROM version_keywords WHERE enabled=1 ORDER BY id")
    words = [(i, w, folded(w)) for i,w in cur]
    cur.execute('SELECT code,version_id FROM processing_state WHERE processed=1')
    done = set(cur.fetchall())
    groups, posts = {}, []
    sql = """SELECT p.title,p.url,p.published_at,s.name,COALESCE(c.code,''),
                    (SELECT COUNT(*) FROM post_codes t WHERE t.post_id=p.id)
             FROM feed_posts p JOIN feed_sources s ON s.id=p.source_id
             LEFT JOIN post_codes c ON c.post_id=p.id WHERE 1=1"""
    params = []
    if sid:
        sql += ' AND p.source_id=%s'
        params.append(sid)
    if details:
        sql += " AND COALESCE(c.code,'')=%s"
        params.append(data.get('code',''))
    cur.execute(sql+' ORDER BY p.published_at DESC,p.id DESC', tuple(params))
    for title,url,dt,source,code,ncodes in cur:
        text = folded(title)
        if query not in text:
            continue
        matches = exact.get(code, set())
        candidates = similar.get(_loose(code), set())
        state = ('ambiguous' if ncodes != 1 else 'collected' if len(matches)==1
                 else 'ambiguous' if candidates else 'unmatched')
        if collection and state != collection:
            continue
        versions = [dict(id=i, keyword=w, processed=(code,i) in done) for i,w,key in words if key in text]
        if not versions:
            versions = [dict(id=0, keyword='未识别', processed=False)]
        versions = [v for v in versions if (not vid or v['id']==vid)
                    and (not status or v['processed']==(status=='yes'))]
        if not versions:
            continue
        stamp = dt.isoformat()+'Z' if dt else None
        if details:
            posts.append(dict(title=title,url=url,published_at=stamp,source_name=source,code=code,versions=versions))
            continue
        g = groups.setdefault(code,dict(code=code,collection=state,matched_titles=sorted(matches or candidates),
                                         count=0,latest=stamp,versions=[],multiple=False))
        g['count'] += 1
        if ncodes != 1:
            g.update(multiple=True,collection='ambiguous')
        for v in versions:
            if v not in g['versions']:
                g['versions'].append(v)
    return posts if details else list(groups.values())


def _search(data, details=False):
    page = number(data.get('page',1))
    size = number(data.get('per_page',20),100)
    if details and (not isinstance(data.get('code'),str) or len(data['code'])>64):
        raise ValueError('请选择番号')
    with get_db_connection(build_db_config()) as conn:
        rows = _groups(conn.cursor(),data,details)
    return {'total':len(rows), 'posts' if details else 'groups':rows[(page-1)*size:page*size]}


def search_history(data):
    return _search(data)


def list_history_posts(data):
    return _search(data, True)


def set_processed(data):
    items, flag = data.get('items'), data.get('processed')
    if type(flag) is not bool or not isinstance(items,list) or not 1 <= len(items) <= 500:
        raise ValueError('请选择 1–500 个番号和版本')
    keys = set()
    for item in items:
        if not isinstance(item,dict) or not isinstance(item.get('code'),str) or not normalize_code(item['code']):
            raise ValueError('番号无效')
        keys.add((normalize_code(item['code']),number(item.get('version_id'))))
    with get_db_connection(build_db_config()) as conn:
        cur = conn.cursor()
        for code, vid in sorted(keys):
            cur.execute("""SELECT p.title,k.keyword FROM post_codes c JOIN feed_posts p ON p.id=c.post_id
                           JOIN version_keywords k ON k.id=%s AND k.enabled=1 WHERE c.code=%s
                           AND (SELECT COUNT(*) FROM post_codes t WHERE t.post_id=p.id)=1""",(vid,code))
            if not any(folded(w) in folded(title) for title,w in cur.fetchall()):
                raise ValueError('版本或番号已变化，请刷新后再试')
        cur.executemany("""INSERT INTO processing_state(code,version_id,processed) VALUES(%s,%s,%s)
                         ON DUPLICATE KEY UPDATE processed=VALUES(processed)""",[(c,v,flag) for c,v in sorted(keys)])
        changed = len(keys)
        conn.commit()
    return dict(updated=changed)
