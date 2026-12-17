import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { checkAgents } from '../tools/check-agents';

const registration = '[demo](.agents/skills/demo/SKILL.md)';
const skill = '---\nname: demo\ndescription: Test skill\n---\n';

it.each([
  ['', skill, 'register exactly once'],
  [registration, skill.replace('demo', 'other'), 'invalid name'],
  [registration, skill + 'npm run obsolete', 'unknown npm script'],
  [registration, skill + '[guide](../../../missing.md)', 'missing link'],
  [registration, skill + '[guide](../../../AGENTS.md#obsolete)', 'missing heading'],
])('rejects stale agent contracts (%s, %s)',
  /** 임시 저장소에 잘못된 등록·명령·링크를 하나씩 만들고 실패해도 생성한 폴더를 정리한다. */
  (guide, body, reason) => {
    const root = mkdtempSync(join(tmpdir(), 'gulmasil-guide-'));
    try {
      mkdirSync(join(root, '.agents/skills/demo'), { recursive: true });
      writeFileSync(join(root, 'package.json'), '{"scripts":{}}');
      writeFileSync(join(root, 'AGENTS.md'), guide);
      writeFileSync(join(root, '.agents/skills/demo/SKILL.md'), body);
      expect(/** 오류를 던지는 지침 검사 자체를 감싸 사례별 거부 사유를 비교한다. */ () => checkAgents(root)).toThrow(reason);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
