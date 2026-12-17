import { readFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import ts from 'typescript';
import { checkAgents } from './check-agents';

interface Finding {
  readonly file: string;
  readonly line: number;
  readonly key: string;
}

const nullishFlags = ts.TypeFlags.Null | ts.TypeFlags.Undefined;
const logicalFlags = ts.TypeFlags.BooleanLike | nullishFlags | ts.TypeFlags.Never;
const falsyValueFlags =
  ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BigIntLike;

/** 합집합이 아닌 타입도 단일 후보로 다뤄 같은 규칙을 적용한다. */
function members(type: ts.Type): readonly ts.Type[] {
  return type.isUnion() ? type.types : [type];
}

/** 논리합의 기본값이 null·undefined 외의 유효한 0·빈 문자열·false를 덮을 가능성을 찾는다. */
function couldDiscardValue(type: ts.Type, rhs: ts.Expression, checker: ts.TypeChecker): boolean {
  const parts = members(type);
  const nullable = parts.some(/** 대체값 검사가 필요한 nullable 타입인지 확인한다. */ (part) => (part.flags & nullishFlags) !== 0);
  if (!nullable) return false;
  const canBeFalsy = parts.some(
    /** 리터럴은 0이나 빈 문자열인지 직접 보고 넓은 수·문자 타입은 해당 값을 포함한다고 본다. */
    (part) => {
      if (part.isStringLiteral()) return part.value.length === 0;
      if (part.isNumberLiteral()) return part.value === 0;
      return (part.flags & falsyValueFlags) !== 0;
    });
  if (canBeFalsy) return true;
  const booleanLeft = parts.some(
    /** 왼쪽에서 유효한 false를 받을 가능성을 확인한다. */
    (part) => (part.flags & ts.TypeFlags.BooleanLike) !== 0);
  const booleanRight = members(checker.getTypeAtLocation(rhs)).every(
    /** 오른쪽 전체가 논리값 또는 값 부재로만 구성되는지 검사한다. */
    (part) => (part.flags & logicalFlags) !== 0,
  );
  return booleanLeft && (!booleanRight || rhs.kind === ts.SyntaxKind.TrueKeyword);
}

/** 괄호와 논리 연산을 따라가며 표현식이 조건 판단에만 쓰이는지 구별한다. */
function isLogicalContext(node: ts.Expression): boolean {
  const parent = node.parent;
  if (ts.isParenthesizedExpression(parent)) return isLogicalContext(parent);
  if (ts.isIfStatement(parent) || ts.isWhileStatement(parent) || ts.isDoStatement(parent)) {
    return parent.expression === node;
  }
  if (ts.isForStatement(parent) || ts.isConditionalExpression(parent)) return parent.condition === node;
  if (ts.isBinaryExpression(parent)) {
    if (parent.operatorToken.kind === ts.SyntaxKind.BarBarToken) return isLogicalContext(parent);
    if (parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
      return parent.left === node || isLogicalContext(parent);
    }
  }
  if (ts.isPrefixUnaryExpression(parent)) return parent.operator === ts.SyntaxKind.ExclamationToken;
  return ts.isCallExpression(parent) && ts.isIdentifier(parent.expression) &&
    parent.expression.text === 'Boolean';
}

/** 행 번호가 바뀌어도 위반을 대조하도록 가장 가까운 선언이나 테스트 이름을 찾는다. */
function scopeName(node: ts.Node, source: ts.SourceFile): string {
  for (let parent = node.parent; parent && !ts.isSourceFile(parent); parent = parent.parent) {
    if ((ts.isFunctionDeclaration(parent) || ts.isMethodDeclaration(parent) ||
         ts.isVariableDeclaration(parent)) && parent.name) {
      return parent.name.getText(source);
    }
    if (ts.isCallExpression(parent) && ts.isIdentifier(parent.expression) &&
        ['it', 'test'].includes(parent.expression.text)) {
      const [title] = parent.arguments;
      if (title && ts.isStringLiteralLike(title)) return title.text;
    }
  }
  return '<module>';
}

/** 한 소스 파일의 타입 정보와 구문·주석을 검사해 위치와 비교 키를 함께 반환한다. */
function checkFile(file: string, source: ts.SourceFile, checker: ts.TypeChecker): Finding[] {
  const findings: Finding[] = [];
  const checkedComments = new Set<number>();
  const isTest = /^(tests|e2e)\//.test(file);
  /** 행은 보고용으로 두고 파일·규칙·문맥·공백 정규화 구문으로 비교 키를 만든다. */
  const add = (rule: string, node: ts.Node, snippet = node.getText(source), position = node.getStart(source)) => {
    const line = source.getLineAndCharacterOfPosition(position).line + 1;
    const context = scopeName(node, source).replace(/\s+/g, ' ');
    const key = [file, rule, context, snippet.replace(/\s+/g, ' ')].join('\t');
    findings.push({ file, line, key });
  };
  /** 표기와 별개로 실제 추론 타입이 any로 빠졌는지 확인한다. */
  const isAny = (node: ts.Node) => (checker.getTypeAtLocation(node).flags & ts.TypeFlags.Any) !== 0;
  /** 받는 쪽이 명시적으로 unknown 타입을 허용하는지 구별한다. */
  const acceptsUnknown = (type: ts.Type | undefined) =>
    type !== undefined && (type.flags & ts.TypeFlags.Unknown) !== 0;

  /** 같은 주석을 한 번만 검사하고 테스트의 사유가 적힌 예상 타입 오류만 예외로 둔다. */
  function checkComments(node: ts.Node) {
    const ranges = [
      ...(ts.getLeadingCommentRanges(source.text, node.getFullStart()) ?? []),
      ...(ts.getTrailingCommentRanges(source.text, node.end) ?? []),
    ];
    for (const { pos, end } of ranges) {
      if (checkedComments.has(pos)) continue;
      checkedComments.add(pos);
      const comment = source.text.slice(pos, end);
      const directive = comment.match(/^\/\/[ \t]*@(ts-ignore|ts-nocheck|ts-expect-error)\b(.*)$/m);
      const blockDirective = comment.match(/^\/\*[ \t]*@(ts-ignore|ts-nocheck|ts-expect-error)\b([^*]*)/m);
      const match = directive ?? blockDirective;
      if (!match) continue;
      if (isTest && match[1] === 'ts-expect-error' && /\p{L}/u.test(match[2] ?? '')) continue;
      add('type-suppression', node, comment, pos);
    }
  }

  /** 구문 트리를 순회하며 타입 안전성과 오류 억제에 관한 위반 후보를 수집한다. */
  function visit(node: ts.Node) {
    checkComments(node);
    if (node.kind === ts.SyntaxKind.AnyKeyword) add('explicit-any', node);
    if (ts.isNonNullExpression(node) ||
        (ts.isPropertyDeclaration(node) || ts.isVariableDeclaration(node)) && node.exclamationToken) {
      add('non-null-assertion', node);
    }
    if (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) {
      const target = checker.getTypeAtLocation(node.type);
      if (node.type.getText(source) !== 'const' && !acceptsUnknown(target) &&
          (isAny(node.expression) || !checker.isTypeAssignableTo(checker.getTypeAtLocation(node.expression), target))) {
        add('unsafe-assertion', node);
      }
    }
    if (ts.isVariableDeclaration(node) && node.initializer && isAny(node.initializer) &&
        !acceptsUnknown(node.type && checker.getTypeAtLocation(node.type))) {
      add('unsafe-any-flow', node.initializer);
    }
    const returnValue = ts.isReturnStatement(node) ? node.expression :
      ts.isArrowFunction(node) && ts.isExpression(node.body) ? node.body : undefined;
    if (returnValue && isAny(returnValue) && !acceptsUnknown(checker.getContextualType(returnValue))) {
      add('unsafe-any-flow', returnValue);
    }
    if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) &&
        isAny(node.expression)) {
      add('unsafe-any-access', node);
    }
    if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      if (node.expression.kind !== ts.SyntaxKind.ImportKeyword && isAny(node.expression)) {
        add('unsafe-any-call', node);
      }
      for (const arg of node.arguments ?? []) {
        const expected = checker.getContextualType(arg);
        if (isAny(arg) && expected && (expected.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) === 0) {
          add('unsafe-any-argument', arg);
        }
      }
    }
    if (ts.isBinaryExpression(node)) {
      const { left, operatorToken, right } = node;
      if (operatorToken.kind === ts.SyntaxKind.EqualsToken && isAny(right) &&
          !acceptsUnknown(checker.getTypeAtLocation(left))) {
        add('unsafe-any-flow', right);
      }
      if ((operatorToken.kind === ts.SyntaxKind.BarBarEqualsToken ||
           operatorToken.kind === ts.SyntaxKind.BarBarToken && !isLogicalContext(node)) &&
          couldDiscardValue(checker.getTypeAtLocation(left), right, checker)) {
        add('nullable-fallback', node);
      }
    }
    if (ts.isConditionalExpression(node) &&
        node.whenTrue.getText(source) === node.condition.getText(source) &&
        couldDiscardValue(checker.getTypeAtLocation(node.condition), node.whenFalse, checker)) {
      add('nullable-fallback', node);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return findings;
}

