import type { Discovery } from '../application/chronicle.ts';
import type { Episode } from '../application/episodes.ts';
import type { Language } from './language.ts';

type Line = readonly [ko: string, en: string];

interface Script {
  readonly opening: Line;
  readonly area: Readonly<Record<string, Line>>;
  readonly finding: Line;
  readonly bell?: Line;
  readonly return?: Line;
  readonly ending: Line;
}

/** 층 번호 또는 그래프의 현재 노드에서만 읽는다. 공개 기록에 없는 방과 경로는 추론하지 않는다. */
const scripts: Record<Episode, Script> = {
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
  mist_march: {
    opening: [
      '지하의 태양을 넘겨받은 북부 영주를 쫓아 안개 속에 들어왔다. 은광·왕실 납골당·폐성채 중 한 곳의 봉인을 풀고 산맥 너머 성으로 가자.',
      'The northern lord took delivery of the underground sun. Break one seal at the Silver Mine, Royal Crypt or Ruined Citadel, then cross the mountains to his castle.',
    ],
    area: {
      border: [
        '여관 벽에 세 손님이 남긴 부탁이 있다. “우린 지하에서 왔소. 마을에 해가 뜨지 않으니, 영주의 짐을 함께 찾아주시오.”',
        'Three guests left a plea on the inn wall. “We come from below. The sun no longer rises over our village. Help us track the lord’s cargo.”',
      ],
      silver: [
        '고블린 궁수가 갱목에 갈림길을 새겼다. “오늘은 광석보다 길을 캐는 날.” 측량도가 보이면 읽을지, 봉인을 향해 바로 갈지 고르자.',
        'A goblin archer carved a fork in the road on a mine support. “Mining for routes today.” Stop to read the survey if you find it, or head straight for the seal.',
      ],
      crypt: [
        '왕실 납골당에 오크 전사의 방패가 문을 떠받친다. 작은 발자국 여럿이 그 밑을 지나 밖으로 이어진다.',
        'An orc warrior’s shield props open a door in the Royal Crypt. Several sets of tiny footprints lead out beneath it.',
      ],
      ruins: [
        '잿더미 속 화염 정령의 쪽지. “마을의 마지막 불씨를 품고 왔어요. 나머지 재는 영주의 시험 포격이 남긴 겁니다.”',
        'A fire elemental left a note in the ashes. “I brought our village’s last ember. The rest of this ash came from the lord’s test shot.”',
      ],
      channel: [
        '수로 벽에 고블린 궁수가 붙인 화살깃이 젖어 있다. “수문을 열면 요새 옆으로 접근할 수 있어.”',
        'A wet arrow feather marks the goblin archer’s note. “Open the sluice to approach the fort from the side.”',
      ],
      peaks: [
        '산마루에 지하의 세 동맹이 모였다. 오크 전사는 피란길을 지키고, 고블린 궁수는 돌아갈 길을 찾고, 화염 정령은 마을의 불씨를 지킨다. 수문 요새와 산길 중 어디로 갈까?',
        'Three allies meet on the ridge. The orc warrior guards the refugees, the goblin archer scouts a way home and the fire elemental tends the village ember. Fort or mountain pass?',
      ],
      fort: [
        '수문 요새 병사들이 빛을 모으는 렌즈를 닦는다. 운송 상자마다 ‘시험 사격 후 영주에게 보고’라고 적혔다.',
        'Soldiers at the sluice fort polish lenses that gather light. Every crate bears the order “Report to the lord after the test shot.”',
      ],
      pass: [
        '산길 바위에 둥근 구멍이 뚫렸다. 녹아붙은 돌 사이에 ‘시험 사격’이라 적힌 팻말이 서 있다.',
        'A round hole cuts through the mountain pass. Beside the melted rock stands a sign marked “Test firing range.”',
      ],
      castle: [
        '영주의 포격도에 국경 마을이 표적으로 그려져 있다. 빛을 어디서 쏘려는지 영주를 쓰러뜨리고 확인하자.',
        'The lord’s gunnery chart puts the border village in the crosshairs. Defeat him and find where the shot will come from.',
      ],
    },
    finding: [
      '쓰러진 영주 곁에 이송장이 떨어졌다. “마력원 본체, 인간 요새 심장부에 설치 완료.” 영주는 지하의 빛으로 국경을 포격하려 했다. 동맹에게 알리러 성을 빠져나가자.',
      'A manifest falls beside the lord. “Power core installed at the heart of the human fortress.” He meant to shell the border with light stolen from below. Escape and warn your allies.',
    ],
    ending: [
      '성 밖에서 봉화 일곱이 차례로 타오른다. 영주가 쓰러진 틈에 마왕이 보복군을 불러 모았다. 지상의 마을을 지키러 일곱 성채로 가자.',
      'Outside the castle, seven beacons flare one by one. With the lord dead, the Demon King has summoned his lords for revenge. Reach the Seven Citadels before they burn the village above.',
    ],
  },
  seven_citadels: {
    opening: [
      '일곱 봉화 아래 마왕의 보복군이 모인다. 지상의 마을을 지키려면 원하는 네 성채에서 인장을 얻고 마왕을 쓰러뜨리자.',
      'Seven beacons call the Demon King’s army to take revenge on the village above. Claim seals from any four citadels and defeat the Demon King.',
    ],
    area: {
      sc_hub: [
        '거점에서 일곱 길의 위협과 보상을 살펴보자. 인장 넷이면 마왕의 성이 열린다. 남은 군주에게 도전할지는 그때 정하자.',
        'Compare the dangers and rewards of all seven routes at the hub. Four seals open the Demon King’s castle. You can decide then whether to challenge any remaining lords.',
      ],
      sc_bone_1: [
        '해골왕은 병사들의 등에 고향 이름을 적어 주고 있다. “국경만 넘으면 저 애들을 제 무덤에 묻어 줄 수 있어.”',
        'The Skeleton King writes a hometown on each soldier’s back. “Once we cross the border, I can lay these children in their own graves.”',
      ],
      sc_steel_1: [
        '강철 군주의 주물 틀에는 새 왕관이 식고 있다. “마왕이 전장에 나간 동안 누군가는 옥좌를 지켜야지.”',
        'A new crown cools in the Iron Lord’s mould. “Someone has to mind the throne while the Demon King is away.”',
      ],
      sc_storm_1: [
        '폭풍 기사의 화살통에 새까맣게 탄 깃발이 꽂혔다. “우리 초소에 첫 포탄이 떨어졌어. 이젠 저쪽 차례야.”',
        'A charred pennant sticks out of the Storm Knight’s quiver. “The first shell hit our watchtower. Now it’s their turn.”',
      ],
      sc_viper_1: [
        '독사 여왕은 빈 약병을 늘어놓았다. “아이들 해독제를 만들 풀은 지상의 왕실 정원에만 자란다. 성문을 열어 주지 않더군.”',
        'The Viper Queen lines up empty medicine vials. “Only the royal gardens above grow the herb my children need for an antidote. They barred the gates.”',
      ],
      sc_flame_1: [
        '화염 대공은 인간 요새의 도면을 펼쳤다. “마력원을 내 용광로에 넣으면 밤이 없는 도시를 세울 수 있다.”',
        'The Archduke of Flame unrolls plans of the human fortress. “With the core in my furnace I could build a city where night never falls.”',
      ],
      sc_wraith_1: [
        '망령왕은 빛바랜 이름들을 소리 내어 읽는다. “왕실이 지운 우리 마을 이름을 지도에 다시 적어 주겠다고 마왕이 약속했다.”',
        'The Wraith King reads a list of fading names aloud. “The Demon King promised to put the villages the crown erased back on the map.”',
      ],
      sc_gold_1: [
        '황금 거인은 양쪽 군대에 무기를 판 장부를 잠근다. “어느 쪽이 이기든 이자는 내게 돌아와.”',
        'The Golden Giant locks away the accounts for weapons sold to both armies. “Whoever wins, the interest comes to me.”',
      ],
      sc_demon_gate: [
        '인장이 맞물리자 외성이 열렸다. 진군 명령에는 지상 마을의 우물집과 곡간에 먼저 불을 지르라고 적혔다.',
        'The seals interlock and the outer gate opens. The orders are to torch the surface village’s well house and granary first.',
      ],
      sc_demon_throne: [
        '마왕은 지하에서 올라온 빈 등잔을 들고 있다. “우리 아침을 빼앗았으니 저들의 내일을 거두겠다.”',
        'The Demon King holds up an empty lamp from below. “They stole our morning. I will take their tomorrow.”',
      ],
    },
    finding: [
      '마왕이 쓰러졌다. 전령들이 진군 깃발을 내리고 군대가 돌아선다. 마을에 소식을 전하러 출구로 가자.',
      'The Demon King falls. The heralds lower their banners and the army turns back. Find the exit and carry the news home.',
    ],
    ending: [
      '전쟁이 끝났다. 지상에 승전의 종이 울리는 순간, 지하 마을의 마지막 등불이 꺼졌다. 인간 요새의 마력원이 아직도 빛을 빨아들인다. 이제 지하의 동맹에게 태양을 돌려주자.',
      'The war is over. As the victory bell rings above, the last lamp in the village below goes out. The core in the human fortress is still draining the light. It’s time to return the sun to our allies.',
    ],
  },
  hell_stroll: {
    opening: [
      '이번엔 굴에서 나오는 쪽이다. 승전의 종이 울리자 지하의 마지막 불이 꺼졌다. 세 동맹과 인간 요새의 열 전장을 뚫고 지하 마을의 태양을 되찾자.',
      'This time, you’re coming out of the caves. The victory bell rang and the last light below went out. Cross ten battlefields with three allies and bring the village sun home from the human fortress.',
    ],
    area: {
      1: [
        '마지막 피란민을 안전한 곳까지 데려다준 오크 전사가 돌아섰다. “나도 간다. 도개교부터 내리자.”',
        'The orc warrior sees the last refugee to safety and turns back. “I’m coming too. Let’s lower that bridge.”',
      ],
      2: [
        '고블린 궁수가 종탑을 가리킨다. “저 종소리는 지하까지 닿아. 올라가서 우리가 가고 있다고 알려 줘.”',
        'The goblin archer points up at the bell tower. “They can hear that bell all the way down. Climb up and let them know we’re coming.”',
      ],
      3: [
        '빗장 너머에서 종소리를 흉내 내는 휘파람이 들린다. 세 갈래 감옥에서 빗장 둘을 풀어 길을 열자.',
        'From behind the bolts someone whistles the tune of the bell. Unbar two cells to open a way through the prison.',
      ],
      4: [
        '잿빛 시장의 빈 좌판에 지하산 광석 값이 아직 적혀 있다. 북쪽에서 상단의 인장을 찾아 이 문으로 돌아오자.',
        'An empty stall still lists prices for ore from below. Find the merchants’ seal in the north and bring it back to this gate.',
      ],
      5: [
        '광차에 그을린 등잔이 가득하다. 서쪽 손잡이나 중앙 결정으로 운반로를 열자.',
        'The carts are full of blackened lamps. Open the haul road with the western winch or the central crystal.',
      ],
      6: [
        '화염 정령이 품에서 작은 불씨를 꺼냈다. “마을의 마지막 화덕에서 옮겨 왔어. 문을 열어 줘. 이건 내가 지킬게.”',
        'The fire elemental cups a tiny ember. “I took this from the last hearth in the village. You open the doors. I’ll keep it alive.”',
      ],
      7: [
        '성소가 가라앉으며 지하의 지붕들이 보인다. 아무 집에도 불이 없다. 수호자를 넘어 북문으로 가자.',
        'As the sanctuary sinks, rooftops appear below. Not one window is lit. Get past the guardian to the north gate.',
      ],
      8: [
        '회랑 천장에 날개 그림자가 돈다. 고블린 궁수가 뒤를 살핀다. “올 때도 쓸 길이야. 내가 기억해 둘게.”',
        'A winged shadow circles overhead. The goblin archer looks back. “We’ll need this passage on the way home. I’ll remember the turns.”',
      ],
      9: [
        '뒤집힌 요새의 남문 너머로 익숙한 아침빛이 샌다. 양쪽 장치를 켜 중앙 계단을 올리자.',
        'Familiar morning light leaks past the south gate of the inverted fortress. Activate both mechanisms to raise the central stairs.',
      ],
      10: [
        '요새의 심장이 뛸 때마다 지하의 빛이 이곳으로 빨려 든다. 마지막 수호자를 쓰러뜨리자. 등 뒤 남쪽 문이 돌아갈 길이다.',
        'Every beat of the fortress heart draws more light from below. Defeat the last guardian. The south gate behind you is the way home.',
      ],
    },
    bell: [
      '직접 종을 울렸다. 한때 승전을 알린 소리가 오늘은 진격의 종이 됐다. 광장에서 오크의 함성이 답한다. 열린 북문으로 가자!',
      'You ring the bell. This time it sounds the advance. An orc’s shout answers from the square. Through the open north gate!',
    ],
    finding: [
      '수호자가 무너졌다. 북쪽 마력원에 첫 굴의 빈 받침대와 같은 홈이 있다. 마력원을 집어 들자.',
      'The guardian falls. A groove in the power core to the north matches the empty plinth in the first cave. Pick up the core.',
    ],
    return: [
      '마력원이 두 손 안에서 뛴다. “남쪽이야!” 궁수의 목소리다. 불길을 피해 처음 들어온 남쪽 문으로 돌아가 탈출하자.',
      'The core beats in your hands. “South!” calls the archer. Dodge the flames and escape through the south gate where you came in.',
    ],
    ending: [
      '지하에 아침이 찾아왔다. 정령의 불씨로 화덕을 피우고 오크와 궁수가 첫 빵을 나눈다. 며칠 뒤 마을 게시판에 의뢰가 붙었다. 「지하 마을까지 물건을 배달해 주실 분을 찾습니다.」 사례금은 여전히 적었다. 그래도 오랜만에 굴마실이나 다녀올까.',
      'Morning comes to the village below. The elemental lights the oven with the ember. The orc and the archer share the first loaf. Days later a notice goes up in the village square. “Courier wanted for a delivery to the village below.” The pay is still small. Time for another stroll through the caves.',
    ],
  },
};

/** 장면별로 번역을 함께 보관한다. 문구가 없는 장소는 빈 제목도 표시하지 않는다. */
export function sceneLine([id, kind, place]: Discovery, language: Language) {
  const script = scripts[id];
  const line = kind === 'area' ? script.area[place] : script[kind];
  return line?.[language === 'ko' ? 0 : 1];
}
