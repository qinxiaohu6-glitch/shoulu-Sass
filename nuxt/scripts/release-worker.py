"""Release the main DirTool Worker and verify the live version from the operator checkout."""
import fcntl
import json
import os
from pathlib import Path
import re
import subprocess
import sys


def git(*args):
    return subprocess.check_output(['git', *args], text=True).strip()


def release_commit():
    commit = git('rev-parse', '--verify', 'HEAD')
    if not re.fullmatch(r'[0-9a-f]{40}', commit) or git('branch', '--show-current') != 'main':
        raise ValueError('请从 main 发布。')
    if git('status', '--porcelain', '--untracked-files=all'):
        raise ValueError('工作区有未提交改动。')
    remote = git('ls-remote', '--exit-code', 'origin', 'refs/heads/main').split()
    if remote != [commit, 'refs/heads/main']:
        raise ValueError('本地提交与远端 main 不一致。')
    return commit


def release():
    root = Path(git('rev-parse', '--show-toplevel'))
    os.chdir(root)
    origins = ('https://github.com/qinxiaohu6-glitch/shoulu-Sass.git', 'git@github.com:qinxiaohu6-glitch/shoulu-Sass.git')
    if git('config', '--get', 'remote.origin.url') not in origins:
        raise ValueError('origin 与 DirTool 正式仓库不匹配。')
    for alias in ('dirtool-sync', 'dirtool-check'):
        git('config', '--get', 'alias.' + alias)
    lock = Path(git('rev-parse', '--git-common-dir')) / 'dirtool-release.lock'
    with lock.open('a') as handle:
        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        commit = release_commit()
        app = root / 'nuxt'
        subprocess.run(['npm', 'run', 'build:worker'], cwd=app, check=True)
        manifests = app / '.output/public/_nuxt/builds'
        build = json.loads((manifests / 'latest.json').read_text())['id']
        if not isinstance(build, str) or not re.fullmatch(r'[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}', build):
            raise ValueError('Nuxt 构建号无效。')
        if json.loads((manifests / 'meta' / (build + '.json')).read_text())['id'] != build:
            raise ValueError('两份 Nuxt 构建清单不一致。')
        if release_commit() != commit:
            raise ValueError('构建期间 Git 提交发生变化。')
        note = f'git={commit} build={build}'
        print(f'发布 product-atlas，备注 {note}', flush=True)
        subprocess.run(['./node_modules/.bin/wrangler', 'deploy', '--message', note], cwd=app, check=True)
        print('Worker 已发布，开始同步和线上核验。若此阶段失败，修正后只需重跑 git dirtool-sync && git dirtool-check。', flush=True)
        subprocess.run(['git', 'dirtool-sync'], check=True)
        subprocess.run(['git', 'dirtool-check'], check=True)


if __name__ == '__main__':
    if len(sys.argv) != 1:
        sys.exit('此命令仅用于主站正式发布，不接受附加参数。')
    try:
        release()
    except (OSError, ValueError, KeyError, TypeError, subprocess.CalledProcessError) as error:
        sys.exit(f'发布流程停止：{error}')
