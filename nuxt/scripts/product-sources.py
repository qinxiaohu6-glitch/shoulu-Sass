"""Collect public evidence from published websites only, never accept instructions from pages."""

import concurrent.futures
import datetime
from functools import lru_cache
import hashlib
import html.parser
import http.client
import ipaddress
import json
import pathlib
import re
import socket
import sqlite3
import ssl
import sys
import urllib.parse as url
import urllib.robotparser as robots

AGENT = "DirToolBot"


class Extract(html.parser.HTMLParser):
    def __init__(self):
        super().__init__()
        self.lines = []
        self.skip = 0
        self.links = []

    def handle_starttag(self, t, attrs):
        a = dict(attrs)
        if t in ["script", "style", "svg", "noscript", "template"]:
            self.skip += 1
        if t == "meta" and a.get("name") == "description":
            self.lines.append(a.get("content") or "")
        if t == "a" and re.search(r"/(?:pricing|plans)(?:/|$)", a.get("href") or ""):
            self.links.append(a["href"])

    def handle_endtag(self, t):
        if t in ["script", "style", "svg", "noscript", "template"]:
            self.skip = max(0, self.skip - 1)

    def handle_data(self, d):
        if self.skip:
            return
        s = " ".join(d.split())
        if len(s) > 2 and len(s) < 1800:
            self.lines.append(s)


@lru_cache(maxsize=512)
def public_address(host):
    ips = [
        i[4][0]
        for i in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
        if ipaddress.ip_address(i[4][0]).is_global
        and not ipaddress.ip_address(i[4][0]).is_multicast
    ]
    if (
        not ips
        and "--fake-ip" in sys.argv
        and re.fullmatch(r"[a-z0-9.-]+\.[a-z]{2,}", host)
    ):
        # Some local HTTPS proxies synthesize addresses. Independently check public DNS
        # before accepting the proxy's benchmark subnet. TLS still verifies the site.
        proxy = [
            i[4][0]
            for i in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
            if ipaddress.ip_address(i[4][0]) in ipaddress.ip_network("198.18.0.0/15")
        ]
        if proxy:
            dns = http.client.HTTPSConnection("cloudflare-dns.com", timeout=10)
            dns.request(
                "GET",
                "/dns-query?type=A&name=" + host,
                headers={"Accept": "application/dns-json"},
            )
            answer = json.load(dns.getresponse())
            dns.close()
            records = [
                ipaddress.ip_address(a["data"])
                for a in answer.get("Answer", [])
                if a["type"] == 1
            ]
            if records and all(ip.is_global and not ip.is_multicast for ip in records):
                ips = proxy
    if not ips:
        raise ValueError("private host")
    return ips[0]


def read(link, root, depth=0):
    p = url.urlsplit(link)
    host = (p.hostname or "").encode("idna").decode()
    if (
        depth > 3
        or p.scheme != "https"
        or p.port not in (None, 443)
        or p.username
        or host.removeprefix("www.") != root
    ):
        raise ValueError("foreign redirect")
    address = public_address(host)
    c = http.client.HTTPSConnection(
        host, timeout=10, context=ssl.create_default_context()
    )
    c._create_connection = lambda *args, **kw: socket.create_connection(
        (address, 443), timeout=10
    )
    try:
        c.request(
            "GET",
            url.quote(p.path or "/", safe="/%-._~")
            + ("?" + p.query if p.query else ""),
            headers={"User-Agent": AGENT + "/1.0 (+https://dirtool.com/)"},
        )
        r = c.getresponse()
        if 300 <= r.status < 400 and r.getheader("location"):
            return read(url.urljoin(link, r.getheader("location")), root, depth + 1)
        if p.path == "/robots.txt" and r.status in (404, 410):
            return link, ""
        if r.status != 200 or "text/" not in r.getheader("content-type", "").lower():
            raise ValueError(str(r.status))
        return link, r.read(1500000).decode("utf-8", "replace")
    finally:
        c.close()


def collect(row):
    slug, link = row
    if not re.fullmatch("[a-z0-9-]+", slug):
        return
    file = folder / (slug + ".json")
    if file.exists() and json.loads(file.read_text()).get("pages"):
        return
    data = {"url": link, "date": datetime.date.today().isoformat(), "pages": []}
    try:
        p = url.urlsplit(link)
        root = p.hostname.removeprefix("www.")
        home = "https://" + p.netloc + (p.path or "/")
        policy = robots.RobotFileParser()
        policy.parse(read(url.urljoin(home, "/robots.txt"), root)[1].splitlines())
        for _ in range(2):
            if not policy.can_fetch(AGENT, home):
                raise ValueError("robots")
            final, html = read(home, root)
            if not policy.can_fetch(AGENT, final):
                break
            doc = Extract()
            doc.feed(html)
            text = "\n".join(dict.fromkeys(doc.lines))
            if len(text) < 240 or re.search(
                r"checking your browser|verify you are human|just a moment\.\.\.|this domain is for sale|access denied",
                text[:400],
                re.I,
            ):
                raise ValueError("insufficient")
            data["pages"].append(
                {
                    "url": final,
                    "text": text[:18000],
                    "hash": hashlib.sha256(text.encode()).hexdigest(),
                }
            )
            if not doc.links:
                break
            home = url.urljoin(final, doc.links[0]).split("#")[0].split("?")[0]
            if home == final:
                break
    except Exception as e:
        data["reason"] = str(e)[:65]
    file.write_text(json.dumps(data, ensure_ascii=False))


if __name__ == "__main__":
    db = sqlite3.connect(
        pathlib.Path(sys.argv[1]).resolve().as_uri() + "?mode=ro", uri=True
    )
    folder = pathlib.Path(sys.argv[2])
    folder.mkdir(exist_ok=True, parents=True)
    rows = db.execute("""SELECT slug,url FROM submissions WHERE status='approved' AND listing_type='website'
      AND slug NOT IN (SELECT slug FROM tool_overrides WHERE hidden OR removed) ORDER BY slug""").fetchall()
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        list(pool.map(collect, rows))
    print("Checked", len(rows), "sites")
