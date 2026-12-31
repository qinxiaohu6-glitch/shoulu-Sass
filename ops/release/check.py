"""Dirtool release check. Network reads only, optional clean local fast-forward."""
import argparse
import concurrent.futures
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time

ROOT: Path
OLD: Path
URL = 'https://github.com/qinxiaohu6-glitch/shoulu-Sass.git'
SSH = 'git@github.com:qinxiaohu6-glitch/shoulu-Sass.git'
SITE = 'https://dirtool.com'
WORKER = 'product-atlas'
# PR 27 predates Worker messages. Verified against the clean deployment checkout,
# Wrangler deployment log, live version, SSR buildId and hashes of its assets.
INITIAL = ('64cde53f-2917-47cc-b775-e350be03682f',
           '33a98703a484908b19bbeff6d3ff9546c700b108',
           'd452f4d8-cc61-4955-a644-4a4c7ccd2fd7')
ASSETS = {
    '/_nuxt/BKk-G60B.js': 'b07fc0dd15ce5b9f1c5c738c7d3a4c5fa5c94e0f0f488d5a132f8ff7fe9e0283',
    '/_nuxt/entry.BxBXwprK.css': 'd462ea3f99ceb633599815c55809a42bf712d7d6e3ec1f4cca84005222348eca',
}
ENV = {k: v for k, v in os.environ.items() if not k.startswith('GIT_')}
ENV.update(PATH='/usr/local/bin:' + os.environ.get('PATH', '/usr/bin:/bin'),
           GIT_TERMINAL_PROMPT='0', WRANGLER_SEND_METRICS='false', CI='true')

def require(ok, message):
    if not ok:
        raise RuntimeError(message)

def run(cwd, *args):
    proc = subprocess.run(args, cwd=cwd, env=ENV, capture_output=True,
                          stdin=subprocess.DEVNULL, timeout=75)
    require(proc.returncode == 0, f'{cwd.name} {Path(args[0]).name} {args[1]} failed ({proc.returncode})')
    return proc.stdout

def git(cwd, *args):
    return run(cwd, 'git', *args).decode().strip()

def get(path):
    return run(ROOT, 'curl', '-fsS', '--compressed', '--max-time', '22', '--retry', '1',
               '-H', 'Cache-Control: no-cache', SITE + path)

def cf(*args):
    return json.loads(run(ROOT/'nuxt', './node_modules/.bin/wrangler', *args,
                          '--name', WORKER, '--json'))

def origin():
    out = git(ROOT, 'ls-remote', '--exit-code', URL, 'refs/heads/main')
    require(re.fullmatch(r'[0-9a-f]{40}\s+refs/heads/main', out), 'Invalid GitHub response')
    return out.split()[0]

def production():
    current = max(cf('deployments', 'list'), key=lambda d: d['created_on'])
    versions = current['versions']
    require(len(versions) == 1 and versions[0]['percentage'] == 100, 'Split Worker deployment')
    version = versions[0]['version_id']
    if version == INITIAL[0]:
        return INITIAL
    data = cf('versions', 'view', version)
    note = (data.get('annotations') or {}).get('workers/message', '')
    # The Dec 30 admin release used a short note. Confirmed from its deployment log and original assets.
    if version == '54cd2369-24bc-4860-a5f8-9326c2b0b466' and note == 'DirTool 400c3bc: show new submissions in admin queues':
        return version, '400c3bcf8430d68ea22756d417f3733edb9ec2e8', '5f018731-cabe-4065-8d93-7eb1a4f8634d'
    match = re.fullmatch(r'git=([0-9a-f]{40}) build=([0-9a-f-]{36})', note or '')
    require(match, f'Unverified Worker {version}. Check its original build and deployment log.')
    return version, *match.groups()

