import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { projectObservation } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { buildRunRecord, createNewRun, type GameEvent } from '../src/engine/index.ts';
import { createGulmasilMcpServer } from '../tools/mcp-server.ts';

const response = z.object({ content: z.array(z.object({ text: z.string() })) });
const event = z.object({ type: z.string(), actorId: z.string().optional() });
const observed = z.object({
  visibleEnemies: z.array(z.object({ id: z.string() })),
  recentEvents: z.array(event),
});

it('MCP 행동과 이벤트 커서는 적의 시야 밖 이동 좌표를 제공하지 않는다',
  /** 실제 MCP의 행동 응답과 커서 조회를 모두 읽어 시야 밖 적의 이동 좌표가 새지 않는지 검사한다. */
  async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = createGulmasilMcpServer();
    const client = new Client({ name: 'player-event-contract', version: '1.0.0' });
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    /** MCP의 텍스트 결과를 읽어 공개 정보 검사의 입력으로 변환한다. */
    const call = async (name: string, args: Record<string, unknown>): Promise<unknown> => {
      const result = response.parse(await client.callTool({ name, arguments: args }));
      const text = result.content[0]?.text;
      if (!text) throw new Error('MCP 응답에 관찰이 없습니다.');
      return JSON.parse(text);
    };
    try {
      const { sessionId } = z.object({ sessionId: z.string() }).parse(await call('new_run', {
        seed: 'qa-p-direct-ga-warrior-1',
        scenarioId: 'golden_abyss',
        classId: 'warrior',
      }));
      for (const dir of ['e', 'e', 'ne', 'ne']) {
        const step = z.object({ ok: z.boolean(), events: z.array(event) }).parse(
          await call('act', { sessionId, action: { type: 'move', dir } }),
        );
        expect(step.ok).toBe(true);
        expect(step.events).toEqual([{ type: 'moved', actorId: 'player' }]);
      }
      const observation = observed.parse(await call('observe', { sessionId }));
      expect(observation.visibleEnemies.length).toBeGreaterThan(0);
      expect(observation.recentEvents.filter(
        /** 반환된 사건 중 좌표가 드러나는 이동만 검사한다. */
        (item) => item.type === 'moved')).toHaveLength(4);

      const stream = z.object({ events: z.array(event), nextCursor: z.number() }).parse(
        await call('get_events', { sessionId, cursor: 4 }),
      );
      expect(stream).toEqual({ events: [{ type: 'moved', actorId: 'player' }], nextCursor: 5 });
    } finally {
      await Promise.all([client.close(), server.close()]);
    }
  });


it('숨은 이동 횟수는 관찰 및 탐험 기록의 최근 공개 이벤트를 바꾸지 않는다',
  /** 같은 공개 이력에 숨은 이동을 더해도 최근 사건의 길이와 내용이 같은지 대조한다. */
  () => {
    const content = getNodeContentPack();
    const base = createNewRun('public-trail-limit', content, 1);
    const publicEvents: readonly GameEvent[] = Array.from({ length: 16 },
      /** 발생 순서를 알 수 있도록 누적 금액이 다른 공개 사건을 만든다. */
      (_, index) => ({
        type: 'gold_gained',
        amount: 1,
        totalGold: index + 1,
      }));
    const hiddenMove = {
      type: 'moved',
      actorId: 'hidden-enemy',
      from: { x: 1, y: 1 },
      to: { x: 2, y: 1 },
    } satisfies GameEvent;
    const withoutMovement = { ...base, eventLog: publicEvents };
    const withMovement = {
      ...base,
      eventLog: [
        ...publicEvents.slice(0, -1),
        ...Array.from({ length: 15 }, /** 공개 이력의 표시 한도를 넘기도록 숨은 이동을 반복해서 삽입한다. */ () => hiddenMove),
        ...publicEvents.slice(-1),
      ],
    };
    expect(projectObservation(withMovement, content)).toEqual(projectObservation(withoutMovement, content));
    expect(projectObservation(withMovement, content).recentEvents).toEqual(publicEvents.slice(-14));
    expect(buildRunRecord({ ...withMovement, status: 'victory' }, content)?.recentEvents)
      .toEqual(publicEvents.slice(-15));
  });

it('서로 다른 MCP 서버의 세션 조회와 종료는 각 서버의 런에만 적용된다',
  /** 독립 서버에서 세션 ID가 같아도 조회와 삭제가 다른 서버에 영향을 주지 않는지 검사한다. */
  async () => {
    const [ownerTransport, ownerServerTransport] = InMemoryTransport.createLinkedPair();
    const [otherTransport, otherServerTransport] = InMemoryTransport.createLinkedPair();
    const ownerServer = createGulmasilMcpServer();
    const otherServer = createGulmasilMcpServer();
    const owner = new Client({ name: 'session-owner', version: '1.0.0' });
    const other = new Client({ name: 'independent-session', version: '1.0.0' });

    await ownerServer.connect(ownerServerTransport);
    await otherServer.connect(otherServerTransport);
    await owner.connect(ownerTransport);
    await other.connect(otherTransport);
    try {
      const started = response.parse(await owner.callTool({
        name: 'new_run',
        arguments: { seed: 'server-session-scope' },
      }));
      const payload = started.content[0];
      if (!payload) throw new Error('MCP 세션 식별자가 없습니다.');
      const { sessionId } = z.object({ sessionId: z.string() }).parse(JSON.parse(payload.text));
      const args = { sessionId };

      const foreign = await other.callTool({ name: 'observe', arguments: args });
      expect(foreign.isError).toBe(true);
      const ended = response.parse(await other.callTool({ name: 'end_run', arguments: args }));
      const result = ended.content[0];
      if (!result) throw new Error('MCP 세션 종료 응답이 없습니다.');
      expect(z.object({ ended: z.boolean() }).parse(JSON.parse(result.text)).ended).toBe(false);

      const stillActive = await owner.callTool({ name: 'observe', arguments: args });
      expect(stillActive.isError).toBeUndefined();
    } finally {
      await Promise.all([owner.close(), other.close(), ownerServer.close(), otherServer.close()]);
    }
  });
