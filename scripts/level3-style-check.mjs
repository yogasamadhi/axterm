import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import ts from 'typescript';
import { compileClientStyle } from './client-css.mjs';
import {
  inspectStyleSource,
  inspectInlineStyle,
  mapCssVariables,
  themeDirectory,
} from './level3-style-policy.mjs';

/** Domain/layout producers declare geometry; they do not acquire theme palette ownership. */
function inlineGeometryDefinitions(tree) {
  const names = new Set();
  function walk(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === 'setProperty' &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0]) &&
      node.arguments[0].text.startsWith('--ax-')
    )
      names.add(node.arguments[0].text);
    if (
      ts.isPropertyAssignment(node) &&
      ts.isStringLiteral(node.name) &&
      node.name.text.startsWith('--ax-')
    )
      names.add(node.name.text);
    ts.forEachChild(node, walk);
  }
  walk(tree);
  return names;
}
export async function checkStyleOwnership(root = resolve(import.meta.dirname, '..')) {
  const styles = globSync(
    ['packages/{api,infra,plugins}/**/src/**/*.css', 'apps/web/src/**/*.css'],
    { cwd: root },
  ).sort();
  const sources = globSync(
    ['packages/{api,infra,plugins}/**/src/**/*.{ts,tsx}', 'apps/web/src/**/*.{ts,tsx}'],
    {
      cwd: root,
    },
  ).sort();
  const definitions = new Set();
  const errors = [];
  const { devDependencies = {} } = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
  const tailwind = devDependencies.tailwindcss;
  if (
    !/^4\.\d+\.\d+$/u.test(tailwind ?? '') ||
    ['@tailwindcss/node', '@tailwindcss/vite'].some((name) => devDependencies[name] !== tailwind)
  )
    errors.push(
      'The browser shell and Client style compiler must pin the same Tailwind CSS 4 version',
    );
  for (const path of styles)
    postcss.parse(readFileSync(resolve(root, path), 'utf8'), { from: path }).walkDecls((decl) => {
      if (decl.prop.startsWith('--ax-')) definitions.add(decl.prop);
    });
  const trees = sources.map((path) =>
    ts.createSourceFile(
      path,
      readFileSync(resolve(root, path), 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    ),
  );
  for (const tree of trees)
    for (const name of inlineGeometryDefinitions(tree)) definitions.add(name);
  const styleErrors = await Promise.all(
    styles.map(async (path) => {
      const file = resolve(root, path);
      const source = readFileSync(file, 'utf8');
      const violations = inspectStyleSource(path, source, definitions);
      if (/@apply\b/u.test(source)) {
        const compiled = await compileClientStyle(
          source.replace(/^@reference ['"]tailwindcss['"];\s*/u, ''),
          file,
        );
        violations.push(...inspectStyleSource(path, compiled, definitions));
      }
      return violations;
    }),
  );
  errors.push(...styleErrors.flat());
  for (const tree of trees) errors.push(...inspectInlineStyle(tree.fileName, tree, definitions));
  // Theme roles may depend on each other, but never on missing or legacy palette entries.
  for (const path of styles.filter((path) => path.startsWith(themeDirectory))) {
    postcss.parse(readFileSync(resolve(root, path), 'utf8')).walkDecls((decl) => {
      mapCssVariables(decl.value, (name, fallback) => {
        if (!name.startsWith('--ax-') || !definitions.has(name))
          errors.push(`${path}: Undefined theme dependency: ${name}`);
        return `var(${name}${fallback === undefined ? '' : ', ' + fallback})`;
      });
    });
  }
  if (errors.length) throw Error([...new Set(errors)].join('\n'));
  return { styles: styles.length, sourceFiles: sources.length, definitions: definitions.size };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await checkStyleOwnership();
  console.info(
    `Theme ownership passed: ${result.styles} Tailwind stylesheets and ${result.sourceFiles} sources.`,
  );
}
