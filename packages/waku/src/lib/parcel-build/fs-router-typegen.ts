import { existsSync, readFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import ts from 'typescript';
// Layering rule: src/lib must not import src modules outside src/lib.
// Exception: typegen must share fsRouter's path conventions.
import {
  getGrouplessPath,
  isIgnoredPath,
} from '../../router/isomorphic-utils/route-path.js';
import { EXTENSIONS, SRC_PAGES, SRC_SERVER_ENTRY } from '../constants.js';
import { joinPath } from '../utils-isomorphic/path.js';

type FsRouterDirs = {
  pagesDir?: string;
  apiDir?: string;
  slicesDir?: string;
  interceptorsDir?: string;
};

// https://tc39.es/ecma262/multipage/ecmascript-language-lexical-grammar.html#sec-names-and-keywords
// https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Lexical_grammar#identifiers
// https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Lexical_grammar#reserved_words
const toIdentifier = (input: string): string => {
  // Strip the file extension
  let identifier = input.includes('.')
    ? input.split('.').slice(0, -1).join('.')
    : input;
  // Replace any characters besides letters, numbers, underscores, and dollar signs with underscores
  identifier = identifier.replace(/[^\p{L}\p{N}_$]/gu, '_');
  // Ensure it starts with a letter
  if (/^\d/.test(identifier)) {
    identifier = '_' + identifier;
  }
  // Turn it into PascalCase
  // Since the first letter is uppercased, it will not be a reserved word
  return (
    'File_' +
    identifier
      .split('_')
      .map((part) => {
        if (part[0] === undefined) {
          return '';
        }
        return part[0].toUpperCase() + part.slice(1);
      })
      .join('')
  );
};
export const toIdentifierForTest = toIdentifier;

const toStringLiteral = (value: string) =>
  `'${value.replace(/[\\']/g, '\\$&')}'`;
export const toStringLiteralForTest = toStringLiteral;

const getImportModuleNames = (
  filePaths: string[],
): {
  [k: string]: string;
} => {
  const moduleNameCount: { [k: string]: number } = {};
  const moduleNames: { [k: string]: string } = {};
  for (const filePath of filePaths) {
    let identifier = toIdentifier(filePath);
    moduleNameCount[identifier] = (moduleNameCount[identifier] ?? -1) + 1;
    if (moduleNameCount[identifier]) {
      identifier = `${identifier}_${moduleNameCount[identifier]}`;
    }
    try {
      moduleNames[filePath.replace(/^\//, '')] = identifier;
    } catch (e) {
      console.log(e);
    }
  }
  return moduleNames;
};
export const getImportModuleNamesForTest = getImportModuleNames;

const parseModule = (filePath: string) =>
  ts.createSourceFile(
    filePath,
    readFileSync(filePath, 'utf8'),
    ts.ScriptTarget.Latest,
  );

export async function detectFsRouterUsage(srcDir: string): Promise<boolean> {
  const existingServerEntry = EXTENSIONS.map((ext) =>
    joinPath(srcDir, SRC_SERVER_ENTRY + ext),
  ).find((entriesFile) => existsSync(entriesFile));

  // managed mode if no entry
  if (!existingServerEntry) {
    return true;
  }

  try {
    const file = parseModule(existingServerEntry);
    return file.statements.some((statement) => {
      if (
        !ts.isImportDeclaration(statement) ||
        !ts.isStringLiteral(statement.moduleSpecifier) ||
        !statement.moduleSpecifier.text.startsWith('waku')
      ) {
        return false;
      }
      const bindings = statement.importClause?.namedBindings;
      return (
        bindings &&
        ts.isNamedImports(bindings) &&
        bindings.elements.some(
          (element) =>
            (element.propertyName ?? element.name).text === 'fsRouter',
        )
      );
    });
  } catch {
    return false;
  }
}

export async function generateFsRouterTypes(
  srcPath: string,
  opts?: FsRouterDirs,
) {
  const {
    pagesDir = SRC_PAGES,
    apiDir = '_api',
    slicesDir = '_slices',
    interceptorsDir = '_interceptors',
  } = opts || {};
  const pagesPath = joinPath(srcPath, pagesDir);
  const nonPageDirs = new Set([apiDir, slicesDir, interceptorsDir]);
  // Recursively collect `.tsx` files in the given directory
  const collectFiles = async (
    dir: string,
    files: string[] = [],
  ): Promise<string[]> => {
    // TODO revisit recursive option for readdir once more stable
    // https://nodejs.org/docs/latest-v20.x/api/fs.html#direntparentpath
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = joinPath(dir, entry.name);
      if (entry.isDirectory()) {
        await collectFiles(fullPath, files);
      } else {
        if (entry.name.endsWith('.tsx')) {
          files.push(fullPath.slice(pagesPath.length));
        }
      }
    }
    return files;
  };

  const fileExportsGetConfig = (filePath: string) => {
    const file = parseModule(pagesPath + filePath);
    return file.statements.some((statement) => {
      if (ts.isExportDeclaration(statement)) {
        const exports = statement.exportClause;
        return (
          exports &&
          ts.isNamedExports(exports) &&
          exports.elements.some((element) => element.name.text === 'getConfig')
        );
      }
      if (
        !ts.canHaveModifiers(statement) ||
        !ts
          .getModifiers(statement)
          ?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
      ) {
        return false;
      }
      if (ts.isFunctionDeclaration(statement)) {
        return statement.name?.text === 'getConfig';
      }
      return (
        ts.isVariableStatement(statement) &&
        statement.declarationList.declarations.some(
          (declaration) =>
            ts.isIdentifier(declaration.name) &&
            declaration.name.text === 'getConfig',
        )
      );
    });
  };

  const generateFile = (filePaths: string[]): string | null => {
    type FileInfo = { path: string; src: string; hasGetConfig: boolean };
    const fileInfo: FileInfo[] = [];
    const layoutInfo: FileInfo[] = [];
    const moduleNames = getImportModuleNames(filePaths);

    for (const filePath of filePaths) {
      // where to import the component from
      const src = filePath.replace(/^\//, '');
      let hasGetConfig: boolean;
      try {
        hasGetConfig = fileExportsGetConfig(filePath);
      } catch {
        return null;
      }

      if (
        isIgnoredPath(filePath.split('/')) ||
        nonPageDirs.has(filePath.split('/')[1]!) ||
        filePath.endsWith('/_root.tsx')
      ) {
        continue;
      } else if (filePath.endsWith('/_layout.tsx')) {
        const path = filePath.slice(0, -'/_layout.tsx'.length);
        layoutInfo.push({
          path: getGrouplessPath(path) || '/',
          src,
          hasGetConfig,
        });
      } else if (filePath.endsWith('/index.tsx')) {
        const path = filePath.slice(0, -'/index.tsx'.length);
        fileInfo.push({
          path: getGrouplessPath(path) || '/',
          src,
          hasGetConfig,
        });
      } else {
        fileInfo.push({
          path: getGrouplessPath(filePath.replace('.tsx', '')),
          src,
          hasGetConfig,
        });
      }
    }

    const hasAnyGetConfig = fileInfo.some((file) => file.hasGetConfig);
    const getConfigFiles = [...fileInfo, ...layoutInfo].filter(
      (file) => file.hasGetConfig,
    );
    const lines: string[] = [
      '// deno-fmt-ignore-file',
      '// biome-ignore-all format: generated types do not need formatting',
      '// prettier-ignore',
      hasAnyGetConfig
        ? "import type { PathsForPages, GetConfigResponse, SearchCodecsForPages } from 'waku/router';"
        : "import type { PathsForPages } from 'waku/router';",
    ];

    if (getConfigFiles.length) {
      lines.push('');
      for (const file of getConfigFiles) {
        const moduleName = moduleNames[file.src];
        lines.push(
          `// prettier-ignore`,
          `import type { getConfig as ${moduleName}_getConfig } from ${toStringLiteral(`./${pagesDir}/${file.src.replace('.tsx', '')}`)};`,
        );
      }
    }

    lines.push(
      '',
      '// prettier-ignore',
      fileInfo.length ? 'type Page =' : 'type Page = never',
    );
    for (const file of fileInfo) {
      const moduleName = moduleNames[file.src];
      if (file.hasGetConfig) {
        lines.push(
          `| ({ path: ${toStringLiteral(file.path)} } & GetConfigResponse<typeof ${moduleName}_getConfig>)`,
        );
      } else {
        lines.push(
          `| { path: ${toStringLiteral(file.path)}; render: 'static' }`,
        );
      }
    }
    lines[lines.length - 1] += ';';

    if (layoutInfo.length) {
      lines.push('', '// prettier-ignore', 'type Layout =');
      for (const file of layoutInfo) {
        const moduleName = moduleNames[file.src];
        lines.push(
          file.hasGetConfig
            ? `| ({ path: ${toStringLiteral(file.path)} } & Awaited<ReturnType<typeof ${moduleName}_getConfig>>)`
            : `| { path: ${toStringLiteral(file.path)} }`,
        );
      }
      lines[lines.length - 1] += ';';
    }

    lines.push(
      '',
      '// prettier-ignore',
      "declare module 'waku/router' {",
      '  interface RouteConfig {',
      '    paths: PathsForPages<Page>;',
      '  }',
      '  interface CreatePagesConfig {',
      '    pages: Page;',
      ...(layoutInfo.length ? ['    layouts: Layout;'] : []),
      '  }',
      ...(hasAnyGetConfig
        ? [
            '  interface SearchCodecsConfig extends SearchCodecsForPages<Page> {}',
          ]
        : []),
      '}',
      '',
    );

    const result = lines.join('\n');

    return result;
  };

  const files = (await collectFiles(pagesPath)).sort();
  if (!files.length) {
    return;
  }
  const generation = generateFile(files);
  return generation;
}
