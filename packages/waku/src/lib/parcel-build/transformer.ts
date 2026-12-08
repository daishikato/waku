import { basename } from 'node:path';
import { Transformer } from '@parcel/plugin';
import ts from 'typescript';

const ACTION_QUERY = 'waku-actions';
const CLIENT_QUERY = 'waku-client';
const printer = ts.createPrinter();

function parseModule(fileName: string, source: string) {
  const file = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
  );
  const compilerOptions = { allowJs: true, noLib: true, noResolve: true };
  const host = ts.createCompilerHost(compilerOptions);
  host.getSourceFile = (name) => (name === fileName ? file : undefined);
  const checker = ts
    .createProgram([fileName], compilerOptions, host)
    .getTypeChecker();
  return { file, checker };
}

function transformAllowServer(fileName: string, source: string) {
  const { file, checker } = parseModule(fileName, source);
  if (
    !file.statements.some(
      (statement) =>
        ts.isExpressionStatement(statement) &&
        ts.isStringLiteral(statement.expression) &&
        statement.expression.text === 'use client',
    )
  ) {
    return source;
  }
  const module = checker.getSymbolAtLocation(file);
  if (!module) {
    return source;
  }
  const exports = checker.getExportsOfModule(module);
  const allowed = new Map<ts.VariableDeclaration, ts.Expression>();
  const declarations = new Set<ts.Statement>();
  const variables = new Set<ts.VariableDeclaration>();
  const collectDependencies = (node: ts.Node) => {
    if (ts.isIdentifier(node)) {
      const symbol = ts.isShorthandPropertyAssignment(node.parent)
        ? checker.getShorthandAssignmentValueSymbol(node.parent)
        : checker.getSymbolAtLocation(node);
      for (const declaration of symbol?.declarations ?? []) {
        let top = declaration as ts.Node;
        while (top.parent && top.parent !== file) {
          top = top.parent;
        }
        if (top.parent !== file || !ts.isStatement(top)) {
          continue;
        }
        if (
          ts.isVariableStatement(top) &&
          ts.isVariableDeclaration(declaration) &&
          declaration.parent === top.declarationList
        ) {
          if (!variables.has(declaration)) {
            variables.add(declaration);
            declarations.add(top);
            collectDependencies(allowed.get(declaration) ?? declaration);
          }
        } else if (!declarations.has(top)) {
          declarations.add(top);
          collectDependencies(top);
        }
      }
    }
    ts.forEachChild(node, collectDependencies);
  };

  const namedExports = new Map<string, string>();
  for (const symbol of exports) {
    const value =
      symbol.flags & ts.SymbolFlags.Alias
        ? checker.getAliasedSymbol(symbol)
        : symbol;
    const declaration = value.valueDeclaration;
    if (
      !declaration ||
      !ts.isVariableDeclaration(declaration) ||
      !ts.isIdentifier(declaration.name) ||
      !declaration.initializer ||
      !ts.isCallExpression(declaration.initializer)
    ) {
      continue;
    }
    const { expression, arguments: args } = declaration.initializer;
    const binding = checker.getSymbolAtLocation(expression)?.declarations?.[0];
    if (
      !binding ||
      !ts.isImportSpecifier(binding) ||
      (binding.propertyName ?? binding.name).text !== 'unstable_allowServer' ||
      !ts.isStringLiteral(binding.parent.parent.parent.moduleSpecifier) ||
      binding.parent.parent.parent.moduleSpecifier.text !== 'waku/client'
    ) {
      continue;
    }
    if (args.length !== 1 || ts.isSpreadElement(args[0]!)) {
      throw new Error('allowServer requires one argument');
    }
    const argument = args[0]!;
    allowed.set(declaration, argument);
    namedExports.set(symbol.name, declaration.name.text);
  }

  if (!allowed.size) {
    return source;
  }
  const client = JSON.stringify('./' + basename(fileName) + '?' + CLIENT_QUERY);
  let reference = '__waku_client_exports';
  while (source.includes(reference)) {
    reference += '_';
  }
  for (const [declaration, expression] of allowed) {
    variables.add(declaration);
    declarations.add(declaration.parent.parent as ts.VariableStatement);
    collectDependencies(expression);
  }
  const statements = file.statements.flatMap((statement) => {
    if (!declarations.has(statement)) {
      return [];
    }
    if (!ts.isVariableStatement(statement)) {
      return statement.getText(file);
    }
    const list = ts.factory.updateVariableDeclarationList(
      statement.declarationList,
      statement.declarationList.declarations
        .filter((declaration) => variables.has(declaration))
        .map((declaration) => {
          const expression = allowed.get(declaration);
          return expression
            ? ts.factory.updateVariableDeclaration(
                declaration,
                declaration.name,
                declaration.exclamationToken,
                declaration.type,
                expression,
              )
            : declaration;
        }),
    );
    const value = ts.factory.updateVariableStatement(
      statement,
      undefined,
      list,
    );
    return printer.printNode(ts.EmitHint.Unspecified, value, file);
  });
  const names = [...namedExports];
  return [
    `import * as ${reference} from ${client};`,
    `export * from ${client};`,
    ...(exports.some((symbol) => symbol.name === 'default') &&
    !namedExports.has('default')
      ? [`export { default } from ${client};`]
      : []),
    ...statements,
    // Allow server code to use the real value and Flight to send its browser reference.
    ...names.map(
      ([name, local]) => `{
      const value = ${local};
      const client = ${reference}[${JSON.stringify(name)}];
      if (((typeof value === 'object' && value !== null) || typeof value === 'function') &&
        Object.isExtensible(value) && !Object.hasOwn(value, '$$typeof')) {
        for (const key of ['$$typeof', '$$id', '$$name', '$$bundles', '$$importMap']) {
          Object.defineProperty(value, key, { value: client[key] });
        }
      }
    }`,
    ),
    `export { ${names.map(([name, local]) => `${local} as ${name}`).join(', ')} };`,
  ].join('\n');
}

