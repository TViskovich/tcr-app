// Preparation rules, failure classification and failure copy for the photo
// uploads that had none: Profile photo (lib/storage.ts uploadAvatar) and
// Collection cover (uploadFolderCover) — plus the DM photo upload's failure
// classification. Pure — no React Native imports — so it is unit tested:
// node --test lib/upload-image-plan.test.ts
//
// Built on New Post's rules (lib/post-image-plan.ts): the same picked-type
// detection, aspect-preserving resize and Storage error classification.
// What differs is the target: New Post only re-encodes a photo the server
// would refuse; a profile photo or cover is also capped to the largest size
// it is ever shown at, so a 48 MP original isn't uploaded (slowly, and
// sometimes past a limit) only to be shown at a fraction of that.
//
// A photo already within its limits, in a format every client shows, is
// uploaded exactly as picked (same file, same bytes, same quality). Anything
// else is re-encoded to JPEG — which also bakes in EXIF orientation — at the
// first step that fits, never smaller than needed. Aspect ratio is always
// kept, so a Collection cover's saved crop (folders.cover_crop, normalized
// 0-1 focal point) frames the re-encoded photo exactly as it framed the
// original.

import { classifyUploadError, postImageType, resizedDimensions, type PostUploadFailureKind } from './post-image-plan.ts';

export type UploadImageStep = { longEdge: number; quality: number };

export type UploadImageRules = {
  // Largest long edge uploaded as is; anything bigger is resized to it.
  maxLongEdge: number;
  // Largest file uploaded; a re-encode bigger than this tries the next step.
  maxBytes: number;
  // Re-encode attempts in order (the first should be maxLongEdge).
  steps: UploadImageStep[];
};

// Profile photo: a square crop (the picker's own editor), shown at most at
// ~480pt (3x → 1440px). Same JPEG quality the picker already uses (0.85).
export const PROFILE_PHOTO_RULES: UploadImageRules = {
  maxLongEdge: 1440,
  maxBytes: 5 * 1024 * 1024,
  steps: [
    { longEdge: 1440, quality: 0.85 },
    { longEdge: 1080, quality: 0.8 },
  ],
};

// Collection cover: framed full width in a ~1.55:1 hero, zoomable (up to 6x,
// folder-cover-adjuster.tsx). 4096 keeps a typical 12 MP photo (4032 px)
// untouched and a 48 MP one sharp when zoomed. 10 MB matches the app's other
// photo ceiling (POST_IMAGE_MAX_BYTES).
export const COLLECTION_COVER_RULES: UploadImageRules = {
  maxLongEdge: 4096,
  maxBytes: 10 * 1024 * 1024,
  steps: [
    { longEdge: 4096, quality: 0.9 },
    { longEdge: 3072, quality: 0.85 },
    { longEdge: 2048, quality: 0.8 },
  ],
};

// Uploaded as picked when within limits. HEIC/HEIF (not shown everywhere),
// GIF (a cover or profile photo is a still) and anything unknown are always
// re-encoded to JPEG.
const KEEP_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export const uploadImageType = postImageType;

export type UploadImageInput = {
  // postImageType() of the picked file.
  type: string;
  // The file's type from its extension alone (postImageType(uri)) — the
  // upload helpers name and label the object from the uri's extension, so a
  // file is only kept when that agrees with its real type.
  extensionType: string;
  bytes: number | null;
  width: number;
  height: number;
};

export type EncodeTarget = { width: number; height: number; quality: number };

export type UploadImagePlan =
  | { kind: 'keep' }
  | { kind: 'reencode'; reason: 'too_large' | 'unsupported_type' | 'too_big'; targets: EncodeTarget[] };

// Re-encode targets, in order, from the rules' steps — each clamped to the
// photo's own size (never upscaled), duplicates dropped.
export function encodeTargets(width: number, height: number, rules: UploadImageRules): EncodeTarget[] {
  const longEdge = Math.max(width, height);
  const targets: EncodeTarget[] = [];
  for (const step of rules.steps) {
    const size = longEdge > step.longEdge ? resizedDimensions(width, height, step.longEdge) : { width, height };
    const last = targets[targets.length - 1];
    if (last && last.width === size.width && last.height === size.height && last.quality <= step.quality) continue;
    targets.push({ ...size, quality: step.quality });
  }
  return targets;
}

export function planUploadImage(input: UploadImageInput, rules: UploadImageRules): UploadImagePlan {
  const targets = () => encodeTargets(input.width, input.height, rules);
  if (!KEEP_TYPES.has(input.type) || input.extensionType !== input.type) {
    return { kind: 'reencode', reason: 'unsupported_type', targets: targets() };
  }
  if (Math.max(input.width, input.height) > rules.maxLongEdge) {
    return { kind: 'reencode', reason: 'too_big', targets: targets() };
  }
  if (input.bytes !== null && input.bytes > rules.maxBytes) {
    return { kind: 'reencode', reason: 'too_large', targets: targets() };
  }
  return { kind: 'keep' };
}

