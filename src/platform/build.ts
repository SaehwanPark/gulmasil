/** 검증 빌드의 런과 탐험 기록은 같은 브라우저의 공개 빌드와 분리한다. */
export const probeBuild = import.meta.env.VITE_GULMASIL_PROBE === '1';
export const storagePrefix = probeBuild ? 'gulmasil:probe' : 'gulmasil';
