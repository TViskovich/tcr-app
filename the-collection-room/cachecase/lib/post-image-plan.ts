// New Post photo preparation rules and failure messages (app/post/new.tsx,
// lib/post-images.ts). Pure — no React Native imports — so it is unit
// tested: node --test lib/post-image-plan.test.ts
//
// The server (copy-post-photo-to-share-snapshots → supabase/functions/
// _shared/share-snapshot.ts) refuses anything over MAX_IMAGE_BYTES or
// outside ALLOWED_IMAGE_MIME_TYPES (both in _shared/registry-image.ts),
// reporting 'file_too_large' / 'unsupported_type'. Posts deliberately keep
// photos at full quality (the picker runs at quality 1), so a photo that
// already meets those limits is uploaded exactly as picked. Only a photo
// the server would refuse is re-encoded — first at full resolution, then
// at progressively smaller sizes — and only as far as needed to fit.

// Mirrors MAX_IMAGE_BYTES in supabase/functions/_shared/registry-image.ts
// (kept in sync deliberately — the Edge Functions and the app share no
// build step; same convention as lib/storage.ts's own copy).
export const POST_IMAGE_MAX_BYTES = 10 * 1024 * 1024;

// Mirrors ALLOWED_IMAGE_MIME_TYPES in _shared/registry-image.ts.
const SERVER_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);

const EXTENSION_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  gif: 'image/gif',
};

