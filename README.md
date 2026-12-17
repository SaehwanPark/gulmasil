# 굴마실 · Gulmasil

**[바로 플레이](https://saehwanpark.github.io/gulmasil/?lang=ko)** · [플레이 가이드](https://saehwanpark.github.io/gulmasil/manual/) · [개발 안내](DEVELOPMENT.md) · [English](README.en.md)

굴마실은 데스크톱 브라우저에서 혼자 즐기는 오픈소스 로그라이크 RPG입니다. 설치나 가입 없이 시작하고, 진행 중인 원정은 이 브라우저에 저장합니다.

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white) ![React](https://img.shields.io/badge/React-20232A?logo=react) ![Three.js](https://img.shields.io/badge/Three.js-161616?logo=threedotjs) ![PixiJS](https://img.shields.io/badge/PixiJS-B72163)

## 던전을 걷는 두 가지 방법

**[모험](https://saehwanpark.github.io/gulmasil/?mode=adventure&lang=ko)**에서는 1인칭으로 실시간 전투를 벌입니다. 종탑까지 동쪽 계단으로 뛰어갈까요, 발소리를 죽이고 서쪽 회랑으로 돌아갈까요?

![모험에서 방패와 철퇴를 들고 종탑의 중정을 바라보는 모습](docs/screenshots/courtyard.jpg)

**[클래식](https://saehwanpark.github.io/gulmasil/?mode=classic&lang=ko)**에서는 한 수를 두면 적도 움직입니다. 납골당에서 고블린을 만났다면 지도를 살피고 한 명씩 상대할 수 있는 좁은 길을 찾아보세요.

![클래식에서 고블린을 발견해 납골당 갈림길에 멈춘 방패 전사](docs/screenshots/crypt.jpg)

## 굴마실을 만드는 이유

로그라이크에서 오래 고민하고 싶은 순간은 물약을 찾아 곁방에 들어갈지, 남은 체력으로 계단까지 갈지 결정할 때입니다. 그래서 반복되는 이동과 줍기는 자동화하고, 적을 발견하면 탐색을 멈춰 다음 수를 직접 고르게 했습니다.

두 모드는 직업과 장비 규칙을 공유합니다. 개발할 때는 같은 시드와 입력으로 한 판을 재현하고, 직업이나 경로를 바꿔 가며 어떤 선택이 끝까지 힘을 발휘하는지 확인합니다.

[설계 철학](docs/PROJECT_PROPOSAL.md) · [버그 제보](https://github.com/SaehwanPark/gulmasil/issues) · [MIT 라이선스](LICENSE) · [외부 애셋 출처와 라이선스](docs/ASSET_PROVENANCE.md)
