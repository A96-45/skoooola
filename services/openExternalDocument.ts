import { Linking, Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';

function inferMimeType(uri: string, fileName?: string): string {
  const extension = (fileName || uri).split(/[?#]/)[0].split('.').pop()?.toLowerCase();
  const types: Record<string, string> = {
    pdf: 'application/pdf', doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
  };
  return types[extension || ''] || 'application/octet-stream';
}

/** Opens a document in the OS app resolver, granting Android apps read access. */
export async function openExternalDocument(uri: string, mimeType?: string | null, fileName?: string): Promise<void> {
  if (!uri) throw new Error('There is no document to open.');
  if (Platform.OS === 'android') {
    let localUri = uri;
    if (/^https?:\/\//i.test(uri)) {
      const filename = (fileName || decodeURIComponent(uri.split(/[?#]/)[0].split('/').pop() || 'download'))
        .replace(/[^a-zA-Z0-9._-]/g, '_');
      const destination = `${FileSystem.cacheDirectory || FileSystem.documentDirectory}${Date.now()}-${filename}`;
      const result = await FileSystem.downloadAsync(uri, destination);
      localUri = result.uri;
    }
    const contentUri = localUri.startsWith('content://') ? localUri : await FileSystem.getContentUriAsync(localUri);
    const IntentLauncher = await import('expo-intent-launcher');
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data: contentUri,
      type: mimeType || inferMimeType(uri, fileName),
      flags: 1,
    });
    return;
  }
  await Linking.openURL(uri);
}
