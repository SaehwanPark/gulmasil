import type { Discovery } from '../application/chronicle.ts';
import type { Episode } from '../application/episodes.ts';
import type { Language } from './language.ts';

type Line = readonly [ko: string, en: string];

interface Script {
  readonly opening: Line;
  readonly area: Readonly<Record<string, Line>>;
  readonly finding: Line;
  readonly return?: Line;
  readonly ending: Line;
}

/** 층 번호 또는 그래프의 현재 노드에서만 읽는다. 공개 기록에 없는 방과 경로는 추론하지 않는다. */
const scripts: Partial<Record<Episode, Script>> = {
  deep_campaign: {
    opening: [
      '「공동묘지에서 죽은 이들이 걸어 나옵니다. 사례금은 적지만 굴에서 찾은 건 다 가지셔도 좋습니다.」 납골당에서 성소까지 세 수호자를 뚫고 원인을 찾아오자.',
      '“The dead are walking out of the village graveyard. The pay is small, but keep whatever you find.” Get past three guardians and find out what stirred the dead.',
    ],
    area: {
      1: [
        '잊힌 납골당에 발자국이 두 갈래다. 곁방에서 보급품을 찾을까, 아래층 계단으로 갈까?',
        'Two trails in the Forgotten Crypt. Search side rooms for supplies or head for the stairs?',
      ],
      5: [
        '포자 동굴에 빈 수레가 뒤집혀 있다. 바퀴 자국은 깊고, 짐을 묶던 밧줄은 말끔히 잘렸다.',
        'An empty cart lies overturned in the Spore Caverns. Deep ruts. Cleanly cut ropes.',
      ],
      9: [
        '흑요석 성소의 봉인이 안쪽부터 갈라졌다. 틈에서 공동묘지의 축축한 흙냄새가 난다.',
        'The seal of the Obsidian Shrine split from within. The cracks smell of wet graveyard soil.',
      ],
      12: [
        '성소 깊은 곳, 수호자가 부서진 봉인을 지키고 있다. 마지막 관문을 열자.',
        'Deep in the shrine, a guardian still watches over the broken seal. Open the last gate.',
      ],
    },
    finding: [
      '수호자 뒤에 빈 받침대가 있다. 홈에 낀 금가루를 털자 왕실 문장이 드러난다. 누군가 먼저 다녀갔다. 이제 출구로.',
      'An empty plinth stands behind the guardian. Brush away the gold dust and a royal crest appears. Someone got here first. Find the exit.',
    ],
    ending: [
      '촌장이 사례금으로 건넨 동전에 같은 문장이 있다. “이 금화요? 보물왕의 보고에서 왔지요.” 다음 행선지는 황금의 심연이다.',
      'The village elder pays you with a coin bearing the very same crest. “This? It came from the Treasure King’s vaults.” Next stop, the Golden Abyss.',
    ],
  },
};

/** 장면별로 번역을 함께 보관한다. 문구가 없는 장소는 빈 제목도 표시하지 않는다. */
export function sceneLine([id, kind, place]: Discovery, language: Language) {
  const script = scripts[id];
  const line = kind === 'area' ? script?.area[place] : script?.[kind];
  return line?.[language === 'ko' ? 0 : 1];
}
