"""Capture missing public website screenshots offline. Writes require --publish."""
import argparse
import asyncio
from concurrent.futures import ThreadPoolExecutor
import fcntl
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import time

from homepage_shots import run

PROJECT = "dirtool-shots"
HOST = f"https://{PROJECT}.pages.dev/"
ROOT = Path(__file__).resolve().parent.parent
CLI = ROOT / "node_modules/.bin/wrangler"
PUBLIC = """SELECT slug,url,'submissions' source,shots,updated_at FROM submissions s
 WHERE status='approved' AND listing_type='website'
 AND NOT EXISTS (SELECT 1 FROM dir_tool d WHERE d.slug=s.slug)
 UNION ALL SELECT t.slug,t.url,'dir_tool',t.shots,t.updated_at
 FROM dir_tool t JOIN dir_tool_tr en ON en.slug=t.slug AND en.locale='en'
 WHERE t.status='approved' AND trim(en.name)<>''
 AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.slug=t.slug)"""
VISIBLE = "NOT EXISTS (SELECT 1 FROM tool_overrides o WHERE o.slug=p.slug AND (o.hidden OR o.removed))"
MISSING = "coalesce(trim(shots),'') IN ('','[]')"
QUERY = f"SELECT * FROM ({PUBLIC}) p WHERE {VISIBLE} AND {MISSING} ORDER BY updated_at DESC, slug"
FILE = re.compile(r"[a-f0-9]{24}\.webp")


def d1(sql):
    result = subprocess.run([CLI, "d1", "execute", "product-atlas", "--remote", "--json", "--command", sql],
                            cwd=ROOT, check=True, stdout=subprocess.PIPE, timeout=120)
    data = json.loads(result.stdout)
    if not data or not all(r.get("success") for r in data):
        raise RuntimeError("D1 did not confirm all queries")
    return [row for r in data for row in r["results"]]


def quote(s):
    if s is None:
        return "NULL"
    if "\x00" in s:
        raise ValueError("invalid SQL text")
    return "'" + s.replace("'", "''") + "'"


def statement(row, stamp, rollback=False):
    table, file = row["source"], row["file"]
    if table not in {"submissions","dir_tool"} or not FILE.fullmatch(file):
        raise ValueError("invalid target")
    installed = json.dumps([HOST+file])
    before, after = row["shots"], installed
    old, new = int(row["updated_at"]), stamp
    if rollback:
        before, after, old, new = after, before, new, old
    guard = "listing_type='website'" if table == "submissions" else "1"
    return (f"UPDATE {table} AS p SET shots={quote(after)},updated_at={new} "
            f"WHERE slug={quote(row['slug'])} AND url={quote(row['url'])} AND status='approved' AND {guard} "
            f"AND updated_at={old} AND shots IS {quote(before)} AND {VISIBLE} RETURNING slug;")


def verify(file):
    for delay in (0, 3, 8, 15):
        time.sleep(delay)
        response = subprocess.run(
            ["curl", "-q", "-fs", "--max-time", "12", "--max-filesize", "260000",
             "-w", "%{http_code}:%{content_type}", HOST + file], stdout=subprocess.PIPE)
        body, ok, tail = response.stdout.rpartition(b"200:image/webp")
        if (response.returncode == 0 and ok and not tail
                and hashlib.sha256(body).hexdigest()[:24] + ".webp" == file):
            return True
    return False


def save(file, data):
    temp = file.with_suffix(".tmp")
    temp.write_text(json.dumps(data, indent=2, ensure_ascii=False))
    temp.replace(file)


