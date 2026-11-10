import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';

/** 仅为已审查代码树生成限期评估；任何后端改动或到期均要求重新审阅。 */
export function createVex(approval, backendTree, productPurl, now = new Date()) {
  if (backendTree !== approval.backendTree) throw Error('Backend changed: review Spring applicability again');
  if (now >= new Date(approval.expiresAt)) throw Error('Spring applicability review expired');
  return {
    '@context': 'https://openvex.dev/ns/v0.2.0',
    '@id': 'https://github.com/851432669/Vehicle-IoT-Platform/security/assessment/' + backendTree,
    author: 'G-BOS deployment review, approved by project owner',
    timestamp: now.toISOString(),
    version: 1,
    statements: approval.statements.map(item => ({
      vulnerability: {name: item.cve},
      products: [{'@id': productPurl, subcomponents: [{'@id': approval.component}]}],
      status: 'not_affected',
      justification: 'vulnerable_code_not_in_execute_path',
      impact_statement: item.reason + ' Reassessment deadline: ' + approval.expiresAt
    }))
  };
}

/** 使用实际镜像digest限定产品，不生成跨版本或跨应用的通用忽略列表。 */
export function imagePurl(image) {
  const match = /^([a-z0-9.:/_-]+)@(sha256:[a-f0-9]{64})$/.exec(image);
  if (!match) throw Error('An immutable backend image is required');
  const [, repository, digest] = match;
  return `pkg:oci/${repository.split('/').at(-1)}@${encodeURIComponent(digest)}?repository_url=${encodeURIComponent(repository)}`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const approval = JSON.parse(await fs.readFile(new URL('./approval.json', import.meta.url), 'utf8'));
  const tree = execFileSync('git', ['rev-parse', 'HEAD:Web/G-BOS 2.0/backend'], {encoding: 'utf8'}).trim();
  const vex = createVex(approval, tree, imagePurl(process.env.GBOS2_BACKEND_IMAGE));
  await fs.writeFile(process.argv[2], JSON.stringify(vex, null, 2) + '\n');
}
