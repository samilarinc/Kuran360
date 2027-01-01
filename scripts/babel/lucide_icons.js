const { readFileSync } = require('fs');
const path = require('path');

const PACKAGE = 'lucide-react-native';

/** Every icon name the package exports → its file under icons/ */
const readIconFiles = () => {
  // package.json is not among the package's exports, so the folder is found from its main file (dist/cjs/...)
  const barrel = path.join(path.dirname(require.resolve(PACKAGE)), '..', 'esm', `${PACKAGE}.mjs`);
  const files = new Map();
  for (const [, names, file] of readFileSync(barrel, 'utf8').matchAll(/export \{([^}]+)\} from '\.\/icons\/([^']+)\.mjs'/g)) {
    for (const [, name] of names.matchAll(/default as (\w+)/g)) files.set(name, file);
  }
  if (files.size === 0) throw new Error(`No icons found in ${barrel}: its layout has changed`);
  return files;
};

/**
 * Metro doesn't drop unused exports, so one `import { House } from 'lucide-react-native'` puts every icon of the
 * library into the bundle. This turns it into `import House from 'lucide-react-native/icons/house'`.
 */
module.exports = ({ types: t }) => {
  const files = readIconFiles();
  return {
    name: 'lucide-icons',
    visitor: {
      ImportDeclaration(declaration) {
        const { node } = declaration;
        if (node.source.value !== PACKAGE || node.importKind === 'type') return;
        const fileOf = specifier => (t.isImportSpecifier(specifier) && specifier.importKind !== 'type' ? files.get(specifier.imported.name) : undefined);
        const icons = node.specifiers.filter(fileOf);
        if (icons.length === 0) return;
        const rest = node.specifiers.filter(specifier => !fileOf(specifier));
        declaration.replaceWithMultiple([
          ...icons.map(specifier => t.importDeclaration(
            [t.importDefaultSpecifier(specifier.local)],
            t.stringLiteral(`${PACKAGE}/icons/${fileOf(specifier)}`),
          )),
          ...(rest.length > 0 ? [t.importDeclaration(rest, node.source)] : []),
        ]);
      },
    },
  };
};
