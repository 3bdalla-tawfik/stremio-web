export const UPDATE = {
    checkMs: 6 * 60 * 60 * 1000,
    timeoutMs: 15000,
    // desktop/publish.ps1 uploads here.
    file: 'releases/Stremio-Party-Windows.zip',
} as const;

export type Update = { version: number; address: string };

const fileAddress = (projectId: string) =>
    `https://firebasestorage.googleapis.com/v0/b/${projectId}.firebasestorage.app/o/${encodeURIComponent(UPDATE.file)}`;

export function readVersion(value: unknown) {
    const version = typeof value === 'string' && /^\d{1,6}$/.test(value.trim()) ? Number(value) : 0;
    return version > 0 ? version : null;
}

// The newest published app, or null when this one is current.
export async function findUpdate(projectId: string, current: number, load: typeof fetch = fetch): Promise<Update | null> {
    const address = fileAddress(projectId);
    const response = await load(address, { cache: 'no-store', signal: AbortSignal.timeout(UPDATE.timeoutMs) });
    // Nothing was published yet.
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Firebase Storage answered ${response.status}`);
    const file: { metadata?: { version?: unknown } } = await response.json();
    const version = readVersion(file.metadata?.version);
    return version !== null && version > current ? { version, address: `${address}?alt=media` } : null;
}
