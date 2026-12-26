"""Offline, public HTTPS only. Chromium never runs in a request or on the Worker."""
import asyncio
import hashlib
import io
import os
from pathlib import Path
import re
import runpy
from urllib.parse import urlsplit, urljoin
from urllib.robotparser import RobotFileParser

from PIL import Image, ImageStat
from playwright.async_api import async_playwright, TimeoutError as BrowserTimeout

sources = runpy.run_path(str(Path(__file__).with_name("product-sources.py")))
resolve = sources["public_address"]
HOST = re.compile(r"[a-z0-9.-]+\.[a-z]{2,63}")
STOP = re.compile(
    r"just a moment|verify (you|that you)|are you (a )?(human|robot)|security (check|verification)|"
    r"access denied|forbidden|domain (is )?for sale|buy this domain|domain has expired|"
    r"checking your browser|404.{0,15}not found|page not found|site can.t be reached|bad gateway|"
    r"attention required|internal server error|an error occurred|application error|"
    r"captcha verification|please enable javascript|sign in to continue|安全验证|人机验证|网站已关闭|无法访问", re.I)
# These sites require an editorial check before including a screenshot in a public gallery.
REVIEW = re.compile(r"berrycam|adult|nsfw|porn|nudify|undress|naked|18\+|sex chat|random video chat|live cam|video chat with girls|\bdating\b|strangers|peachchat|camtalk|thundrchat|rosechats|vibcall|go1v1call|1 on 1 video|mielachat|callfreechat", re.I)
STORES = {"apps.apple.com", "play.google.com", "chromewebstore.google.com", "itunes.apple.com"}


def homepage(raw):
    u = urlsplit(raw)
    host = (u.hostname or "").encode("idna").decode()
    if u.scheme not in ("http","https") or u.username is not None or u.password is not None or u.port or not HOST.fullmatch(host):
        raise ValueError("invalid URL")
    if host in STORES:
        raise ValueError("store listing")
    if host == "dirtool.com" or host.endswith(".dirtool.com"):
        raise ValueError("self")
    return "https://" + host + (u.path or "/")


def policy_for(link):
    policy = RobotFileParser()
    root = urlsplit(link).hostname.removeprefix("www.")
    policy.parse(sources["read"](urljoin(link, "/robots.txt"), root)[1].splitlines())
    return policy


async def tunnel(reader, writer):
    """Resolve and pin a public address for *each* TLS connection, including subresources."""
    upstream = None
    try:
        headers = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 8)
        host = re.fullmatch(rb"CONNECT ([a-z0-9.-]+):443 HTTP/1\.[01]", headers.split(b"\r\n")[0])
        if not host or not HOST.fullmatch(name := host[1].decode()) or name.endswith((".local",".internal",".localhost")):
            return
        ip = await asyncio.to_thread(resolve, name)
        remote, upstream = await asyncio.wait_for(asyncio.open_connection(ip,443), 8)
        writer.write(b"HTTP/1.1 200 Connection established\r\n\r\n")
        async def pipe(src, dst):
            while data := await asyncio.wait_for(src.read(65536), 25):
                dst.write(data)
                await dst.drain()
            dst.close()
        await asyncio.gather(pipe(reader, upstream), pipe(remote, writer))
    except Exception:
        pass  # Chromium reports failed navigation. An optional subresource may be unavailable.
    finally:
        if upstream:
            upstream.close()
        writer.close()


def compress(data):
    im = Image.open(io.BytesIO(data)).convert("RGB")
    if im.size != (1440,900) or ImageStat.Stat(im.convert("L")).stddev[0] < 9:
        raise ValueError("blank")
    for quality in (82,68,52):
        buf = io.BytesIO()
        im.save(buf, "WEBP", quality=quality, method=4)
        if buf.tell() <= 260000:
            if buf.tell() < 4500:
                raise ValueError("low detail")
            return buf.getvalue()
    raise ValueError("oversize")


async def capture(browser, link, policy):
    root = urlsplit(link).hostname.removeprefix("www.")
    def allowed(url):
        u = urlsplit(url)
        return (u.scheme == "https" and not u.port and u.username is None
                and (u.hostname or "").removeprefix("www.") == root
                and policy.can_fetch(sources["AGENT"],url))
    if not allowed(link):
        raise ValueError("robots")
    context = await browser.new_context(viewport={"width":1440,"height":900}, locale="en-US",
        accept_downloads=False, service_workers="block", reduced_motion="reduce")
    try:
        page = await context.new_page()
        async def route(r):
            req = r.request
            if (req.method not in ("GET","HEAD") or req.resource_type in ("media","websocket","eventsource")
                    or not req.url.startswith("https://")
                    or (req.is_navigation_request() and (req.frame != page.main_frame or not allowed(req.url)))):
                await r.abort()
            else:
                await r.continue_()
        await context.route("**/*",route)
        response = await page.goto(link,wait_until="domcontentloaded",timeout=23000)
        if not response or response.status != 200 or "text/html" not in response.headers.get("content-type",""):
            raise ValueError("HTTP "+str(response.status if response else 0))
        try:
            await page.wait_for_load_state("load",timeout=4500)
        except BrowserTimeout:
            pass
        await page.wait_for_timeout(1400)
        if not allowed(page.url):
            raise ValueError("redirect")
        text = (await page.locator("body").inner_text(timeout=3000)).strip()
        title = await page.title()
        if not title.strip() or len(text)<90 or STOP.search(title+" "+text[:400]):
            raise ValueError("challenge or empty")
        if REVIEW.search(title+" "+text[:600]):
            raise ValueError("manual review")
        if await page.locator('dialog[open]:visible, [aria-modal="true"]:visible').count():
            raise ValueError("modal overlay")
        data = await page.screenshot(type="png",animations="disabled",timeout=14000)
        if not allowed(page.url):
            raise ValueError("redirect")
        return await asyncio.to_thread(compress, data)
    finally:
        await context.close()


async def run(rows, folder, workers=4):
    folder.mkdir(parents=True, exist_ok=True)
    server = await asyncio.start_server(tunnel, "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]
    async with server, async_playwright() as pw:
        browser = await pw.chromium.launch(executable_path=os.getenv("DIRTOOL_CHROME"), chromium_sandbox=True,
            proxy={"server":f"http://127.0.0.1:{port}","bypass":"<-loopback>"},
            args=["--disable-quic","--force-webrtc-ip-handling-policy=disable_non_proxied_udp"])
        gate = asyncio.Semaphore(workers)
        async def one(row):
            async with gate:
                slug = row["slug"]
                try:
                    if not re.fullmatch("[a-z0-9_-]+",slug) or REVIEW.search(slug.replace("-"," ")):
                        raise ValueError("manual review")
                    link = homepage(row["url"])
                    policy = await asyncio.wait_for(asyncio.to_thread(policy_for, link), 22)
                    image = await asyncio.wait_for(capture(browser,link,policy), 40)
                    name = hashlib.sha256(image).hexdigest()[:24] + ".webp"
                    (folder/name).write_bytes(image)
                    result = {"file":name}
                except Exception as e:
                    result = {"error":type(e).__name__+" "+str(e).split("\n")[0][:100]}
                print(slug, result, flush=True)
                return {**row, **result}
        try:
            return await asyncio.gather(*(one(r) for r in rows))
        finally:
            await browser.close()
