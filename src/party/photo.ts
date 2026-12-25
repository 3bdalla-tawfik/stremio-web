// `folder`, `files`, `type` and `maxBytes` must match functions/constants.js and storage.rules.
export const PHOTO = {
    collection: 'photos',
    folder: 'photos',
    files: { small: 'small.jpg', large: 'large.jpg' },
    type: 'image/jpeg',
    maxBytes: 500 * 1024,
    // The function that checks uploaded files and shows them to the party.
    share: 'sharePhoto',
    storage: 'watch-party.photo',
    accept: 'image/*',
    prefix: 'data:image/jpeg;base64,',
    maxSide: 1280,
    smallSide: 256,
    qualities: [0.85, 0.7, 0.55, 0.4],
    minSide: 320,
    timeoutMs: 30000,
} as const;

// Addresses of one member's files in Firebase Storage.
export type SharedPhoto = { small: string; large: string };

export class PhotoError extends Error {
    constructor(message?: string, options?: ErrorOptions) {
        super(message, options);
        // The app compiles to ES5, where instanceof does not recognize Error subclasses otherwise.
        Object.setPrototypeOf(this, PhotoError.prototype);
    }
}

// Size of the JPEG inside a data URL. Four characters hold three bytes, and "=" fills up the last group.
function photoBytes(image: string) {
    const padding = image.endsWith('==') ? 2 : image.endsWith('=') ? 1 : 0;
    return (image.length - PHOTO.prefix.length) * 3 / 4 - padding;
}

export const validPhoto = (image: unknown): image is string =>
    typeof image === 'string' && image.startsWith(PHOTO.prefix) && photoBytes(image) <= PHOTO.maxBytes;

export function readSharedPhoto({ small, large }: { small?: unknown; large?: unknown }): SharedPhoto | null {
    return typeof small === 'string' && typeof large === 'string' ? { small, large } : null;
}

function encode(picture: ImageBitmap | HTMLImageElement, maxSide: number) {
    const scale = Math.min(1, maxSide / Math.max(picture.width, picture.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new PhotoError('Canvas is unavailable.');
    // JPEG has no transparency.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    for (const quality of PHOTO.qualities) {
        const image = canvas.toDataURL(PHOTO.type, quality);
        if (validPhoto(image)) return image;
    }
    return null;
}

// Re-encode a picked file so it stays within the size limit. This also drops metadata such as location.
export async function preparePhoto(file: File) {
    let bitmap: ImageBitmap;
    try {
        bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (failure) {
        throw new PhotoError('The file is not a supported image.', { cause: failure });
    }
    try {
        for (let side: number = PHOTO.maxSide; side >= PHOTO.minSide; side /= 2) {
            const image = encode(bitmap, side);
            if (image) return image;
        }
        throw new PhotoError('The image is too large.');
    } finally {
        bitmap.close();
    }
}

// The version shown in the member list.
export async function shrinkPhoto(image: string) {
    const picture = new Image();
    picture.src = image;
    try {
        await picture.decode();
    } catch (failure) {
        throw new PhotoError('The saved photo cannot be read.', { cause: failure });
    }
    const small = encode(picture, PHOTO.smallSide);
    if (!small) throw new PhotoError('The image is too large.');
    return small;
}