// The picked file's type: the picker's mimeType when it reports one, else
// the file extension. Unknown extensions come back as `unknown/<ext>`.
export function postImageType(uri: string, mimeType?: string | null): string {
  const reported = mimeType?.split(';')[0].trim().toLowerCase();
  if (reported) return reported === 'image/jpg' ? 'image/jpeg' : reported;
  const ext = uri.split(/[?#]/)[0].split('.').pop()?.toLowerCase() ?? '';
  return EXTENSION_TYPES[ext] ?? `unknown/${ext}`;
}

export type PostImagePlan =
  | { kind: 'keep' }
  | { kind: 'reencode'; reason: 'too_large' | 'unsupported_type' }
  | { kind: 'reject'; code: PostImageErrorCode };

// bytes: the picked file's size, or null when it couldn't be read (then the
// file is kept as is and the server's own check still applies).
export function planPostImage(type: string, bytes: number | null): PostImagePlan {
  const tooLarge = bytes !== null && bytes > POST_IMAGE_MAX_BYTES;
  if (type === 'image/gif') {
    // GIFs keep their existing behavior (uploaded as picked). Re-encoding
    // would drop the animation, so an oversized one is refused instead.
    return tooLarge ? { kind: 'reject', code: 'gif_too_large' } : { kind: 'keep' };
  }
  if (SERVER_TYPES.has(type)) return tooLarge ? { kind: 'reencode', reason: 'too_large' } : { kind: 'keep' };
  return { kind: 'reencode', reason: 'unsupported_type' };
}

export type EncodeStep = { longEdge: number | null; quality: number };

// Re-encode attempts, in order, stopping at the first that fits: full
// resolution first (no resize at all), then smaller long edges — each only
// if it is actually smaller than the photo. Realistic photos fit at the
// first or second step; the last steps exist for extreme panoramas.
const RESIZE_STEPS: EncodeStep[] = [
  { longEdge: 4096, quality: 0.9 },
  { longEdge: 4096, quality: 0.8 },
  { longEdge: 3072, quality: 0.8 },
  { longEdge: 2048, quality: 0.8 },
];
export const FULL_RESOLUTION_QUALITY = 0.9;

export function encodeSteps(width: number, height: number): EncodeStep[] {
  const longEdge = Math.max(width, height);
  return [
    { longEdge: null, quality: FULL_RESOLUTION_QUALITY },
    ...RESIZE_STEPS.filter((step) => step.longEdge !== null && step.longEdge < longEdge),
  ];
}

// Target size for a step, preserving aspect ratio.
export function resizedDimensions(width: number, height: number, longEdge: number) {
  return width >= height
    ? { width: longEdge, height: Math.max(1, Math.round((height / width) * longEdge)) }
    : { width: Math.max(1, Math.round((width / height) * longEdge)), height: longEdge };
}

// ── Failures ────────────────────────────────────────────────────────────

// Local (on-device) preparation failures — nothing has been uploaded yet.
export type PostImageErrorCode = 'unreadable' | 'too_large' | 'gif_too_large';

export class PostImageError extends Error {
  readonly code: PostImageErrorCode;
  constructor(code: PostImageErrorCode) {
    super(`post_image_${code}`);
    this.code = code;
    this.name = 'PostImageError';
  }
}

// Upload/server-side failures, after preparation succeeded.
//   network  — the request never completed (offline, timed out).
//   rejected — the server refused the photo itself (size/type).
//   failed   — any other server-side failure.
export type PostUploadFailureKind = 'network' | 'rejected' | 'failed';

export class PostUploadError extends Error {
  readonly kind: PostUploadFailureKind;
  constructor(kind: PostUploadFailureKind, detail: string) {
    super(detail);
    this.kind = kind;
    this.name = 'PostUploadError';
  }
}

// A Storage upload error message (lib/storage.ts uploadItemImage rethrows
// the Storage error's message).
export function classifyUploadError(message: string): PostUploadFailureKind {
  if (/network request failed|failed to fetch|network|timed? ?out|offline|internet/i.test(message)) return 'network';
  if (/too large|payload|maximum allowed size|exceeded|mime|content[- ]type|not supported|invalid.*type/i.test(message)) {
    return 'rejected';
  }
  return 'failed';
}

// A copy function's failure reason (lib/share-snapshots.ts): the function's
// own CopyFailureReason, or the supabase-js error name when the request
// itself failed.
export function classifyCopyFailure(reason: string | undefined): PostUploadFailureKind {
  if (reason === 'file_too_large' || reason === 'unsupported_type') return 'rejected';
  if (reason === 'FunctionsFetchError') return 'network';
  return 'failed';
}

// When several attachments fail differently, report the most actionable:
// a refused photo first (the user must change it), then a server failure,
// then connectivity.
export function mostRelevantFailure(kinds: PostUploadFailureKind[]): PostUploadFailureKind {
  if (kinds.includes('rejected')) return 'rejected';
  if (kinds.includes('failed')) return 'failed';
  return 'network';
}

export type AlertCopy = { title: string; message: string };

// photoNumber: 1-based position among the post's attachments; total: how
// many attachments the post has (a single photo isn't numbered).
export function preparationFailureAlert(code: PostImageErrorCode, photoNumber: number, total: number): AlertCopy {
  const which = total > 1 ? `Photo ${photoNumber}` : 'This photo';
  switch (code) {
    case 'unreadable':
      return {
        title: "Photo can't be used",
        message: `${which} couldn't be opened — it may be damaged or in an unsupported format. Remove it or choose a different photo.`,
      };
    case 'too_large':
      return {
        title: 'Photo too large',
        message: `${which} is too large to post, even after resizing. Remove it or choose a smaller photo.`,
      };
    case 'gif_too_large':
      return {
        title: 'GIF too large',
        message: `${which} is a GIF over 10 MB. GIFs can't be resized without losing their animation — choose a smaller GIF or a photo.`,
      };
  }
}

export function uploadFailureAlert(kind: PostUploadFailureKind): AlertCopy {
  switch (kind) {
    case 'network':
      return { title: 'Post failed', message: "Couldn't upload your photos. Check your connection and try again." };
    case 'rejected':
      return {
        title: 'Post failed',
        message: "One of your photos couldn't be accepted. Remove it or choose a different photo, then try again.",
      };
    case 'failed':
      return { title: 'Post failed', message: 'Something went wrong saving your photos. Please try again.' };
  }
}
