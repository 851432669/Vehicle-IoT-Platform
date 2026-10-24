"""Offline integration checks in an isolated .local repository; never push to GitHub."""
import argparse
import json
import shutil
import subprocess
import uuid
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--shell', required=True)
parser.add_argument('--powershell', required=True)
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
workspace = (root / '.local' / 'git-hooks-tests' / uuid.uuid4().hex).resolve()
workspace.relative_to(root / '.local' / 'git-hooks-tests')
workspace.mkdir(parents=True)
(workspace / 'scripts' / 'hooks').mkdir(parents=True)
for name in ['install-git-hooks.ps1', 'hooks/pre-push']:
    shutil.copyfile(root / 'scripts' / name, workspace / 'scripts' / name)
checks = []


def run(*command, input=None, expected=0, env=None):
    result = subprocess.run(command, cwd=workspace, input=input, text=True, encoding='utf-8', errors='replace', capture_output=True, env=env)
    if expected is not None and result.returncode != expected:
        raise AssertionError(f'{command[0]} exited {result.returncode}: {result.stderr[:400]}')
    return result


def git(*arguments):
    return run('git', *arguments).stdout.strip()


git('init', '-q')
git('config', 'user.name', 'Offline hook test')
git('config', 'user.email', 'hook-test@example.invalid')
git('config', 'commit.gpgsign', 'false')
for number in [1, 2]:
    (workspace / 'sample.txt').write_text(str(number), encoding='utf-8')
    git('add', 'sample.txt')
    git('-c', f'core.hooksPath={workspace / "empty-hooks"}', 'commit', '-qm', f'sample {number}')
first, second = git('rev-parse', 'HEAD~1'), git('rev-parse', 'HEAD')
git('update-ref', 'refs/remotes/origin/dev', first)
(workspace / 'VERSION').write_text('9.9.9\n', encoding='utf-8')
git('add', 'VERSION')
git('-c', f'core.hooksPath={workspace / "empty-hooks"}', 'commit', '-qm', 'unauthorized version edit')
version_edit = git('rev-parse', 'HEAD')
git('switch', '--detach', second)
zero = '0' * 40


def install(role, agent=None, cwd=workspace):
    command = [args.powershell, '-NoProfile', '-File', str(cwd / 'scripts/install-git-hooks.ps1'), '-Role', role]
    if agent:
        command += ['-Agent', agent]
    run(*command)
    assert run('git', '-C', str(cwd), 'config', '--worktree', '--get', 'vehicleiot.role').stdout.strip() == role


def check(label, target, allowed, local=second, remote=zero, extra=None, batch=None, cwd=workspace):
    import os
    env = os.environ.copy()
    env.update(extra or {})
    payload = batch or f'refs/heads/source {local} {target} {remote}\n'
    # Git sends LF-delimited bytes; text=True would translate to CRLF on Windows.
    result = subprocess.run([args.shell, str(cwd / 'scripts/hooks/pre-push')], cwd=cwd, input=payload.encode('utf-8'), capture_output=True, env=env)
    assert (result.returncode == 0) == allowed, f'{label}: {result.stderr.decode("utf-8", errors="replace")}'
    checks.append(label)


check('unconfigured role is denied', 'refs/heads/dev-a/fix/1-example', False)
for agent, other_agent in [('a', 'b'), ('b', 'a')]:
    branch, other = f'dev-{agent}/fix/1-example', f'dev-{other_agent}/fix/1-example'
    install('developer', agent)
    check(f'{branch} may create assigned branch', f'refs/heads/{branch}', True)
    check(f'{branch} may fast-forward assigned branch', f'refs/heads/{branch}', True, remote=first)
    check(f'{branch} cannot push other branch', f'refs/heads/{other}', False)
    check(f'{branch} cannot push dev', 'refs/heads/dev', False)
    check(f'{branch} cannot push master', 'refs/heads/master', False)
    check(f'{branch} old bypass no longer works', 'refs/heads/dev', False, extra={'ALLOW_DEV_PUSH': '1'})
    check(f'{branch} cannot rewrite history', f'refs/heads/{branch}', False, local=first, remote=second)
    check(f'{branch} cannot delete assigned branch', f'refs/heads/{branch}', False, local=zero, remote=second)
    check(f'{branch} cannot publish a tag', 'refs/tags/v-test', False)
    check(f'{agent} cannot push fixed legacy devA', 'refs/heads/devA', False)
    check(f'{agent} must include numeric issue', f'refs/heads/dev-{agent}/fix/no-issue', False)
    check(f'{agent} cannot edit coordinator version ledger', f'refs/heads/{branch}', False, local=version_edit)
    for kind in ['feat', 'docs', 'refactor', 'test', 'chore']:
        check(f'{agent} supports {kind} tasks', f'refs/heads/dev-{agent}/{kind}/2-example', True)
