# 애셋 출처 및 라이선스 기록 (Asset Provenance)

본 문서는 굴마실(Gulmasil)에서 사용하는 그래픽 및 오디오 애셋의 출처와 라이선스를 기록합니다.

## 현재 런타임 애셋

| 애셋 ID | 경로 | 생성/출처 | 원저작자 | SPDX 라이선스 | 비고 |
| --- | --- | --- | --- | --- | --- |
| `dcss-cc0-tileset` | `public/assets/dcss/` (52 PNG + `CREDITS.txt`) | [crawl/tiles](https://github.com/crawl/tiles) (`releases/Nov-2015`, commit `a6ea1655db5c044829d9eea19a232fa6fcac87b0`) | DCSS / rltiles Contributors (`ARTISTS.md`) | CC0-1.0 | `TILES_UNDER_UNKNOWN_LICENSE.md` 미포함 검증 완료, 무수정 32×32 PNG |
| `episode-scenes` | [src/ui/EpisodeArt.tsx](../src/ui/EpisodeArt.tsx) | 시작 화면용 인라인 SVG 풍경 6종 | Gulmasil Authors | MIT | 직접 작성한 경로와 그라데이션, 외부 이미지 미사용 |
| `procedural-ui-overlays` | `src/renderer/DungeonCanvas.tsx` | PixiJS Graphics 프로시저럴 2D 오버레이 | Gulmasil Authors | MIT | 경로 미리보기, 호버, 미탐색 영역 |
| `procedural-minimap` | `src/ui/Minimap.tsx` | HTML5 Canvas 2D 프로시저럴 렌더링 | Gulmasil Authors | MIT | 외부 이미지 미사용 |
| `procedural-web-audio` | `src/platform/audio.ts` | Web Audio API 실시간 파형 합성 | Gulmasil Authors | MIT | 외부 오디오 미사용 |

### `dcss-cc0-tileset` 파일 매핑 및 검증

모든 파일은 `crawl/tiles` `releases/Nov-2015`에서 가져왔으며, `TILES_UNDER_UNKNOWN_LICENSE.md`에 포함되지 않은 파일만 선별했습니다.

- **Crypt 바이옴**: `floor/crypt_0.png` (`dngn/floor/crypt10.png`), `floor/crypt_1.png` (`dngn/floor/crypt11.png`), `wall/crypt.png` (`dngn/wall/catacombs0.png`)
- **Fungal Cavern 바이옴**: `floor/fungal_0.png` (`dngn/floor/moss0.png`), `floor/fungal_1.png` (`dngn/floor/moss1.png`), `wall/fungal.png` (`dngn/wall/lair0.png`)
- **Obsidian Sanctum 바이옴**: `floor/obsidian_0.png` (`dngn/floor/crystal_floor0.png`), `floor/obsidian_1.png` (`dngn/floor/crystal_floor1.png`), `wall/obsidian.png` (`dngn/wall/cobalt_stone01.png`)
- **계단·함정·조우·유물**: `dngn/stairs_down.png` (`dngn/gateways/sealed_stairs_down.png`), `dngn/stairs_up.png` (`dngn/gateways/sealed_stairs_up.png`), `dngn/stairs_exit.png` (`dngn/gateways/abyssal_stair.png`), `dngn/fire_trap.png` (`effect/flame0.png`), `dngn/poison_cloud.png` (`effect/cloud_poison0.png`), `dngn/spike_trap.png` (`dngn/traps/spear.png`), `dngn/encounter.png` (`dngn/altars/generic.png`), `dngn/shrine.png` (`dngn/altars/okawaru.png`, sha256 `4cc4e48ba370`), `item/relic.png` (`item/misc/runes/rune_abyss.png`)
- **플레이어 직업 (5종)**: `actor/warrior.png` (`mon/human.png`), `actor/ranger.png` (`mon/deep_elf_master_archer.png`, sha256 `c7d25fd67f8a`), `actor/pyromancer.png` (`mon/deep_elf_mage.png`), `actor/rogue.png` (`mon/deep_elf_blademaster.png`, sha256 `f4e41d504a4d`), `actor/paladin.png` (`mon/deep_elf_knight.png`)
- **적·보스 (14종)**: `actor/goblin.png` (`mon/goblin.png`), `actor/goblin_archer.png` (`mon/hobgoblin.png`), `actor/orc.png` (`mon/orc_warrior.png`), `actor/skeleton.png` (`mon/undead/skeletons/skeleton_humanoid_small.png`), `actor/skeleton_mage.png` (`mon/undead/lich.png`), `actor/abyss_warden.png` (`mon/vault_warden.png`), `actor/necromancer.png` (`mon/deep_elf_death_mage.png`, sha256 `86e7a6b0e1aa`), `actor/shield_bearer.png` (`mon/vault_guard.png`, sha256 `227f11fd4227`), `actor/spider.png` (`mon/animals/spider.png`, sha256 `bc94f876ed36`), `actor/mushroom.png` (`mon/fungi_plants/wandering_mushroom.png`, sha256 `5dcdb37a27e0`), `actor/fungal_queen.png` (`mon/fungi_plants/thorn_hunter.png`, sha256 `b3bab7f3febd`), `actor/wraith.png` (`mon/undead/phantom.png`, sha256 `f0421fdf2bca`), `actor/fire_elemental.png` (`mon/nonliving/fire_elemental.png`, sha256 `a96b6f152697`), `actor/cultist.png` (`mon/deep_elf_priest.png`, sha256 `5531a27d2d86`)
- **아이템 (15종)**: `item/healing_potion.png` (`item/potion/ruby.png`), `item/greater_healing_potion.png` (`item/potion/i-curing.png`), `item/mana_potion.png` (`item/potion/brilliant_blue.png`), `item/antidote_herb.png` (`item/potion/i-cure-mutation.png`), `item/rusty_dagger.png` (`item/weapon/dagger.png`), `item/iron_sword.png` (`item/weapon/long_sword1.png`), `item/battle_axe.png` (`item/weapon/hand_axe1.png`), `item/bow.png` (`item/weapon/ranged/shortbow1.png`, sha256 `3558f4ed3755`), `item/crossbow.png` (`item/weapon/ranged/hand_crossbow.png`, sha256 `d91edd1f1a39`), `item/leather_armor.png` (`item/armour/leather_armour1.png`), `item/chain_mail.png` (`item/armour/ring_mail1.png`), `item/mace.png` (`item/weapon/mace1.png`, sha256 `fae36a255e85`), `item/spear.png` (`item/weapon/spear1.png`, sha256 `fa868081c426`), `item/robe.png` (`item/armour/robe1.png`, sha256 `b799ce6c3bc0`), `item/staff.png` (`item/staff/staff01.png`, sha256 `479c8672eb03`)

### 캠페인 시각 매핑 및 Gap 정책 (#43)

- **정예/보스/예고 오버레이**: 별도 외부 스프라이트 대신 `DungeonCanvas.tsx`의 PixiJS 프로시저럴 오버레이(금색 정예 테두리, 보스 왕관/오라, 붉은 예고 타일)를 MIT 자체 구현으로 사용합니다.
- **상점·보물·봉인 계단**: 검증된 CC0 타일(`dngn/shrine.png`, `dngn/encounter.png`, `dngn/stairs_down.png`) 및 프로시저럴 하이라이트로 구분합니다 (`dngn/shops/shop_general.png` 및 `mon/undead/wraith.png`는 업스트림 `TILES_UNDER_UNKNOWN_LICENSE.md` 포함 또는 미확인으로 제외).

## 향후 외부 애셋 도입 원칙

외부 타일셋, 스프라이트, 사운드를 추가할 때는 반드시 아래 항목을 기록한 후 병합합니다.
- 안정적인 애셋 ID, 저장소 경로, 원본 URL 및 리비전/해시, 원저작자, SPDX 라이선스(`CC0-1.0` 또는 `CC-BY-4.0` 권장), 저작자 표시 문구, 수정 여부.
- NC/ND 조건이나 불명확한 라이선스, GPL 코드/독점 상용 게임 리소스는 포함하지 않습니다.

## 정적 배포 고지

[NOTICES.txt](../public/NOTICES.txt)에 프로젝트 MIT와 빌드에 포함된 의존성의 라이선스 원문을 모았다. Three.js와 DCSS 고지는 별도 파일이다. 의존성 변경 시 빌드한 dist/assets의 JS 소스맵에서 node_modules 항목을 조사하고 설치된 패키지 버전과 LICENSE를 대조한다.

## 모험 장면

`campaigns-v1` ([관문과 모루](../src/adventure/crypt.ts), [적 22종의 모델·재질](../content/base/enemies.yaml), v2.9.0, #222)은 Gulmasil Authors의 자체 제작 MIT 절차적 상자 메시와 기존 모델 조합이다. 외부 파일을 추가하지 않았다.

`crypt-v1` ([생성 코드](../src/adventure/crypt.ts), v1.19.0, #142)은 외부 모델 대신 Gulmasil Authors의 자체 저작 절차적 상자 메시(MIT)로 석조·횃불·계단·액터를 구성한다. [시각 청사진](v2/concept-art/README.md)은 문서 참조로만 사용한다. [Three.js 0.187.0](https://github.com/mrdoob/three.js/tree/r187)은 [MIT](../public/THREE-LICENSE.txt) 라이브러리이며 모험 진입 시만 불러온다. 현재 엔진에 문 타일이 없어 통행할 수 없는 가짜 문을 표시하지 않는다.

### 전투 연출 (#143)

`fort_archer` ([궁수와 장궁](../src/adventure/masters.ts), [시위·방향음](../src/adventure/sound.ts), v2.96.0, #487)은 Gulmasil Authors의 자체 제작 MIT 상자 메시와 Web Audio 합성음이다. [사격대 영상](audit/media/longbow-master.mp4)은 원본 게임에서 녹화했다. 외부 모델·음원은 쓰지 않았다.

`seal_mage` ([법구와 장벽](../src/adventure/masters.ts), [차단·탈진 소리](../src/adventure/sound.ts), v2.95.0, #486)은 Gulmasil Authors가 만든 MIT 상자 메시와 Web Audio 합성음이다. [난사 영상](audit/media/barrier-mage.mp4)은 게임 캡처로 외부 모델·음원을 쓰지 않았다.

`prison_duelist` ([검사와 칼집](../src/adventure/masters.ts), [방향음](../src/adventure/sound.ts), v2.94.0, #485)은 Gulmasil Authors의 자체 제작 MIT 상자 메시와 Web Audio 합성음이다. [결투 영상](audit/media/sword-master.mp4)은 실제 게임 캡처다. 외부 모델이나 음원을 추가하지 않았다.

`combat-feel-v1` ([장비와 파편](../src/adventure/rig.ts), [합성음](../src/adventure/feel.ts), v1.21.0)은 Gulmasil Authors의 자체 제작 MIT 절차적 연출이다. Three.js 상자로 장비와 파편을 구성하고 Web Audio 발진기로 준비음과 충돌음을 합성한다. 외부 음원·모델·컨셉 이미지 파일을 게임에 넣지 않는다.

`threat-v1` ([등급 장식](../src/adventure/ornaments.ts), [위험 범위](../src/adventure/threats.ts), v1.23.0)은 Gulmasil Authors의 자체 제작 MIT 절차적 정예·보스 장식과 바닥 위험 표식이다. 공개된 적의 등급·특성·페이즈·예고 상태에 맞춰 공유 상자 메시로 조합한다.
