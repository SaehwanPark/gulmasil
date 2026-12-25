import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseAllDocuments } from 'yaml';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, ENGINE_VERSION } from '../src/engine/index.ts';

describe('런타임 버전 계약', /** 배포 메타데이터와 실제 탐험 상태에 서로 다른 버전을 남기는 회귀를 잡는다. */ () => {
  it('패키지 및 잠금 파일과 일치하는 버전을 새 런에 기록한다',
    /** 패키지와 잠금 파일을 실제로 읽어 엔진 상수와 새 탐험의 버전에 대조한다. */
    () => {
      const content = getNodeContentPack();
      const run = createNewRun(
        'runtime-version-contract',
        content,
        undefined,
        'crypt_relic',
        'warrior',
      );

      const manifest: unknown = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
      const lockfile: unknown = parseAllDocuments(readFileSync(new URL('../pnpm-lock.yaml', import.meta.url), 'utf8'))[0]?.toJSON();
      expect(manifest).toMatchObject({ version: ENGINE_VERSION });
      expect(lockfile).toMatchObject({ lockfileVersion: expect.any(String) });
      expect(run.version).toBe(ENGINE_VERSION);
    });
});
