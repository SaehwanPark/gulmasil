import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import ts from 'typescript';

interface Counts {
  implementations: number;
  arrows: number;
  signatures: number;
  missing: number;
}

/** 본문 있는 구현과 오버로드 선언을 구분한다. 함수형 타입과 인터페이스 시그니처는 구현이 아니다. */
function inspect(path: string, counts: Counts): string[] {
  const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
  const missing: string[] = [];
  const used = new Set<number>();

  /** 변수 문장의 문서는 초기화 함수에 허용하되 외부 함수의 문서를 중첩 구현에 중복 인정하지 않는다. */
  function hasSummary(node: ts.Node) {
    for (const doc of ts.getJSDocCommentsAndTags(node)) {
      if (!ts.isJSDoc(doc) || used.has(doc.pos) || !ts.getTextOfJSDocComment(doc.comment)?.trim()) continue;
      used.add(doc.pos);
      return true;
    }
    return false;
  }

  /** 선언 순서대로 본문 내부와 JSX까지 내려가며 누락 위치를 편집기 기준 1부터 센다. */
  function visit(node: ts.Node) {
    if (ts.isFunctionLike(node) && 'body' in node && (node.body || ts.isFunctionDeclaration(node) ||
      ts.isMethodDeclaration(node) || ts.isConstructorDeclaration(node))) {
      if (node.body) counts.implementations++;
      else counts.signatures++;
      if (ts.isArrowFunction(node)) counts.arrows++;
      if (!hasSummary(node)) {
        const { line, character } = source.getLineAndCharacterOfPosition(node.getStart(source));
        missing.push(path + ':' + (line + 1) + ':' + (character + 1) + ' ' + ts.SyntaxKind[node.kind]);
        counts.missing++;
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(source);
  return missing;
}

/** 루트에서 지정한 추적 파일·디렉터리만 검사한다. 오타로 빈 범위가 통과하는 것을 막는다. */
function pathsFor(scopes: string[]) {
  const tracked = execFileSync('git', ['ls-files', '-z', '--', '*.ts', '*.tsx'], { encoding: 'utf8' })
    .split('\0').filter(Boolean);
  if (!scopes.length) return tracked;
  const paths = new Set<string>();
  for (const scope of scopes) {
    const prefix = scope.replace(/\/+$/, '');
    const matches = tracked.filter(/** 이름이 비슷한 이웃 디렉터리를 포함하지 않는다. */
      path => path === prefix || path.startsWith(prefix + '/'));
    if (!matches.length) throw new Error('추적 중인 TypeScript 파일이 없는 범위 ' + scope);
    for (const path of matches) paths.add(path);
  }
  return [...paths];
}

/** 모듈별 집계를 출력한다. --list는 파일 단위 결과를 더하고 누락 시 종료 코드는 1이다. */
function main() {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: { list: { type: 'boolean' } } });
  const groups = new Map<string, Counts>();
  for (const path of pathsFor(positionals)) {
    const parts = path.split('/');
    const group = parts.slice(0, parts[0] === 'src' && parts.length > 2 ? 2 : 1).join('/');
    const key = values.list ? path : group;
    const counts = groups.get(key) ?? { implementations: 0, arrows: 0, signatures: 0, missing: 0 };
    const missing = inspect(path, counts);
    if (missing.length) {
      process.exitCode = 1;
      for (const location of missing) console.error(location);
    }
    groups.set(key, counts);
  }
  for (const [path, counts] of groups) console.log(JSON.stringify({ path, ...counts }));
}

main();
