import { execFileSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { GameSession } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { isPlayerTrailEvent, type GameAction } from '../src/engine/index.ts';
import { createGulmasilMcpServer } from '../tools/mcp-server.ts';

it('같은 시드의 CLI·MCP·세션은 유효 행동과 거부를 동일하게 적용한다',
  /** 고정한 행동열을 직접 세션·MCP·CLI로 실행해 공개 관찰과 거부 목록, 사건 조회를 대조한다. */
  async () => {
    const seed = 'v2-classic-adapter-contract';
    const session = new GameSession(seed, getNodeContentPack(), undefined, 'crypt_relic', 'warrior');
    const actions: readonly GameAction[] = [
      { type: 'wait' },
      { type: 'descend' },
      { type: 'move', dir: 'e' },
      { type: 'wait' },
    ];
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = createGulmasilMcpServer();
    const client = new Client({ name: 'classic-adapter-contract', version: '1.0.0' });
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    const response = z.object({ content: z.array(z.object({ text: z.string() })) });
    /**
     * 실제 도구 응답의 첫 텍스트를 JSON으로 읽는다.
     * @throws Error - 응답이 비었거나 형식과 JSON이 올바르지 않은 경우.
     */
    const call = async (name: string, args: Record<string, unknown>): Promise<unknown> => {
      const result = response.parse(await client.callTool({ name, arguments: args }));
      const text = result.content[0]?.text;
      if (!text) throw new Error('MCP 응답이 비어 있습니다');
      return JSON.parse(text);
    };
    try {
      const { sessionId } = z.object({ sessionId: z.string() }).parse(await call('new_run', {
        seed, scenarioId: 'crypt_relic', classId: 'warrior',
      }));
      const rejections: Array<{ token: string; reason: string; message: string }> = [];
      for (const [index, action] of actions.entries()) {
        const expected = session.act(action);
        const actual = z.object({
          ok: z.boolean(),
          reason: z.string().optional(),
          message: z.string().optional(),
          events: z.array(z.unknown()).optional(),
          observation: z.unknown(),
        }).parse(await call('act', { sessionId, action }));
        expect(actual.ok).toBe(expected.ok);
        if (expected.ok) {
          expect(actual.events).toEqual(expected.events.filter(isPlayerTrailEvent));
        } else {
          expect({ reason: actual.reason, message: actual.message })
            .toEqual({ reason: expected.reason, message: expected.message });
          const token = ['wait', 'exit', 'e', 'wait'][index];
          if (!token) throw new Error('명령 토큰이 없습니다');
          rejections.push({ token, reason: expected.reason, message: expected.message });
        }
        expect(actual.observation).toMatchObject({
          seed,
          turn: expected.observation.turn,
          status: expected.observation.status,
          player: {
            id: expected.observation.player.id,
            pos: expected.observation.player.pos,
            hp: expected.observation.player.hp,
            stamina: expected.observation.player.stamina,
            mana: expected.observation.player.mana,
            stats: expected.observation.stats,
          },
          visibleEnemies: JSON.parse(JSON.stringify(expected.observation.visibleEnemies)),
          recentEvents: JSON.parse(JSON.stringify(expected.observation.recentEvents)),
        });
      }
      expect(await call('get_events', { sessionId, cursor: 0 })).toEqual(session.getPlayerEvents(0));
      const output = execFileSync(process.execPath, [
        '--import', 'tsx', 'tools/cli.ts', '--seed', seed,
        '--scenario', 'crypt_relic', '--class', 'warrior',
        '--commands', 'wait,exit,e,wait', '--json',
      ], { encoding: 'utf8' });
      const cli = z.object({ observation: z.unknown(), rejections: z.array(z.unknown()) }).parse(JSON.parse(output));
      expect(cli.observation).toEqual(JSON.parse(JSON.stringify(session.observe())));
      expect(cli.rejections).toEqual(rejections);
      expect(rejections.some(
        /** 입력열에 의도한 탈출 거부 사례가 실제로 포함됐는지 확인한다. */
        (item) => item.token === 'exit')).toBe(true);
    } finally {
      await Promise.all([client.close(), server.close()]);
    }
  });
