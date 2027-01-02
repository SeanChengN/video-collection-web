"""Extract ordered image links from RSS metadata without requesting article pages."""
from html.parser import HTMLParser
import re
from urllib.parse import urljoin, urlsplit, urldefrag

MAX_IMAGES = 64
_ICON = re.compile(r'(?:^|[/_.-])(?:avatar|favicon|emoji|smiley|spacer|pixel|tracking|icon|logo)(?:[/_.-]|$)', re.I)


def image_url(value, base=''):
    if not isinstance(value, str) or len(value) > 4096:
        return None
    value = value.strip()
    if not value or value.startswith('#'):
        return None
    try:
        url = urldefrag(urljoin(base, value)).url
        parsed = urlsplit(url)
        if (parsed.scheme != 'https' or not parsed.hostname or parsed.username is not None
                or parsed.port not in (None, 443) or len(url) > 4096 or '\\' in url
                or re.search(r'[\x00-\x20\x7f]', url) or _ICON.search(parsed.path)):
            return None
        parsed.hostname.encode('idna')
        return url
    except ValueError:
        return None


class _Images(HTMLParser):
    def __init__(self, base):
        super().__init__()
        self.base = base
        self.urls = {}

    def add(self, value):
        if len(self.urls) < MAX_IMAGES:
            url = image_url(value, self.base)
            if url:
                self.urls[url] = None

    def handle_starttag(self, tag, attrs):
        if tag != 'img':
            return
        fields = dict(attrs)
        if any(re.fullmatch(r'[012](?:px)?', fields.get(k) or '') for k in ('width', 'height')):
            return
        self.add(fields.get('data-src') or fields.get('data-original') or fields.get('src'))


def extract_images(item, base):
    parser = _Images(base)
    for node in item.iter():
        tag = node.tag.rsplit('}', 1)[-1]
        if tag in ('description', 'encoded') and node.text:
            try:
                parser.feed(node.text)
                parser.close()
            except (ValueError, AssertionError):
                # Malformed optional HTML must not discard an otherwise valid post.
                pass
            finally:
                parser.reset()
        elif tag == 'img':
            parser.handle_starttag(tag, node.items())
        elif tag in ('enclosure', 'thumbnail', 'content'):
            mime = node.get('type', '').lower()
            if (tag == 'thumbnail' or mime.startswith('image/') or node.get('medium') == 'image'
                    or (not mime and re.search(r'\.(?:jpe?g|png|webp|gif|avif)(?:[?#]|$)', node.get('url', ''), re.I))):
                parser.add(node.get('url'))
    return list(parser.urls)
