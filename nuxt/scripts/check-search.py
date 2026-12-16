"""Strict post-build assertions for a crawl produced by seo-audit.py."""

import collections
import json
import pathlib
import random
import re
import sys
import urllib.request

base, path, out = sys.argv[1:4]
if not re.fullmatch(r"http://127\.0\.0\.1:\d+", base):
    raise ValueError("Use the local test build")
data = json.loads(pathlib.Path(path).read_text())
pages = data["pages"]
dest = pathlib.Path(out)
dest.mkdir(parents=True, exist_ok=True)
origin = "https://dirtool.com"
links = data["sources"]
assert not data["bad"], str(list(data["bad"].items())[:10])
assert not data["mismatch"], str(data["mismatch"][:10])
maps = data["maps"]
assert set(maps["/sitemap.xml"]) == {
    origin + "/sitemap-" + x + ".xml"
    for x in ["core", "products", "categories", "alternatives"]
}
urls = [v for p, sub in maps.items() if p != "/sitemap.xml" for v in sub]
assert len(urls) == len(set(urls))
for v in urls:
    r = pages[v[len(origin) :]]
    assert set(links[v[len(origin) :]]) - {"sitemap"}, "Orphan listing " + v
    assert (
        r["canonical"] == [v]
        and "?" not in v
        and "noindex" not in r["robots"]
        and r["status"] == 200
    ), v
with (dest / "sample-50.tsv").open("w") as out:
    print("URL\tHTTP\tCanonical", file=out)
    for v in random.Random(20261216).sample(sorted(urls), 50):
        r = pages[v[len(origin) :]]
        print(v, r["status"], r["canonical"][0], sep="\t", file=out)


def request(p):
    with urllib.request.urlopen(base + p, timeout=30) as r:
        assert r.geturl() == base + p
        return r.read().decode()


count = collections.Counter()
for p in set(links) | set(data["tests"]):
    doc = pages[p]
    assert doc["status"] == 200, p
    if p in data["tests"]:
        assert doc.get("canonical") == [origin + p.split("?")[0]], p
    if "canonical" not in doc:
        continue
    assert not doc.get("wrongOrigin"), p
    assert not doc["errors"], (p, doc["errors"])
    if "?" in p and "noindex" not in doc["robots"]:
        raise ValueError("indexable filter " + p)
    if "?" in p and doc["canonical"] and any("?" in c for c in doc["canonical"]):
        raise ValueError("canonical " + p)
    if "?" in p:
        continue
    if re.fullmatch(r"/(zh/)?(products|apps)/[a-z0-9_-]+", p) and not p.endswith(
        "/submit"
    ):
        assert {"SoftwareApplication", "BreadcrumbList"} <= set(doc["types"]), p
        count["software"] += 1
        if doc.get("offer"):
            count["offers"] += 1
    if re.fullmatch(r"/(zh/)?alternatives/[a-z0-9_-]+", p):
        assert {"ItemList", "FAQPage", "BreadcrumbList"} <= set(doc["types"]), p
        count["alternatives"] += 1
robots = request("/robots.txt")
for agent in [
    "GPTBot",
    "OAI-SearchBot",
    "ClaudeBot",
    "PerplexityBot",
    "Google-Extended",
    "Applebot-Extended",
]:
    assert "User-agent: " + agent in robots
for rule in [
    "Disallow: /api/",
    "Disallow: /admin",
    "Disallow: /*?*",
    "Sitemap: " + origin + "/sitemap.xml",
]:
    assert rule in robots
for p in ["/llms.txt", "/llms-full.txt"]:
    body = request(p)
    assert body.startswith("# DirTool") and not re.search(r"<[^>]+>", body)
    assert "## Comparisons" in body and "/alternatives/" in body
    if p == "/llms-full.txt":
        refs = re.findall("^- Directory: (.*)$", body, re.M)
        assert refs and len(refs) == len(set(refs))
        for field in [
            "Publisher",
            "Category",
            "Summary",
            "Features",
            "Pricing",
            "Use cases",
        ]:
            assert body.count("\n- " + field + ": ") == len(refs)
        for v in refs:
            assert (
                v.startswith(origin + "/") and pages[v[len(origin) :]]["status"] == 200
            ), v
        assert len(refs) == count["software"] - sum(
            k.startswith("/zh/products/") and "?" not in k for k in links
        )
        count["full"] = len(refs)
    count[p] = len(body.encode())
print(
    "Internal",
    len(links),
    "sitemap",
    len(urls),
    "sample",
    50,
    "schemas & Markdown",
    dict(count),
)
