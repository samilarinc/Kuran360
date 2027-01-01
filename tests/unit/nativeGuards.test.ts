import { existsSync, readFileSync, readdirSync } from 'fs';
import { join, relative } from 'path';
import ts from 'typescript';

/*
 * Every released Android build gets this JavaScript over the air, back to vc47. A native package that build lacks
 * throws as soon as it is loaded, so it may only be required behind a HAS_..._NATIVE check (constants/nativeFeatures).
 */

const ROOT = join(__dirname, '..', '..');

/** The packages with Android code in vc47. Drop names only when the oldest build that takes updates moves on. */
const IN_OLDEST_BUILD = new Set([
    '@react-native-async-storage/async-storage', '@react-native-community/datetimepicker', 'expo',
    'expo-alternate-app-icons', 'expo-asset', 'expo-audio', 'expo-constants', 'expo-crypto', 'expo-document-picker',
    'expo-eas-client', 'expo-file-system', 'expo-font', 'expo-haptics', 'expo-json-utils', 'expo-keep-awake',
    'expo-linking', 'expo-location', 'expo-manifests', 'expo-modules-core', 'expo-sensors', 'expo-sharing',
    'expo-sqlite', 'expo-structured-headers', 'expo-updates', 'expo-updates-interface', 'expo-web-browser',
    'react-native-safe-area-context', 'react-native-screens', 'react-native-svg', 'react-native-view-shot',
    'react-native-webview',
]);

/** These throw when the native side is missing; requireOptionalNativeModule gives null instead */
const THROWING_LOOKUPS = new Set(['requireNativeModule', 'requireNativeView', 'requireNativeViewManager', 'getEnforcing']);

const isMissingNative = (specifier: string): boolean => {
    if (/^[./]|^@\//.test(specifier)) return false;
    const name = specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/');
    return !IN_OLDEST_BUILD.has(name)
        && ['build.gradle', 'build.gradle.kts'].some(file => existsSync(join(ROOT, 'node_modules', name, 'android', file)));
};

/** Whether the node runs only when a HAS_..._NATIVE check holds */
const isGuarded = (node: ts.Node): boolean => {
    for (let child = node, parent = node.parent; parent; child = parent, parent = parent.parent) {
        let condition: ts.Node | null = null;
        if (ts.isConditionalExpression(parent) && child === parent.whenTrue) condition = parent.condition;
        else if (ts.isIfStatement(parent) && child === parent.thenStatement) condition = parent.expression;
        else if (ts.isBinaryExpression(parent) && child === parent.right
            && parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) condition = parent.left;
        if (condition && /(?<![!\w])HAS_\w+_NATIVE\b/.test(condition.getText())) return true;
    }
    return false;
};

const isTypeOnly = (node: ts.ImportDeclaration | ts.ExportDeclaration): boolean => {
    if (ts.isExportDeclaration(node)) return node.isTypeOnly;
    const clause = node.importClause;
    if (!clause) return false;
    const named = clause.namedBindings;
    return clause.isTypeOnly
        || (!clause.name && !!named && ts.isNamedImports(named) && named.elements.length > 0 && named.elements.every(item => item.isTypeOnly));
};

const findUnguarded = (fileName: string, text: string): string[] => {
    const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true,
        fileName.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const found: string[] = [];
    const visit = (node: ts.Node) => {
        if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
            if (!isTypeOnly(node) && isMissingNative(node.moduleSpecifier.text)) found.push(node.moduleSpecifier.text);
        } else if (ts.isCallExpression(node)) {
            const callee = ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : node.expression.getText();
            const [argument] = node.arguments;
            const loads = (callee === 'require' || callee === 'import') && argument && ts.isStringLiteralLike(argument)
                && isMissingNative(argument.text);
            if ((loads || THROWING_LOOKUPS.has(callee)) && !isGuarded(node)) found.push(loads ? argument.text : callee);
        }
        ts.forEachChild(node, visit);
    };
    visit(source);
    return found;
};

const sourceFiles = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return ['node_modules', 'android', 'ios'].includes(entry.name) ? [] : sourceFiles(path);
    return /\.[jt]sx?$/.test(entry.name) && !/\.(web|d)\.[jt]sx?$/.test(entry.name) ? [path] : [];
});

test('nothing the oldest Android build lacks is loaded without a check', () => {
    const files = [join(ROOT, 'App.tsx'), join(ROOT, 'index.js'), ...sourceFiles(join(ROOT, 'src')), ...sourceFiles(join(ROOT, 'modules'))];
    const unguarded = files.flatMap(file => findUnguarded(file, readFileSync(file, 'utf8')).map(name => `${relative(ROOT, file)}: ${name}`));
    expect(unguarded).toEqual([]);
});

// expo-network came with vc56
test.each([
    ["import * as Network from 'expo-network';", ['expo-network']],
    ["import { type NetworkState, getNetworkStateAsync } from 'expo-network';", ['expo-network']],
    ["export * from 'expo-network';", ['expo-network']],
    ["const load = () => require('expo-network');", ['expo-network']],
    ["const load = () => import('expo-network');", ['expo-network']],
    ["const network = HAS_VC56_NATIVE ? null : require('expo-network');", ['expo-network']],
    ["const network = !HAS_VC56_NATIVE && require('expo-network');", ['expo-network']],
    ["const tile = requireNativeModule('Tile');", ['requireNativeModule']],
    ["import type { NetworkState } from 'expo-network';", []],
    ["import { type NetworkState } from 'expo-network';", []],
    ["const network = !isWeb && HAS_VC56_NATIVE ? require('expo-network') : null;", []],
    ["if (HAS_VC56_NATIVE) { void import('expo-network'); }", []],
    ["const tile = requireOptionalNativeModule('Tile');", []],
    ["import * as Haptics from 'expo-haptics';", []],
])('%s', (code, expected) => {
    expect(findUnguarded('sample.ts', code)).toEqual(expected);
});
