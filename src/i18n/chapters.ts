import type { Episode } from '../application/episodes.ts';
import type { Language } from './language.ts';

type Chapter = { title: string; play: string; previously?: string };

/** 처음 보는 목록에는 제목과 직접 할 일만 노출한다. 앞 화의 결말은 명시적으로 펼쳐 읽는다. */
export const chapters: Record<Language, Record<Episode, Chapter>> = {
  ko: {
    deep_campaign: { title: '심연의 부름', play: '납골당부터 성소까지 세 구역 돌파' },
    golden_abyss: {
      title: '황금의 심연', play: '전설 장비를 모아 나만의 무기 재련',
      previously: '무덤이 열려 찾아간 성소. 빈 받침대에는 금가루와 왕실 문장만 남았다. 같은 문장이 찍힌 금화는 죽은 보물왕의 보고에서 나온다.',
    },
    forgotten_kingdom: {
      title: '잊힌 왕국', play: '광산과 왕릉 사이에서 길을 고르는 탐사',
      previously: '보물왕의 금화는 지하에서 빼낸 빛으로 찍어 냈다. 금화 틀에 새긴 해울 왕국을 찾으려니 지도엔 빈자리뿐이다.',
    },
    mist_march: {
      title: '안개 너머의 영지', play: '단서를 찾아 요새로 가는 길 바꾸기',
      previously: '해울은 지하와 맺은 조약을 깨고 마력원을 가져갔다. 왕의 성채에서 찾은 운송장에는 북부 영주의 인장이 찍혀 있다.',
    },
    seven_citadels: {
      title: '마왕의 일곱 성채', play: '일곱 군주 중 넷을 골라 인장 쟁취',
      previously: '왕실이 빼앗은 마력원을 북부 영주가 인간 요새에 설치했다. 지하의 빛으로 국경을 포격하려던 영주가 쓰러지자 봉화 일곱이 켜졌다. 마왕의 보복군이 지상의 마을로 향한다.',
    },
    hell_stroll: {
      title: '지옥 마실', play: '열 전장을 누비는 기동전과 귀환',
      previously: '마왕을 막고 지상에 승전의 종이 울린 순간, 지하의 마지막 불빛이 꺼졌다. 인간 요새에 설치된 마력원은 지하 마을의 태양이었다. 이제 불빛을 돌려줄 차례다.',
    },
  },
  en: {
    deep_campaign: { title: 'Call of the Abyss', play: 'Breach three gates from crypt to shrine' },
    golden_abyss: {
      title: 'Golden Abyss', play: 'Hunt legendary loot and reforge your gear',
      previously: 'Open graves led to a shrine. Only gold dust and a royal crest remained on the empty plinth. Coins bearing the same crest come from the dead Treasure King’s vaults.',
    },
    forgotten_kingdom: {
      title: 'Forgotten Kingdom', play: 'Choose between the mines and royal tombs',
      previously: 'Light stolen from below minted the Treasure King’s gold. The die bears the name of Haeul. On every map there’s a blank where it should be.',
    },
    mist_march: {
      title: 'March Beyond the Mist', play: 'Find clues to open alternate approaches',
      previously: 'Haeul broke its treaty with the people below and stole the power core. A waybill in the king’s citadel bears the seal of the northern lord.',
    },
    seven_citadels: {
      title: 'Seven Citadels of the Demon King', play: 'Pick four of seven lords and take their seals',
      previously: 'The northern lord installed the stolen core in a human fortress to shell the border with light from below. When he fell, seven beacons flared. The Demon King’s army marches on the surface village in revenge.',
    },
    hell_stroll: {
      title: 'Hell Stroll', play: 'Race across ten battlefields and back',
      previously: 'As the bells rang for victory over the Demon King, the last light below went out. The core inside the human fortress once lit the underground village. It’s time to return their sun.',
    },
  },
};
