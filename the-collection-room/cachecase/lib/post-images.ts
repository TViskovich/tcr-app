import { File } from 'expo-file-system';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { Image } from 'react-native';

import {
  encodeSteps,
  planPostImage,
  PostImageError,
  postImageType,
  POST_IMAGE_MAX_BYTES,
  resizedDimensions,
} from './post-image-plan';

// On-device preparation for a New Post library photo (app/post/new.tsx),
// run for every photo BEFORE anything is uploaded — rules and rationale in
// lib/post-image-plan.ts. A photo the server will accept is returned
// unchanged (same file, same bytes); one it would refuse is re-encoded to
// JPEG only as far as needed to fit. Throws PostImageError on failure.

export type PostImageSource = {
  uri: string;
  mimeType?: string | null;
  width?: number | null;
  height?: number | null;
  fileSize?: number | null;
};

export type PreparedPostImage = { uri: string; reencoded: boolean };

// Also used by lib/upload-images.ts (Profile photo / Collection cover).
export function fileBytes(uri: string): number | null {
  try {
    const size = new File(uri).size;
    return typeof size === 'number' && size >= 0 ? size : null;
  } catch {
    return null;
  }
}

export function imageSize(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    Image.getSize(uri, (width, height) => resolve({ width, height }), reject);
  });
}

export async function preparePostImage(source: PostImageSource): Promise<PreparedPostImage> {
  const bytes = fileBytes(source.uri) ?? source.fileSize ?? null;
  if (bytes === 0) throw new PostImageError('unreadable');

  // The picker only reports dimensions for an image it could decode; when
  // they're missing, decoding the header here both confirms the file is a
  // readable image and gives the size the resize steps need.
  let width = source.width ?? 0;
  let height = source.height ?? 0;
  if (!(width > 0 && height > 0)) {
    try {
      ({ width, height } = await imageSize(source.uri));
    } catch {
      throw new PostImageError('unreadable');
    }
    if (!(width > 0 && height > 0)) throw new PostImageError('unreadable');
  }

  const plan = planPostImage(postImageType(source.uri, source.mimeType), bytes);
  if (plan.kind === 'keep') return { uri: source.uri, reencoded: false };
  if (plan.kind === 'reject') throw new PostImageError(plan.code);

  for (const step of encodeSteps(width, height)) {
    let result;
    try {
      result = await manipulateAsync(
        source.uri,
        step.longEdge === null ? [] : [{ resize: resizedDimensions(width, height, step.longEdge) }],
        { compress: step.quality, format: SaveFormat.JPEG },
      );
    } catch {
      throw new PostImageError('unreadable');
    }
    const size = fileBytes(result.uri);
    if (size !== null && size > 0 && size <= POST_IMAGE_MAX_BYTES) return { uri: result.uri, reencoded: true };
    // Too big (or unmeasurable) — discard this attempt and try the next step.
    try {
      new File(result.uri).delete();
    } catch {
      // A leftover cache file is harmless; the OS clears the cache directory.
    }
  }
  throw new PostImageError('too_large');
}
