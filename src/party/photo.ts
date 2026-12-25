export const PHOTO = {
    collection: 'photos',
    storage: 'watch-party.photo',
    accept: 'image/*',
    prefix: 'data:image/jpeg;base64,',
    // Firestore documents hold at most 1 MiB. Firestore rules repeat this limit.
    maxLength: 400000,
    maxSide: 1280,
    qualities: [0.85, 0.7, 0.55, 0.4],
    minSide: 320,
} as const;

export class PhotoError extends Error {
    constructor(message?: string, options?: ErrorOptions) {
        super(message, options);
        // The app compiles to ES5, where instanceof does not recognize Error subclasses otherwise.
        Object.setPrototypeOf(this, PhotoError.prototype);
    }
}

export const validPhoto = (image: unknown): image is string =>
    typeof image === 'string' && image.length <= PHOTO.maxLength && image.startsWith(PHOTO.prefix);

function encode(bitmap: ImageBitmap, maxSide: number) {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new PhotoError('Canvas is unavailable.');
    // JPEG has no transparency.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of PHOTO.qualities) {
        const image = canvas.toDataURL('image/jpeg', quality);
        if (validPhoto(image)) return image;
    }
    return null;
}

// Re-encode a picked file so it fits one document. This also drops metadata such as location.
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
