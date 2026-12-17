import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createGulmasilMcpServer } from '../tools/mcp-server.ts';

const ItemSchema = z.object({ id: z.string() });
const EquipmentPreviewObservationSchema = z.object({
  currentNodeId: z.string().nullable(),
  visiblePortals: z.array(z.object({ id: z.string() })),
  reforgeEnabled: z.boolean(),
  reforgeShards: z.number().nullable(),
  visibleForge: z.object({ id: z.string() }).nullable(),
  forgeHere: z.object({ id: z.string() }).nullable(),
  equipmentPreviews: z.array(z.object({ itemId: z.string() })),
  player: z.object({ inventory: z.array(ItemSchema) }),
  visibleGroundItems: z.array(z.object({ item: ItemSchema })),
  visibleShop: z
    .object({
      stock: z.array(z.object({ item: ItemSchema, sold: z.boolean() })),
    })
    .nullable(),
  shopHere: z
    .object({
      stock: z.array(z.object({ item: ItemSchema, sold: z.boolean() })),
    })
    .nullable(),
  pendingBossReward: z
    .object({ choices: z.array(ItemSchema) })
    .nullable(),
});
const McpToolResultSchema = z.object({
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
});

describe('MCP equipment preview observation',
  /** 장비 수치 미리보기가 시야 밖 물품의 존재를 드러내지 않는지 MCP 응답으로 확인한다. */
  () => {
    it('returns previews alongside only player-visible equipment candidates',
      /** 관찰에 나온 후보 ID를 독립적으로 구성해 모든 미리보기가 그 안에 있는지 검사한다. */
      async () => {
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        const server = createGulmasilMcpServer();
        const client = new Client({ name: 'equipment-preview-contract', version: '1.0.0' });

        await server.connect(serverTransport);
        await client.connect(clientTransport);
        try {
          const result = await client.callTool({
            name: 'new_run',
            arguments: {
              seed: 'mcp-equipment-preview-contract',
              scenarioId: 'crypt_relic',
              classId: 'warrior',
            },
          });
          const parsedResult = McpToolResultSchema.safeParse(result);
          expect(parsedResult.success).toBe(true);
          if (!parsedResult.success) return;
          const responseText = parsedResult.data.content.find(
            /** 여러 콘텐츠 블록에서 검증할 JSON 텍스트를 찾는다. */
            (block) => block.type === 'text',
          );
          if (!responseText?.text) {
            throw new Error('MCP new_run did not return its observation as text.');
          }

          const parsed = z
            .object({ observation: EquipmentPreviewObservationSchema })
            .safeParse(JSON.parse(responseText.text));
          expect(parsed.success).toBe(true);
          if (!parsed.success) return;

          const observation = parsed.data.observation;
          const visibleCandidateIds = new Set([
            ...observation.player.inventory.map(/** 가방 개체를 공개 후보에 포함한다. */ (item) => item.id),
            ...observation.visibleGroundItems.map(/** 공개된 바닥 물품의 개체 ID를 모은다. */ (ground) => ground.item.id),
            ...(observation.visibleShop?.stock.map(/** 화면에 알려진 상점의 재고 ID를 추린다. */ (entry) => entry.item.id) ?? []),
            ...(observation.pendingBossReward?.choices.map(/** 보상 대기 중 공개한 선택지 ID를 더한다. */ (item) => item.id) ?? []),
          ]);
          expect(
            observation.equipmentPreviews.every(/** 후보 집합 밖의 물품이 미리보기로 노출되면 실패한다. */ (preview) =>
              visibleCandidateIds.has(preview.itemId),
            ),
          ).toBe(true);
          expect(observation).toMatchObject({
            currentNodeId: null, visiblePortals: [], reforgeEnabled: false,
            reforgeShards: null, visibleForge: null, forgeHere: null,
          });

          const hubResult = McpToolResultSchema.parse(await client.callTool({
            name: 'new_run',
            arguments: { seed: 'mcp-route-contract', scenarioId: 'seven_citadels' },
          }));
          const hubText = hubResult.content[0]?.text;
          if (!hubText) throw new Error('성채 거점 관찰이 누락되었습니다.');
          const hubPayload: unknown = JSON.parse(hubText);
          const { observation: hub } = z.object({
            observation: EquipmentPreviewObservationSchema.loose(),
          }).parse(hubPayload);
          expect(hub.currentNodeId).toBe('sc_hub');
          expect(hub.reforgeShards).toBe(0);
          expect(hub.visiblePortals).toContainEqual({ id: 'sc_hub-portal-1-sc_steel_1' });
          expect(hub.forgeHere).toBeNull();
          expect(hub).not.toHaveProperty('rewardHistory');
          expect(hub).not.toHaveProperty('pendingMajorRewards');
        } finally {
          await Promise.all([client.close(), server.close()]);
        }
      });
  });
