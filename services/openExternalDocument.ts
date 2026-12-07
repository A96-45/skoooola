import { Linking, Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';

function inferMimeType(uri: string): string {
  const extension = uri.split(/[?#]/)[0].split('.').pop()?.toLowerCase();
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
export async function openExternalDocument(uri: string, mimeType?: string | null): Promise<void> {
  if (!uri) throw new Error('There is no document to open.');
  if (Platform.OS === 'android' && /^(file|content):\/\//i.test(uri)) {
    const contentUri = uri.startsWith('content://') ? uri : await FileSystem.getContentUriAsync(uri);
    const IntentLauncher = await import('expo-intent-launcher');
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data: contentUri,
      type: mimeType || inferMimeType(uri),
      flags: 1,
    });
    return;
  }
  await Linking.openURL(uri);
}
