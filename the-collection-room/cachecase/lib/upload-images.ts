import { File } from 'expo-file-system';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

import { fileBytes, imageSize } from './post-images';
import {
  planUploadImage,
  uploadImageType,
  UploadImagePrepareError,
  type UploadImageRules,
} from './upload-image-plan';

// On-device preparation for a Profile photo or Collection cover, run right
// after the photo is picked and BEFORE anything is uploaded or changed —
// rules and rationale in lib/upload-image-plan.ts. A photo within its limits
// comes back unchanged (same file); one that isn't is re-encoded to JPEG at
// the first step that fits. Throws UploadImagePrepareError — the caller
// keeps whatever photo it had before.

export type UploadImageSource = {
  uri: string;
  mimeType?: string | null;
  width?: number | null;
  height?: number | null;
  fileSize?: number | null;
};

export type PreparedUploadImage = { uri: string; width: number; height: number; reencoded: boolean };

export async function prepareImageForUpload(
  source: UploadImageSource,
  rules: UploadImageRules,
): Promise<PreparedUploadImage> {
  const bytes = fileBytes(source.uri) ?? source.fileSize ?? null;
  if (bytes === 0) throw new UploadImagePrepareError('unreadable');

  // The picker only reports dimensions for an image it could decode; when
  // they're missing, decoding the header confirms the file is a readable
  // image and gives the size the resize needs.
  let width = source.width ?? 0;
  let height = source.height ?? 0;
  if (!(width > 0 && height > 0)) {
    try {
      ({ width, height } = await imageSize(source.uri));
    } catch {
      throw new UploadImagePrepareError('unreadable');
    }
    if (!(width > 0 && height > 0)) throw new UploadImagePrepareError('unreadable');
  }

  const plan = planUploadImage(
    {
      type: uploadImageType(source.uri, source.mimeType),
      extensionType: uploadImageType(source.uri),
      bytes,
      width,
      height,
    },
    rules,
  );
  if (plan.kind === 'keep') return { uri: source.uri, width, height, reencoded: false };

  for (const target of plan.targets) {
    let result;
    try {
      // Only the long edge is given: the manipulator keeps the photo's own
      // aspect ratio (after applying its EXIF orientation), so a photo is
      // never squashed even if its reported size ignored the orientation.
      const resize =
        target.width === width && target.height === height
          ? []
          : [{ resize: target.width >= target.height ? { width: target.width } : { height: target.height } }];
      result = await manipulateAsync(source.uri, resize, { compress: target.quality, format: SaveFormat.JPEG });
    } catch {
      throw new UploadImagePrepareError('unreadable');
    }
    const size = fileBytes(result.uri);
    if (size !== null && size > 0 && size <= rules.maxBytes) {
      return { uri: result.uri, width: result.width, height: result.height, reencoded: true };
    }
    // Too big (or unmeasurable) — discard this attempt and try the next step.
    try {
      new File(result.uri).delete();
    } catch {
      // A leftover cache file is harmless; the OS clears the cache directory.
    }
  }
  throw new UploadImagePrepareError('too_large');
}
