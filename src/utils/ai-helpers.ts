import * as crypto from 'crypto';

/**
 * AI Utilities & Helpers
 * ────────────────────────────────────────────────────────────────
 * Common functions used across embedder, retriever, and providers.
 * ────────────────────────────────────────────────────────────────
 */

/**
 * Computes a stable MD5 checksum for deduping content.
 */
export function computeChecksum(query: string, response: string): string {
    return crypto
        .createHash('md5')
        .update(`${query.trim()}|||${response.trim()}`)
        .digest('hex');
}

/**
 * Calculates cosine similarity between two vectors.
 * Used for in-memory retrieval fallback.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length) return 0;

    let dotProduct = 0;
    let mA = 0;
    let mB = 0;

    for (let i = 0; i < a.length; i++) {
        dotProduct += a[i] * b[i];
        mA += a[i] * a[i];
        mB += b[i] * b[i];
    }

    const magnitude = Math.sqrt(mA) * Math.sqrt(mB);
    return magnitude === 0 ? 0 : dotProduct / magnitude;
}

/**
 * Chunk an array into smaller batches.
 */
export function chunkArray<T>(array: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < array.length; i += size) {
        chunks.push(array.slice(i, i + size));
    }
    return chunks;
}
