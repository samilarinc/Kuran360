import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';

const DB_NAME = 'quran.db';

/**
 * Puts the bundled verse database (assets/quran.db, built by scripts/build_quran_db.py) where expo-sqlite
 * opens it, on first launch only. The phone app downloads and parses an 88 MB JSON instead.
 */
export async function ensureQuranDb(): Promise<void> {
  const dir = `${FileSystem.documentDirectory}SQLite`;
  const target = `${dir}/${DB_NAME}`;
  if ((await FileSystem.getInfoAsync(target)).exists) return;

  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const asset = Asset.fromModule(require('../assets/quran.db'));
  await asset.downloadAsync();
  if (!asset.localUri) throw new Error('quran.db asset has no local file');
  await FileSystem.copyAsync({ from: asset.localUri, to: target });
}