function transformInlineActions(
  fileName: string,
  source: string,
  proxy: boolean,
) {
  const { file, checker } = parseModule(fileName, source);
  const names: string[] = [];
  const definitions: string[] = [];
  const edits: { start: number; end: number; replacement: string }[] = [];
  const nextName = (prefix: string) => {
    let i = names.length;
    while (source.includes(prefix + i) || names.includes(prefix + i)) {
      ++i;
    }
    return prefix + i;
  };

  const visit = (node: ts.Node) => {
    if (
      (ts.isFunctionDeclaration(node) ||
        ts.isFunctionExpression(node) ||
        ts.isArrowFunction(node)) &&
      node.body &&
      ts.isBlock(node.body)
    ) {
      const directive = node.body.statements.find(
        (statement, index, statements) => {
          if (
            !ts.isExpressionStatement(statement) ||
            !ts.isStringLiteral(statement.expression) ||
            statement.expression.text !== 'use server'
          ) {
            return false;
          }
          return statements
            .slice(0, index)
            .every(
              (prior) =>
                ts.isExpressionStatement(prior) &&
                ts.isStringLiteral(prior.expression),
            );
        },
      );
      if (directive) {
        if (
          !node.modifiers?.some(
            (modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword,
          ) ||
          (!ts.isArrowFunction(node) && node.asteriskToken)
        ) {
          throw new Error(
            'Inline "use server" functions must be async functions',
          );
        }
        const name = nextName('__waku_action_');
        const reference = nextName('__waku_ref_');
        names.push(name);
        if (proxy) {
          return;
        }

        const captures = new Set<string>();
        const scan = (child: ts.Node) => {
          if (ts.isIdentifier(child) && !ts.isTypeNode(child.parent)) {
            const symbol = ts.isShorthandPropertyAssignment(child.parent)
              ? checker.getShorthandAssignmentValueSymbol(child.parent)
              : checker.getSymbolAtLocation(child);
            for (const declaration of symbol?.declarations ?? []) {
              let scope: ts.Node | undefined = declaration;
              while (
                scope &&
                !ts.isFunctionLike(scope) &&
                !ts.isSourceFile(scope)
              ) {
                scope = scope.parent;
              }
              if (
                scope &&
                ts.isFunctionLike(scope) &&
                scope !== node &&
                scope.pos <= node.pos &&
                scope.end >= node.end
              ) {
                captures.add(child.text);
              }
            }
          }
          ts.forEachChild(child, scan);
        };
        scan(node.body);
        const argumentsList = [...captures];
        const parameters = [
          ...argumentsList,
          ...node.parameters.map((parameter) => parameter.getText(file)),
        ].join(', ');
        const body = ts.factory.updateBlock(
          node.body,
          node.body.statements.filter((statement) => statement !== directive),
        );
        const type = node.type ? ': ' + node.type.getText(file) : '';
        definitions.push(
          `export async function ${name}(${parameters})${type} ${printer.printNode(ts.EmitHint.Unspecified, body, file)}`,
        );
        const bound = argumentsList.length
          ? `${reference}.bind(null, ${argumentsList.join(', ')})`
          : reference;
        const replacement =
          ts.isFunctionDeclaration(node) && node.name
            ? `const ${node.name.text} = ${bound};`
            : bound;
        edits.push({
          start: node.getStart(file),
          end: node.getEnd(),
          replacement,
        });
        definitions.push(
          `import { ${name} as ${reference} } from ${JSON.stringify('./' + basename(fileName) + '?' + ACTION_QUERY)};`,
        );
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  if (proxy) {
    // Distinct exports keep Parcel from folding these references into their
    // unregistered implementations during scope hoisting.
    const imports = names.map((name, index) => `${name} as action${index}`);
    const exports = names.map(
      (name, index) =>
        `export async function ${name}(...args) { return action${index}(...args); }`,
    );
    return [
      "'use server';",
      `import { ${imports.join(', ')} } from ${JSON.stringify('./' + basename(fileName))};`,
      ...exports,
    ].join('\n');
  }
  for (const { start, end, replacement } of edits.reverse()) {
    source = source.slice(0, start) + replacement + source.slice(end);
  }
  return [source, ...definitions].join('\n');
}

export function createTransformer(sourceDir: string) {
  return new Transformer({
    async transform({ asset, options }) {
      const original = await asset.getCode();
      let code = original;
      const actionProxy = asset.query.has(ACTION_QUERY);
      if (
        actionProxy ||
        (asset.env.context === 'react-server' &&
          /['"]use server['"]/.test(code))
      ) {
        code = transformInlineActions(asset.filePath, code, actionProxy);
      }
      if (
        asset.env.context === 'react-server' &&
        !asset.query.has(CLIENT_QUERY) &&
        code.includes('unstable_allowServer') &&
        code.includes('use client')
      ) {
        code = transformAllowServer(asset.filePath, code);
      }
      if (
        asset.filePath.startsWith(sourceDir) &&
        (code.includes('import.meta') || code.includes('process.env'))
      ) {
        const values = Object.fromEntries(
          Object.entries(options.env).filter(([key]) =>
            key.startsWith('WAKU_PUBLIC_'),
          ),
        );
        const env = JSON.stringify({
          ...values,
          DEV: options.env.NODE_ENV === 'development',
          PROD: options.env.NODE_ENV === 'production',
          MODE: options.env.NODE_ENV,
          SSR: asset.env.isServer(),
        });
        const file = ts.createSourceFile(
          asset.filePath,
          code,
          ts.ScriptTarget.Latest,
          true,
        );
        const edits: { start: number; end: number; replacement: string }[] = [];
        const visit = (node: ts.Node) => {
          if (ts.isPropertyAccessExpression(node)) {
            const { expression, name } = node;
            if (
              name.text === 'env' &&
              ts.isMetaProperty(expression) &&
              expression.keywordToken === ts.SyntaxKind.ImportKeyword
            ) {
              edits.push({
                start: node.getStart(file),
                end: node.end,
                replacement: '(' + env + ')',
              });
              return;
            }
            if (
              asset.env.isBrowser() &&
              ts.isPropertyAccessExpression(expression) &&
              ts.isIdentifier(expression.expression) &&
              expression.expression.text === 'process' &&
              expression.name.text === 'env' &&
              name.text.startsWith('WAKU_PUBLIC_')
            ) {
              edits.push({
                start: node.getStart(file),
                end: node.end,
                replacement: JSON.stringify(values[name.text]) ?? 'undefined',
              });
              return;
            }
          }
          ts.forEachChild(node, visit);
        };
        visit(file);
        for (const { start, end, replacement } of edits.reverse()) {
          code = code.slice(0, start) + replacement + code.slice(end);
        }
      }
      if (code !== original) {
        asset.setCode(code);
      }
      return [asset];
    },
  });
}