// ── Failures ────────────────────────────────────────────────────────────

// On-device preparation failed — nothing was uploaded, nothing changed.
export type UploadImagePrepareCode = 'unreadable' | 'too_large';

export class UploadImagePrepareError extends Error {
  readonly code: UploadImagePrepareCode;
  constructor(code: UploadImagePrepareCode) {
    super(`upload_image_${code}`);
    this.code = code;
    this.name = 'UploadImagePrepareError';
  }
}

// The upload itself failed (lib/storage.ts / lib/dm-images.ts rethrow the
// Storage error's message and keep its status). A Storage answer with an
// HTTP status is the server talking — never a connectivity problem: 413/415
// (or a size/type message) means the photo itself was refused, anything else
// is a server-side failure. With no status, the request never completed, and
// the message decides (classifyUploadError: "Network request failed" →
// network). So "check your connection" is only ever shown for a request that
// really never reached the server.
export function classifyStorageUploadFailure(error: unknown): PostUploadFailureKind {
  const e = (error ?? {}) as { status?: unknown; statusCode?: unknown; message?: unknown };
  const message = typeof e.message === 'string' ? e.message : String(error ?? '');
  const codes = [e.status, e.statusCode].map((c) => Number(c)).filter((c) => Number.isFinite(c) && c > 0);
  if (codes.some((c) => c === 413 || c === 415)) return 'rejected';
  if (codes.some((c) => c >= 400)) return classifyUploadError(message) === 'rejected' ? 'rejected' : 'failed';
  return classifyUploadError(message);
}

// Thrown by an upload step once its failure is classified.
export class ImageUploadFailure extends Error {
  readonly kind: PostUploadFailureKind;
  constructor(kind: PostUploadFailureKind, detail: string) {
    super(detail);
    this.kind = kind;
    this.name = 'ImageUploadFailure';
  }
}

// ── Copy ────────────────────────────────────────────────────────────────

export type AlertCopy = { title: string; message: string };

export function prepareFailureAlert(code: UploadImagePrepareCode): AlertCopy {
  return code === 'too_large'
    ? { title: 'Photo too large', message: 'This photo is too large to use, even after resizing. Choose a smaller photo.' }
    : {
        title: "Photo can't be used",
        message:
          "This photo couldn't be opened. It may be damaged or in a format CacheCase doesn't support. Choose a different photo.",
      };
}

export type UploadSubject = 'profile_photo' | 'cover';

const SUBJECT: Record<UploadSubject, { title: string; noun: string }> = {
  profile_photo: { title: 'Profile photo not saved', noun: 'your profile photo' },
  cover: { title: 'Cover not saved', noun: 'your cover photo' },
};

export function uploadFailureAlert(kind: PostUploadFailureKind, subject: UploadSubject): AlertCopy {
  const { title, noun } = SUBJECT[subject];
  switch (kind) {
    case 'network':
      return { title, message: `Couldn't upload ${noun}. Check your connection and try again.` };
    case 'rejected':
      return { title, message: `${noun[0].toUpperCase()}${noun.slice(1)} couldn't be accepted. Choose a different photo.` };
    case 'failed':
      return { title, message: `Something went wrong uploading ${noun}. Please try again.` };
  }
}

// DM photo (PhotoConfirmSheet). 'failed' also covers a message the server
// refused after the photo uploaded — never a connectivity problem (an
// ambiguous, possibly-offline write is held as pending instead).
export function dmPhotoSendFailureMessage(kind: PostUploadFailureKind): string {
  switch (kind) {
    case 'network':
      return 'Couldn’t upload this photo. Check your connection and try again.';
    case 'rejected':
      return 'This photo couldn’t be sent. Choose another photo.';
    case 'failed':
      return 'Couldn’t send this photo. Please try again.';
  }
}

// Messages → Share Item (ShareItemPicker). The item send has no upload, so
// its only failures are the message insert's — and, as for a photo's
// 'failed' above, those are never a confirmed connectivity problem: an
// offline or ambiguous write is reconciled or held as 'pending' (and the
// picker closes), so only a definitive refusal, an account change or a
// write proven not to have committed reaches here.
export function dmItemShareFailureMessage(outcome: 'failed' | 'not_shareable'): string {
  return outcome === 'not_shareable' ? 'This item can’t be shared right now.' : 'Couldn’t send this item. Please try again.';
}
