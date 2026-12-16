"""Read-only recursive SSR audit. python3 scripts/seo-audit.py http://127.0.0.1:4260 audit.json [gsc.json]"""

import collections
import concurrent.futures
import gzip
import html.parser
import json
import re
import sys
import urllib.parse as url
import urllib.request as http
from xml.etree import ElementTree as XML

SITE = "https://dirtool.com"
base, dest = sys.argv[1:3]
if not re.fullmatch(r"http://127\.0\.0\.1:\d+", base):
    raise ValueError("Only a loopback origin is supported")


class NoRedirect(http.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def path(href, parent="/"):
    u = url.urlsplit(url.urljoin(SITE + parent, href))
    if u.hostname not in (
        "dirtool.com",
        "www.dirtool.com",
        "localhost",
        "127.0.0.1",
    ) or u.scheme not in ("http", "https"):
        return ""
    return (u.path or "/") + ("?" + u.query if u.query else "")


def get(p):
    req = http.Request(
        base + p,
        headers={"User-Agent": "DirToolAuditBot/1.0", "Accept-Encoding": "gzip"},
    )
    try:
        r = http.build_opener(NoRedirect).open(req, timeout=35)
    except http.HTTPError as e:
        r = e
    with r:
        b = r.read()
        return (
            r.code,
            r.headers,
            (
                gzip.decompress(b) if r.headers.get("Content-Encoding") == "gzip" else b
            ).decode("utf8", "replace"),
        )


class Doc(html.parser.HTMLParser):
    def __init__(self):
        super().__init__()
        self.skip = self.article = self.main = 0
        self.refs = set()
        self.words = self.body = self.han = 0
        self.meta = {
            "canonical": [],
            "robots": "",
            "hreflang": [],
            "types": [],
            "errors": [],
        }
        self.ld = None

    def handle_starttag(self, t, attrs):
        a = dict(attrs)
        h = a.get("href") or ""
        if t == "a" and h and not h.startswith("#"):
            self.refs.add(h)
        if t == "link" and a.get("rel") == "canonical":
            self.meta["canonical"].append(h)
        if t == "link" and a.get("hreflang"):
            self.meta["hreflang"].append(h)
        if t == "meta" and a.get("name") == "robots":
            self.meta["robots"] += a.get("content", "")
        if t in ["script", "style", "template", "noscript", "svg", "head"]:
            self.skip += 1
        if t == "article":
            self.article += 1
        if t == "main":
            self.main += 1
        if t == "script" and a.get("type") == "application/ld+json":
            self.ld = ""

    def handle_endtag(self, t):
        if t in ["script", "style", "template", "noscript", "svg", "head"]:
            self.skip -= 1
        if t == "article":
            self.article -= 1
        if t == "main":
            self.main -= 1
        if t == "script" and self.ld is not None:
            try:
                self.check(json.loads(self.ld))
            except Exception:
                self.meta["errors"].append("Invalid JSON-LD")
            self.ld = None

    def check(self, v):
        if isinstance(v, list):
            for item in v:
                self.check(item)
        if not isinstance(v, dict):
            return
        if "@graph" in v:
            self.check(v["@graph"])
        typ = v.get("@type")
        if not isinstance(typ, str):
            return
        self.meta["types"].append(typ)
        for field in {
            "SoftwareApplication": [
                "name",
                "description",
                "applicationCategory",
                "operatingSystem",
                "url",
            ],
            "ItemList": ["itemListElement"],
            "FAQPage": ["mainEntity"],
            "BreadcrumbList": ["itemListElement"],
        }.get(typ, []):
            if not v.get(field):
                self.meta["errors"].append(typ + "." + field)
        if typ == "SoftwareApplication":
            offer = v.get("offers")
            self.meta["offer"] = bool(offer)
            if offer is not None:
                if (
                    offer.get("@type") != "Offer"
                    or not isinstance(offer.get("price"), (float, int))
                    or offer["price"] < 0
                ):
                    self.meta["errors"].append("Invalid offer price")
                elif offer["price"] > 0 and not re.fullmatch(
                    "[A-Z]{3}", offer.get("priceCurrency", "")
                ):
                    self.meta["errors"].append("Invalid offer currency")
        if typ == "FAQPage" and any(
            not (i.get("name") and i.get("acceptedAnswer", {}).get("text"))
            for i in v.get("mainEntity", [])
        ):
            self.meta["errors"].append("FAQ")
        if typ in ("ItemList", "BreadcrumbList") and any(
            not (i.get("position") and (i.get("url") or i.get("item") or i.get("name")))
            for i in v.get("itemListElement", [])
        ):
            self.meta["errors"].append("list")

    def handle_data(self, d):
        if self.ld is not None:
            self.ld += d
        if self.skip:
            return
        n = len(re.findall(r"[\w'-]+", d))
        self.words += n
        if self.article and self.main:
            self.body += n
        if self.main:
            self.han += len(re.findall("[\u4e00-\u9fff]", d))


def scan(p):
    status, h, b = get(p)
    d = Doc()
    out = {"status": status}
    if h.get("location"):
        out["to"] = path(h["location"], p)
    if status == 200 and "text/html" in h.get("content-type", ""):
        d.feed(b)
        out.update(
            **d.meta,
            words=d.words,
            article=d.body,
            han=d.han,
            links=sorted(set(q for v in d.refs if (q := path(v, p)))),
        )
        out["wrongOrigin"] = [
            x
            for x in d.refs
            if re.match(r"https?://(?:www\.)?dirtool\.com(?:/|$)", x)
            and not x.startswith(SITE + "/")
        ]
    return p, out


maps = {}
locs = []


def sitemap(p):
    status, h, s = get(p)
    if status != 200:
        raise ValueError((p, status))
    root = XML.fromstring(s)
    if p in maps:
        raise ValueError("recursive sitemap")
    maps[p] = [e.text for e in root.findall("./*/{*}loc")]
    if root.tag.endswith("sitemapindex"):
        for entry in maps[p]:
            sitemap(path(entry))
    else:
        locs.extend(maps[p])


sitemap("/sitemap.xml")
sources = collections.defaultdict(set)
for v in locs:
    sources[path(v)].add("sitemap")
sources["/"].add("home")
tests = [
    "/products?" + q
    for q in ["page=2", "category=audio", "sort=latest", "tag=api", "ref=demo"]
] + [
    "/categories/audio?page=2",
    "/zh/products?sort=latest",
    "/zh/products/unionuser",
    "/zh/apps/submit",
    "/?year=2026&week=47",
    "/zh?week=2026-W47",
]
history = {
    path(v)
    for vs in (json.load(open(sys.argv[3])).values() if len(sys.argv) > 3 else [])
    for v in vs
}
pages = {}


def crawl(todo, internal):
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        while todo:
            print("batch", len(todo), "seen", len(pages), flush=True)
            if len(pages) + len(todo) > 8000:
                raise ValueError("Check URL recursion")
            nxt = set()
            for p, r in pool.map(scan, sorted(todo)):
                pages[p] = r
                if internal:
                    for q in r.get("links", []):
                        sources[q].add(p)
                        nxt.add(q)
                if r.get("to"):
                    nxt.add(r["to"])
            todo = nxt - set(pages)


crawl(set(sources), True)
crawl((history | set(tests)) - set(pages), False)
bad = {p: r["status"] for p, r in pages.items() if p in sources and r["status"] != 200}


def invalid(v):
    r = pages[path(v)]
    return (
        v != SITE + path(v)
        or "?" in v
        or r["status"] != 200
        or r.get("canonical") != [v]
        or "noindex" in r.get("robots", "")
    )


mismatch = [v for v in locs if invalid(v)]
json.dump(
    dict(
        maps=maps,
        pages=pages,
        sources={k: sorted(v) for k, v in sources.items()},
        bad=bad,
        mismatch=mismatch,
        tests=tests,
    ),
    open(dest, "w"),
    ensure_ascii=False,
)
print(
    "Internal",
    len(sources),
    "statuses",
    collections.Counter(pages[p]["status"] for p in sources),
    "sitemap",
    len(locs),
    "invalid",
    len(mismatch),
    "unique",
    len(set(locs)),
)
print(list(bad.items())[:8], mismatch[:5])