def publish(state, batch, rows, stamp):
    static = state / "static"
    static.mkdir(exist_ok=True)
    # Pages replaces the whole asset set. Never publish over an incomplete local archive.
    inventory = state / "inventory.json"
    known = set(json.loads(inventory.read_text())) if inventory.exists() else set()
    files = {p.name for p in static.glob("*.webp")}
    if not known:
        for table in ("submissions", "dir_tool"):
            if d1(f"SELECT slug FROM {table} WHERE shots LIKE '%{HOST}%' LIMIT 1"):
                raise RuntimeError("restore local inventory before publishing")
    if not known <= files or any(not FILE.fullmatch(f) for f in files):
        raise RuntimeError("restore the missing static files before publishing")
    for f in files:
        asset = static / f
        if asset.is_symlink() or hashlib.sha256(asset.read_bytes()).hexdigest()[:24]+".webp" != f:
            raise RuntimeError("restore the local image archive before publishing")
    for r in rows:
        file = r["file"]
        if not FILE.fullmatch(file):
            raise ValueError("unexpected filename")
        src = batch / file
        if hashlib.sha256(src.read_bytes()).hexdigest()[:24]+".webp" != file:
            raise ValueError("image checksum mismatch")
        shutil.copyfile(src, static/file)
        files.add(file)
    (static / "404.html").write_text("Not found")
    (static / "_headers").write_text("/*\n  Cache-Control: public, max-age=31536000, immutable\n  X-Content-Type-Options: nosniff\n")
    if any(p.is_symlink() or p.name not in files | {"_headers","404.html"} for p in static.iterdir()):
        raise ValueError("static folder contains other files")
    save(inventory, sorted(files))
    subprocess.run([CLI,"pages","deploy",static,"--branch","main","--project-name",PROJECT,"--force"],
                   cwd=state,check=True,timeout=420)
    requested = sorted({r["file"] for r in rows})
    with ThreadPoolExecutor(max_workers=6) as pool:
        live = {f for f,ok in zip(requested,pool.map(verify,requested)) if ok}
    good = [r for r in rows if r["file"] in live]
    save(batch/"verified.json", good)
    (batch/"rollback.sql").write_text("\n".join(statement(r,stamp,True) for r in good))
    written = []
    for i in range(0,len(good),28):
        chunk = good[i:i+28]
        written.extend(d1("\n".join(statement(r,stamp) for r in chunk)))
        save(batch/"applied.json",written)
    print("Uploaded",len(rows),"verified",len(good),"wrote",len(written),"backup",batch,flush=True)
    if len(good) != len(rows):
        raise RuntimeError("unverified pictures skipped")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--state",type=Path,required=True)
    parser.add_argument("--import-results",type=Path,help="verified local capture manifest and sibling shots/ directory")
    parser.add_argument("--fake-ip",action="store_true",help="validate public DNS independently on proxy networks")
    parser.add_argument("--publish",action="store_true")
    parser.add_argument("--limit",type=int,default=30)
    args = parser.parse_args()
    state = args.state.resolve()
    state.mkdir(parents=True,exist_ok=True)
    lock = (state/"running.lock").open("a")
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    stamp = int(time.time())
    batch = state/"runs"/str(stamp)
    batch.mkdir(parents=True)
    retry = state/"retry.json"
    defer = json.loads(retry.read_text()) if retry.exists() else {}
    missing = d1(QUERY)
    if args.import_results:
        previous = {(r["slug"],r["url"],r["source"]):r for r in json.loads(args.import_results.read_text())}
        rows = []
        for row in missing:
            match = previous.get((row["slug"],row["url"],row["source"]))
            if match and match.get("file"):
                file = match["file"]
                if not FILE.fullmatch(file):
                    raise ValueError("non-WebP file")
                shutil.copyfile(args.import_results.parent/"shots"/file,batch/file)
                rows.append({**row,"file":file})
            elif match and match.get("error"):
                rows.append({**row,"error":match["error"]})
    else:
        todo = [r for r in missing if defer.get(r["url"],0)<=stamp][:max(0,args.limit)]
        rows = asyncio.run(run(todo,batch,workers=3)) if todo else []
    save(batch/"results.json", rows)
    ready = [r for r in rows if r.get("file")]
    print("Missing",len(missing),"processed",len(rows),"ready",len(ready),batch,flush=True)
    if args.publish:
        for r in rows:
            if r.get("error"):
                held = any(k in r["error"] for k in ("manual review","store listing","robots","redirect","modal overlay"))
                defer[r["url"]] = stamp + (30 if held else 3)*86400
        save(retry,{url: until for url, until in defer.items() if until > stamp})
        if ready:
            publish(state,batch,ready,stamp)


if __name__ == "__main__":
    main()
