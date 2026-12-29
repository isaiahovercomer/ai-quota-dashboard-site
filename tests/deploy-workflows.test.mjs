import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = name => readFileSync(`.github/workflows/${name}.yml`, 'utf8');

test('正式部署在共同鎖內同步 main 並打包實際 HEAD', () => {
  for (const name of ['deploy', 'site-health-monitor']) {
    const workflow = read(name);
    assert.match(workflow, /group: pages-production-deploy/);
    assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
    assert.match(workflow, /git fetch origin main/);
    assert.match(workflow, /git (?:switch|checkout).*origin\/main/);
    assert.match(workflow, /git archive HEAD/);
    assert.match(workflow, /git rev-parse HEAD/);
    assert.match(workflow, /cloudflare\/wrangler-action@v3/);
    assert.match(workflow, /--project-name[= ]ai-quota-dashboard-site/);
    assert.match(workflow, /--branch[= ]main/);
    assert.match(workflow, /GITHUB_STEP_SUMMARY/);
  }
});

test('巡檢只有成功寫回或無變動時才可部署', () => {
  const workflow = read('site-health-monitor');
  assert.match(workflow, /needs\.check\.outputs\.deploy_ready == 'true'/);
  assert.match(workflow, /deploy_ready=true/);
  assert.match(workflow, /\[skip ci\]/);
  assert.match(workflow, /git push origin HEAD:main/);
});
