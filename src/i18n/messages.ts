import type { Language } from './language.ts';

/** Korean source keys also serve as the default text. Keep placeholders stable across languages. */
export const messages = {
  '굴마실': 'Gulmasil',
  '한 번의 탐험, 하나의 목숨': 'One journey, one life',
  '지원하지 않는 시작 설정입니다. 모드와 시나리오를 다시 선택하세요.': 'Unsupported settings. Choose a mode and scenario again.',
  '새로운 모험': 'New adventure',
  '에피소드 선택': 'Episodes',
  '앞 이야기': 'Previously',
  '4화 줄거리': 'Episode 4 recap',
  '5화 그 뒤': 'After Episode 5',
  '4·6화는 모험 전용입니다. 클래식은 네 화로 완주합니다.': 'Episodes 4 and 6 are Adventure only. Clear four episodes to finish Classic.',
  '1화부터 시작': 'Start from Episode 1',
  '이어서 도전할 화': 'Suggested episode',
  '클래식 이어하기': 'Resume Classic',
  '저장한 클래식을 열 수 없습니다.': 'Could not open the Classic save.',
  '다른 원정의 저장을 덮어쓸까요? 취소하면 기존 저장을 유지합니다.': 'Overwrite another expedition’s save? Cancel to keep the existing save.',
  '저장을 취소했습니다.': 'Save cancelled.',
  '요청한 직업': 'Requested class',
  '의뢰': 'Commission',
  '여정': 'On the road',
  '발견': 'Discovery',
  '귀환': 'Return',
  '결말': 'Ending',
  '이야기 생략': 'Skip story',
  '이야기 펼치기': 'Read story',
  '발견한 이야기': 'Discovered stories',
  '단축키 보기': 'Controls',
  '{0} 이동 · {1} 공격 · {2} 줍기와 계단': '{0} move · {1} attack · {2} pick up or take stairs',
  '모퉁이 뒤로 물러나 시야를 끊고 1~4로 물약을 쓰세요.': 'Retreat around a corner to break sight. Use a potion with 1–4.',
  '방향키로 이동하고 적 쪽으로 걸어 공격합니다. 1로 {0}, G로 줍기, Enter로 계단을 이용하세요.': 'Move with arrows. Walk into a foe to attack. Press 1 for {0}, G to pick up and Enter at stairs.',
  '복도로 물러나 한 명씩 상대하고 I로 가방을 열어 물약을 쓰세요.': 'Retreat into a corridor to fight one at a time. Press I and use a potion.',
  '관문을 지키는 보스를 쓰러뜨리고 탈출 계단으로 생환하세요.': 'Defeat the guardians and escape via the exit stairs.',
  '연대기': 'Chronicle',
  '연대기 저장 실패': 'Could not save the chronicle.',
  '연대기를 읽을 수 없습니다.': 'Could not read the chronicle.',
  '{0}화': 'Episode {0}',
  '직업을 골라 재도전': 'Choose class and retry',
  '다음 화로': 'Next episode',
  '완주': 'Cleared',
  '도전 중': 'Started',
  '미방문': 'Unvisited',
  '설정': 'Settings',
  '테스트 모드': 'Test mode',
  '테스트 기록': 'Test history',
  '단기 모험과 이전 저장은 설정에서 테스트 모드를 켜면 열 수 있습니다.': 'Turn on Test mode in Settings to open short scenarios and their previous saves.',
  '플레이 방식': 'Game mode',
  '클래식': 'Classic',
  '모험': 'Adventure',
  '턴제 · 위에서 보는 던전': 'Turn-based · Top-down',
  '실시간 · 3D 1인칭 던전': 'Real-time · First-person 3D',
  '연습 종족': 'Practice race',
  '종족': 'Race',
  '직업 또는 지옥 마실 종족': 'Class or Hell Stroll race',
  '직업': 'Class',
  '시나리오': 'Scenario',
  '이 모드에서 사용할 시나리오를 선택하세요': 'Choose a scenario for this mode',
  ' (클래식 전용)': ' (Classic only)',
  ' (모험 전용)': ' (Adventure only)',
  '전편 또는 전장 연습': 'Campaign or practice',
  '전편 · 열 전장': 'Campaign · Ten battlefields',
  '연습': 'Practice',
  '시드': 'Seed',
  '무작위': 'Random',
  'WASD 이동 · 방향키 시점 · P 정지 · WebGL 2 필요': 'WASD to move · Arrows to look · P to pause · Requires WebGL 2',
  '방향키 이동 · M 메뉴 및 저장 불러오기 · ? 도움말': 'Arrows to move · M for menu and saved games · ? for help',
  '모험 시작': 'Start Adventure',
  '클래식 시작': 'Start Classic',
  '연습 시작': 'Start practice',
  '런 도중에는 플레이 방식을 바꿀 수 없습니다.': 'You can’t change modes during a run.',
  '브라우저 저장소에 접근할 수 없습니다.': 'Browser storage is unavailable.',
  '모험 이어하기': 'Resume Adventure',
  '전장 연습 이어하기': 'Resume practice',
  '전장 연습 기록': 'Practice history',
  '모험 기록 · 클래식 기록은 게임 안에서 Shift+H': 'Adventure history · Press Shift+H in Classic for its history',
  '모험 기록을 읽을 수 없습니다.': 'Could not read Adventure history.',
  '완료한 모험이 없습니다.': 'No completed adventures.',
  '모험 규칙 {0}': 'Adventure ruleset {0}',
  '던전을 여는 중…': 'Opening the dungeon…',
  '탈출 성공': 'Escaped',
  '탐험 종료': 'Run over',
} as const;

/** Insert arguments once. A seed containing braces is never interpreted as another placeholder. */
export function message(language: Language, key: keyof typeof messages, ...args: (string | number)[]) {
  const pattern = language === 'en' ? messages[key] : key;
  return pattern.replace(/\{(\d+)\}/g,
    /** 번호가 가리키는 인수를 삽입하고 값이 없으면 빈 문자열로 둔다. */
    (_, index: string) => String(args[Number(index)] ?? ''));
}

const units = { '층': 'floor', '개 전장': 'battlefield', '개 지역': 'region', '회': 'action', '곳': 'place' };

/** Counts here are whole non-negative values with regular English plurals. */
export function count(language: Language, value: number, unit: keyof typeof units) {
  return language === 'ko' ? value + unit : value + ' ' + units[unit] + (value === 1 ? '' : 's');
}