/**
 * 지침과 엄격한 타입 검사 범위를 확인하고 신규·해결 항목의 개수가 기준과 다르면 종료 코드 1을 설정한다. --list는 현재 항목만 출력한다.
 * @throws Error - 설정이나 검사 대상 파일을 읽지 못하거나 필수 검사가 빠진 경우.
 */
function run(): void {
  checkAgents(process.cwd());
  const cwd = process.cwd();
  const config = ts.readConfigFile('tsconfig.json', ts.sys.readFile);
  if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, cwd);
  const [error] = parsed.errors;
  if (error) throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n'));

  const requiredStrictFlags = [
    'alwaysStrict', 'noImplicitAny', 'noImplicitThis', 'strictBindCallApply', 'strictBuiltinIteratorReturn',
    'strictFunctionTypes', 'strictNullChecks', 'strictPropertyInitialization', 'useUnknownInCatchVariables',
  ] as const;
  if (parsed.options.noCheck) {
    throw new Error('noCheck는 TypeScript 검사를 건너뜁니다.');
  }
  if (!parsed.options.strict || !parsed.options.noUncheckedIndexedAccess ||
      !parsed.options.exactOptionalPropertyTypes ||
      requiredStrictFlags.some(/** strict 하위 옵션을 개별적으로 끈 경우를 찾는다. */ (flag) => parsed.options[flag] === false)) {
    throw new Error('코드 품질 검사에 필요한 strict 타입 검사 옵션이 비활성화됐습니다.');
  }

  const requiredFiles = ts.sys.readDirectory(cwd, ['.ts', '.tsx', '.mts', '.cts'], undefined, [
    'src/**/*', 'tools/**/*', 'tests/**/*', 'e2e/**/*', 'vite.config.ts', 'vitest.config.ts', 'playwright.config.ts',
  ]);
  const projectFiles = new Set(parsed.fileNames);
  for (const path of requiredFiles) {
    if (!projectFiles.has(path)) throw new Error(`타입 검사에서 제외된 파일: ${relative(cwd, path)}`);
  }

  const program = ts.createProgram(parsed.fileNames, parsed.options);
  const checker = program.getTypeChecker();
  const findings = parsed.fileNames.flatMap(
    /** 프로그램에서 실제 읽은 파일마다 저장소 기준 경로로 위반 후보를 수집한다. */
    (path) => {
      const source = program.getSourceFile(path);
      if (!source) throw new Error(`타입 검사 파일을 읽지 못했습니다: ${path}`);
      return checkFile(relative(cwd, path).split(sep).join('/'), source, checker);
    });

  if (process.argv.includes('--list')) {
    process.stdout.write(findings.map(
      /** 기준표 대조를 위해 행 번호를 제외한 식별 키만 출력한다. */
      ({ key }) => key).sort().join('\n') + '\n');
    return;
  }

  const baseline = readFileSync('docs/audit/code-quality-baseline.tsv', 'utf8').split(/\r?\n/).filter(Boolean);
  const remaining = new Map<string, number>();
  for (const key of baseline) remaining.set(key, (remaining.get(key) ?? 0) + 1);
  for (const { file, line, key } of findings) {
    const count = remaining.get(key) ?? 0;
    if (count > 0) {
      remaining.set(key, count - 1);
      continue;
    }
    process.stderr.write(`${file}:${line}: 신규 위반 ${key.split('\t').slice(1).join(' / ')}\n`);
    process.exitCode = 1;
  }
  for (const [key, count] of remaining) {
    if (count === 0) continue;
    process.stderr.write(`해결된 기존 항목을 기준표에서 삭제하세요 (${count}건): ${key}\n`);
    process.exitCode = 1;
  }
}

run();
