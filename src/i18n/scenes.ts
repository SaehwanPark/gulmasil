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
  golden_abyss: {
    opening: [
      '보물왕의 장례가 끝난 지 백 년. 오늘도 보고에서 갓 찍은 금화가 쏟아진다. 다섯 구역을 내려가 마지막 금고에서 돈줄을 찾아보자.',
      'The Treasure King was buried a century ago. Fresh coins still spill from his vaults. Descend through five regions and trace the gold to the last safe.',
    ],
    area: {
      1: [
        '황금 광산의 곡괭이에 쪽지가 감겨 있다. “한 자루만 더 캐고 집에 가자.” 날짜는 석 달 전이다.',
        'A note around a pickaxe in the gold mine reads, “One more sack, then home.” It’s three months old.',
      ],
      5: [
        '지하 도시의 간판이 반짝인다. “마지막 한 자루!” 진열대 밑을 들추니 똑같은 검이 궤짝 가득 쌓였다.',
        'A sign glitters in the merchant city. “Last blade in stock!” Beneath the rack, a crate brims with identical swords.',
      ],
      9: [
        '미궁의 저울에 금화가 한 닢씩 떨어진다. 추가 내려갈 때마다 천장에 박힌 별이 하나씩 꺼진다.',
        'In the labyrinth, coins drop one by one onto a scale. Each time the pan sinks, another star in the ceiling goes dark.',
      ],
      13: [
        '왕들의 금고에 장부가 남았다. 전쟁이 길어질수록 금화 수는 늘고, 그 옆의 ‘해 뜨는 시간’은 짧아졌다.',
        'A ledger in the royal vaults tracks the war. As the coin count climbs, the hours of daylight in the next column dwindle.',
      ],
      17: [
        '심연의 보고 바닥에 뜨거운 금이 흐른다. 금줄기는 모조리 빈 왕좌를 향한다.',
        'Hot gold runs across the floor of the deep treasury. Every stream flows toward an empty throne.',
      ],
      20: [
        '금이 해골을 감싸더니 보물왕의 얼굴이 된다. “한 닢만 더.” 왕 뒤에 마지막 금고가 있다.',
        'Gold wraps a skull in the face of the Treasure King. “One more coin.” The last safe lies behind him.',
      ],
    },
    finding: [
      '금고 안에 지하 마을의 태양에서 떼어 낸 빛이 갇혀 있다. 빛 한 줄기가 틀에 닿자 금화가 찍힌다. 틀 밑에 새긴 국명은 ‘해울’. 이름을 적어 출구로 가자.',
      'The safe holds a sliver of light stolen from the underground village’s sun. A ray strikes a die and out drops a coin. The die bears the name of a kingdom called Haeul. Copy it down and find the exit.',
    ],
    ending: [
      '지도 장인이 해울을 찾다 칼자국을 짚는다. 누군가 왕국 하나를 통째로 긁어냈다. 옛 교역로를 따라 잊힌 왕국을 찾자.',
      'The cartographer traces a knife mark where Haeul should be. Someone scraped an entire kingdom off the map. Follow the old trade road to the Forgotten Kingdom.',
    ],
  },
  forgotten_kingdom: {
    opening: [
      '지도에서 긁혀 나간 왕국 해울. 옛 교역로를 따라 왕의 성채에 들어가자. 지하 마을의 태양을 꺼낸 자가 여기 살았다.',
      'Haeul has been scraped off the map. Follow the old trade road to the king’s citadel. Whoever took the underground village’s sun once lived here.',
    ],
    area: {
      fk_entrance: [
        '갈림길 이정표가 남아 있다. 한쪽에는 곡식과 곡괭이, 다른 쪽에는 왕관과 묘비. 광산과 묘지 중 한 길을 고르자.',
        'A fork in the road. Grain and a pickaxe mark one sign, a crown and a headstone the other. Choose the mine or the royal tombs.',
      ],
      fk_mine_1: [
        '갱도에 해울 왕실의 곡식 포대가 쌓였다. 포대 안에는 지하 광부가 답례로 담은 은광석이 한 줌씩 들어 있다.',
        'Grain sacks from the royal granaries of Haeul line the tunnel. The miners below tucked a handful of silver ore into each empty sack for the return trip.',
      ],
      fk_mine_2: [
        '마지막 운임표에는 광석 대신 ‘성소 받침대를 들 인부 여덟’이라고 적혔다.',
        'The last freight order crosses out ore and calls for eight hands to lift the shrine’s plinth.',
      ],
      fk_crypt_1: [
        '왕실 묘지 첫 묘비에는 두 상인이 나란히 새겨졌다. “해울의 밀을 지하로, 지하의 쇳돌을 해울로.”',
        'Two merchants share a stone in the royal cemetery. “Wheat from Haeul to the depths. Iron ore from the depths to Haeul.”',
      ],
      fk_crypt_2: [
        '묘지기 일지에 왕실 장례가 한 번 취소된 까닭이 적혔다. 빈 영구차를 성소로 보내라는 명이 났다.',
        'The keeper records a cancelled royal funeral. The king had ordered the empty hearse sent to the shrine.',
      ],
      fk_lake: [
        '물에 잠긴 선착장. 침수된 사원으로 간 배의 밧줄이 아직 여기 묶여 있다. 돌아올 길이 있다.',
        'A mooring rope still connects the drowned pier to a boat at the Sunken Temple. There is a way back.',
      ],
      fk_sunken_temple: [
        '사공의 기도문이다. “배신자라 해도 좋습니다. 왕의 짐이 배에 오르기 전에 아이들을 건너편에 내려놓게 해 주십시오.”',
        'A ferryman’s prayer. “Let them call me a traitor. Just let me land the children on the far bank before the king’s cargo comes aboard.”',
      ],
      fk_city: [
        '빈 시장 바닥에 ‘문을 연 서기 미루를 잡아라’라는 방이 나뒹군다. 그 아래 비밀 금고로 향하는 화살표가 그려져 있다.',
        'A torn notice in the market reads, “Arrest Miru, the clerk who opened the gates.” An arrow underneath points to a secret vault.',
      ],
      fk_secret_vault: [
        '미루가 숨긴 통행증 뒷면에 아이들 이름이 빼곡하다. “그날 내가 열어 둔 건 피란문이었어.”',
        'The back of a pass Miru hid here is crowded with children’s names. “The gate I left open that day was the way out for refugees.”',
      ],
      fk_barracks: [
        '병영에 남은 급료 봉투가 모두 비었다. 마지막 봉투에는 빛나는 금가루가 조금 묻었다.',
        'Every pay envelope in the barracks is empty. A trace of gold dust clings to the last one.',
      ],
      fk_royal_gate: [
        '왕도의 관문에 두 마을의 조약이 걸렸다. “지하의 태양을 함께 지킨다.” 전비가 바닥나자 해울 왕실은 이 조항을 찢고 성소의 마력원을 빼냈다.',
        'A treaty hangs at the royal gate. “Together we shall guard the sun below.” When the war chest ran dry, the crown tore out that clause and seized the shrine’s power core.',
      ],
      fk_crimson_cathedral: [
        '대성당의 지도에는 해울을 지우라는 왕명이 칼끝으로 박혀 있다.',
        'A royal order is pinned to the cathedral map with a knife. Erase Haeul.',
      ],
      fk_royal_gardens: [
        '정원사가 생울타리를 길러 왕도를 가렸다. 왕의 명령은 ‘세상에서 해울을 지울 것’.',
        'The gardener grew a hedge across the royal road. The king’s instructions were to erase Haeul from the world.',
      ],
      fk_kings_citadel: [
        '옥좌의 타락한 왕이 운송장을 움켜쥐고 있다. 마력원이 어디로 갔는지 밝혀내자.',
        'The fallen king clutches a waybill on his throne. Find out where the core went.',
      ],
    },
    finding: [
      '왕이 놓친 운송장에 북부 영주의 인장이 선명하다. “황금 주조에 쓴 빛을 제외한 마력원 본체, 인수 완료.” 운송장을 챙겨 탈출하자.',
      'The waybill slips from the king’s hand. Under the northern lord’s seal it reads, “Power core received, less the light spent minting gold.” Carry the waybill to the exit.',
    ],
    ending: [
      '왕국을 감춰도 수레바퀴 자국까지 지우지는 못했다. 마력원을 넘겨받은 영주를 찾아 북쪽 안개를 향한다.',
      'The king hid a kingdom but could not erase the wagon tracks. Follow them north into the mist after the lord who took the core.',
    ],
  },
};

/** 장면별로 번역을 함께 보관한다. 문구가 없는 장소는 빈 제목도 표시하지 않는다. */
export function sceneLine([id, kind, place]: Discovery, language: Language) {
  const script = scripts[id];
  const line = kind === 'area' ? script?.area[place] : script?.[kind];
  return line?.[language === 'ko' ? 0 : 1];
}
