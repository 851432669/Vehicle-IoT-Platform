import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createVex, imagePurl} from '../security/create-vex.mjs';
const approval = JSON.parse(await fs.readFile(new URL('../security/approval.json', import.meta.url), 'utf8'));
const image = 'ghcr.io/example/backend@sha256:' + '1'.repeat(64);

/** 放行范围仅包含批准的两项、指定镜像与指定组件；不会吞掉其他漏洞。 */
test('assessment is scoped to approved CVEs, image digest and component version', () => {
  const vex = createVex(approval, approval.backendTree, imagePurl(image), new Date('2026-11-10T01:00:00Z'));
  assert.deepEqual(vex.statements.map(x => x.vulnerability.name), ['CVE-2026-47884', 'CVE-2026-47890']);
  for (const item of vex.statements) {
    assert.equal(item.products[0]['@id'], imagePurl(image));
    assert.deepEqual(item.products[0].subcomponents, [{'@id': 'pkg:maven/org.springframework/spring-webmvc@6.2.19'}]);
  }
});

/** 代码改变、评估到期或浮动镜像都不能沿用此前放行。 */
test('assessment fails closed after code changes or expiry', () => {
  assert.throws(() => createVex(approval, 'changed', imagePurl(image)), /Backend changed/);
  assert.throws(() => createVex(approval, approval.backendTree, imagePurl(image), new Date(approval.expiresAt)), /expired/);
  assert.throws(() => imagePurl('backend:latest'), /immutable/);
});