def checkout(path):
    require(git(path, 'remote', 'get-url', 'origin') in (URL, SSH), f'Wrong origin: {path}')
    require(git(path, 'rev-parse', '--show-toplevel') == str(path), f'Wrong directory: {path}')
    require(git(path, 'branch', '--show-current') == 'main', f'Active development branch: {path}')
    require(git(path, 'rev-parse', '--abbrev-ref', '@{upstream}') == 'origin/main', f'Wrong upstream: {path}')
    require(not git(path, 'status', '--porcelain', '-uall'), f'Local edits: {path}')
    require(not any((path/'.git'/name).exists() for name in
                    ('MERGE_HEAD','CHERRY_PICK_HEAD','REVERT_HEAD','rebase-merge','rebase-apply',
                     'BISECT_START','sequencer','index.lock')), f'Git operation in progress: {path}')
    require(all(line.startswith('H ') for line in git(path,'ls-files','-v').splitlines()),
            f'Hidden index changes: {path}')
    return git(path, 'rev-parse', 'HEAD')

def live_build(pool, manifest, home, expected):
    delays = (10, 25, 40)
    for attempt in range(len(delays) + 1):
        manifest_id = json.loads(manifest.result())['id']
        html = home.result().decode()
        match = re.search(r'\bbuildId:"([0-9a-f-]{36})"', html)
        home_id = match.group(1) if match else None
        if manifest_id == expected and home_id == expected:
            return html
        if attempt < len(delays):
            time.sleep(delays[attempt])
            manifest = pool.submit(get, '/_nuxt/builds/latest.json')
            home = pool.submit(get, '/')
    raise RuntimeError(f'已重试 {len(delays)} 次，线上构建仍不一致。预期 {expected}，'
                       f'首页 {home_id or "未识别"}，构建清单 {manifest_id}。')

def check(sync):
    paths = (ROOT, OLD)
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        remote = pool.submit(origin)
        release = pool.submit(production)
        manifest = pool.submit(get, '/_nuxt/builds/latest.json')
        home = pool.submit(get, '/')
        target = remote.result()
        print('GitHub', target)
        version, commit, build = release.result()
        print('Worker', version, '100%', 'git', commit, 'build', build)
        require(commit == target, 'GitHub and production differ')
        html = live_build(pool, manifest, home, build)
        if version == INITIAL[0]:
            checks = {p: pool.submit(get, p) for p in ASSETS}
            for p, digest in ASSETS.items():
                require(p in html and hashlib.sha256(checks[p].result()).hexdigest() == digest,
                        'Changed production asset ' + p)
    heads = {p: checkout(p) for p in paths}
    for p in paths:
        print(p, heads[p])
        if sync and (heads[p] != target or git(p,'rev-parse','origin/main') != target):
            git(p, 'fetch', '--no-tags', '--no-recurse-submodules', URL,
                'refs/heads/main:refs/remotes/origin/main')
        require(git(p,'rev-parse','origin/main') == target, 'Outdated origin/main: ' + str(p))
        if heads[p] != target:
            require(sync, 'Local main differs: ' + str(p))
            git(p, 'merge-base', '--is-ancestor', heads[p], target)
    if any(h != target for h in heads.values()):
        require(origin() == target and production() == (version, commit, build), 'Release changed')
        for p in paths:
            if heads[p] != target:
                require(checkout(p) == heads[p], 'New local edits')
                git(p, 'merge', '--ff-only', '--no-overwrite-ignore', target)
                print('Fast-forwarded', p, target)
    require(all(checkout(p) == target for p in paths), 'Recheck local worktrees')
    print('OK: clean main, GitHub, active Worker and live Nuxt release agree')

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sync', action='store_true')
    try:
        args = parser.parse_args()
        ROOT = Path(git(Path.cwd(), 'config', '--get', 'dirtool.primaryCheckout'))
        OLD = Path(git(Path.cwd(), 'config', '--get', 'dirtool.secondaryCheckout'))
        require(ROOT.is_absolute() and OLD.is_absolute() and ROOT != OLD, 'Invalid release checkout paths')
        check(args.sync)
    except (OSError, RuntimeError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as err:
        sys.exit('STOP: ' + str(err))