install('coordinator')
assert run('git', 'config', '--worktree', '--get', 'vehicleiot.agent', expected=None).returncode == 1
checks.append('coordinator installer clears stale agent assignment')
check('coordinator may push authorized auxiliary branch', 'refs/heads/codex/task-test', True)
check('coordinator may create release tag', 'refs/tags/v-test', True)
check('coordinator cannot move an existing tag', 'refs/tags/v-test', False, remote=first)
check('coordinator cannot directly push dev', 'refs/heads/dev', False)
check('coordinator cannot directly push master', 'refs/heads/master', False)
check('coordinator cannot rewrite existing refs', 'refs/heads/codex/task-test', False, local=first, remote=second)
check('coordinator cannot delete refs', 'refs/tags/v-test', False, local=zero, remote=second)
check('batch push cannot hide a protected ref', 'unused', False, batch=f'refs/heads/source {second} refs/heads/codex/task-test {zero}\nrefs/heads/source {second} refs/heads/dev {zero}\n')
# Exercise Git's actual pre-push invocation against a local bare repository.
git('init', '--bare', '-q', 'offline-remote.git')
remote = str(workspace / 'offline-remote.git')
for label, target, allowed in [
    ('actual Git allows coordinator auxiliary push', 'codex/offline-check', True),
    ('actual Git rejects direct dev push', 'dev', False),
]:
    result = run('git', 'push', remote, f'HEAD:refs/heads/{target}', expected=None)
    assert (result.returncode == 0) == allowed
    if not allowed: assert 'pre-push:' in result.stderr
    checks.append(label)
install('developer', 'a')
for label, target, allowed in [
    ('actual Git allows assigned A task push', 'dev-a/fix/1-example', True),
    ('actual Git rejects other developer branch', 'dev-b/fix/1-example', False),
    ('actual Git rejects direct master push', 'master', False),
]:
    result = run('git', 'push', remote, f'HEAD:refs/heads/{target}', expected=None)
    assert (result.returncode == 0) == allowed
    if not allowed: assert 'pre-push:' in result.stderr
    checks.append(label)
install('coordinator')
git('branch', 'dev')
assert run('git', 'branch', 'dev/a/fix/1-example', expected=None).returncode != 0
checks.append('existing dev ref conflicts with dev/a prefix')
worker = workspace / 'worker'
git('worktree', 'add', '--detach', str(worker), 'HEAD')
(worker / 'scripts/hooks').mkdir(parents=True)
for name in ['install-git-hooks.ps1', 'hooks/pre-push']:
    shutil.copyfile(root / 'scripts' / name, worker / 'scripts' / name)
install('developer', 'a', cwd=worker)
assert git('config', '--worktree', '--get', 'vehicleiot.role') == 'coordinator'
checks.append('worker developer role does not overwrite coordinator role')
assert run('git', '-C', str(worker), 'config', '--worktree', '--get', 'vehicleiot.agent').stdout.strip() == 'a'
checks.append('worker retains its own A assignment')
check('worker permits only A namespace', 'refs/heads/dev-a/fix/2-example', True, cwd=worker)
check('worker rejects B namespace', 'refs/heads/dev-b/fix/2-example', False, cwd=worker)
check('main coordinator retains auxiliary push permission', 'refs/heads/codex/isolation-check', True)
git('config', '--worktree', 'core.hooksPath', 'custom-hooks')
result = run(args.powershell, '-NoProfile', '-File', str(workspace / 'scripts/install-git-hooks.ps1'), '-Role', 'coordinator', expected=None)
assert result.returncode != 0 and git('config', '--worktree', '--get', 'core.hooksPath') == 'custom-hooks'
checks.append('installer preserves a different hooks directory')
report = {'passed': len(checks), 'checks': checks, 'workspace': str(workspace), 'networkPushes': 0}
(workspace / 'results.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps(report, ensure_ascii=False))
