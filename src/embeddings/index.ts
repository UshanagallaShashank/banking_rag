/**
 * RAG Embedder (High Performance Parallel Edition)
 * ────────────────────────────────────────────────────────────────
 * 1. Read source data from DB
 * 2. Filter un-embedded rows via MD5 checksum
 * 3. Process batches IN PARALLEL using p-limit
 * 4. Log progress with structured winston logger
 * ────────────────────────────────────────────────────────────────
 */

import { Client } from 'pg';
import pLimit from 'p-limit';
import * as dotenv from 'dotenv';
import { logger, traceStep } from '../logger';
import { EmbeddingProvider } from '../providers/embeddings';
import { computeChecksum, chunkArray } from '../utils/ai-helpers';

dotenv.config();

// ── Configuration ───────────────────────────────────────────────
const CONCURRENCY_LIMIT = 1;  // Set to 1 for focused debugging
const BATCH_SIZE = 1;         // Smaller batch size to avoid truncation

const dbConfig = {
    user: process.env.user,
    host: process.env.host,
    database: process.env.database,
    password: process.env.password,
    port: parseInt(process.env.port || '5432'),
};

const embedder = EmbeddingProvider.getEmbeddings();
const DIMENSIONS = EmbeddingProvider.getDimensions();

// ── DB Helpers ──────────────────────────────────────────────────

async function ensureSchema(client: Client): Promise<void> {
    logger.info('Ensuring DB schema...');
    let hasVector = true;
    try {
        await client.query(`CREATE EXTENSION IF NOT EXISTS vector`);
    } catch (e) {
        logger.warn('pgvector extension not found. Using JSONB fallback.');
        hasVector = false;
    }

    const vectorType = hasVector ? `vector(${DIMENSIONS})` : 'jsonb';
    await client.query(`
    CREATE TABLE IF NOT EXISTS banking_chatbot (
      id SERIAL PRIMARY KEY,
      query TEXT NOT NULL,
      response TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS chatbot_embeddings (
      id SERIAL PRIMARY KEY,
      table1_id INTEGER REFERENCES banking_chatbot(id) ON DELETE CASCADE,
      checksum TEXT NOT NULL UNIQUE,
      embedding ${vectorType} NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
    logger.info(`Schema ready (Column: ${vectorType})`);
}

/** Determines whether the DB is using pgvector or jsonb */
async function getColumnInfo(client: Client) {
    const res = await client.query(`
    SELECT data_type FROM information_schema.columns 
    WHERE table_name = 'chatbot_embeddings' AND column_name = 'embedding'
  `);
    return { isVector: res.rows[0]?.data_type === 'USER-DEFINED' };
}

// ── Processor ──────────────────────────────────────────────────

export async function embedNewRows() {
    const client = new Client(dbConfig);
    await client.connect();

    try {
        await ensureSchema(client);

        // Get existing to skip dups
        const { rows: existing } = await client.query('SELECT checksum FROM chatbot_embeddings');
        const existingSet = new Set(existing.map(r => r.checksum));

        // Load sources
        const { rows: sources } = await client.query('SELECT id, query, response FROM banking_chatbot');

        const toProcess = sources.filter(r => !existingSet.has(computeChecksum(r.query, r.response)));

        const skipped = sources.length - toProcess.length;
        if (toProcess.length === 0) {
            logger.info('No new rows to process.');
            return { embedded: 0, skipped };
        }

        logger.info(`🚀 Starting parallel embedding for ${toProcess.length} rows (${CONCURRENCY_LIMIT} concurrent workers)`);

        const batches = chunkArray(toProcess, BATCH_SIZE);
        const limit = pLimit(CONCURRENCY_LIMIT);
        const { isVector } = await getColumnInfo(client);

        const tasks = batches.map((batch, index) =>
            limit(async () => {
                const batchId = index + 1;
                const texts = batch.map(r => `Query: ${r.query}\nResponse: ${r.response}`);

                logger.debug(`  Worker: Entering AI tracing step...`);
                return await traceStep(`embed-batch-${batchId}`, { size: batch.length }, async () => {
                    logger.debug(`  Worker: Inside traceStep, calling AI...`);
                    try {
                        if (batchId === 1) {
                            logger.debug(`  Sample Text (Batch 1): "${texts[0].slice(0, 100)}..."`);
                        }

                        logger.debug(`  Worker: Sending ${batch.length} rows to AI...`);
                        const vectors = await embedder.embedDocuments(texts);
                        logger.debug(`  Worker: Raw AI result type: ${typeof vectors}. IsArray: ${Array.isArray(vectors)}. Length: ${vectors?.length}`);
                        if (vectors && vectors.length > 0) {
                            logger.debug(`  Worker: First vector sample: ${JSON.stringify(vectors[0]).slice(0, 100)}`);
                        }

                        if (!vectors || vectors.length === 0) {
                            logger.error(`  ❌ Batch ${batchId} Error: AI provider returned no vectors.`);
                            return 0;
                        }

                        // Stricter check: Are the vectors actually numbers?
                        if (vectors[0].length === 0) {
                            logger.error(`  ❌ Batch ${batchId} Error: AI provider returned empty arrays []. Check if your API Key is active.`);
                            return 0;
                        }

                        logger.info(`  ✅ Batch ${batchId} AI success (Dims: ${vectors[0].length})`);

                        // Save results
                        let savedInBatch = 0;
                        for (let i = 0; i < batch.length; i++) {
                            const row = batch[i];
                            const vector = vectors[i];

                            if (!vector || vector.length === 0) continue;

                            const checksum = computeChecksum(row.query, row.response);
                            const val = isVector ? `[${vector.join(',')}]` : JSON.stringify(vector);

                            try {
                                await client.query(
                                    `INSERT INTO chatbot_embeddings (table1_id, checksum, embedding) 
                   VALUES ($1, $2, $3${isVector ? '::vector' : '::jsonb'}) 
                   ON CONFLICT (checksum) DO NOTHING`,
                                    [row.id, checksum, val]
                                );
                                savedInBatch++;
                            } catch (dbErr) {
                                logger.error(`  ❌ DB Save Failed for row ${row.id}:`, dbErr);
                            }
                        }

                        return savedInBatch;
                    } catch (err: any) {
                        const isAuthError = err.message?.includes('401') || err.message?.includes('403') || err.message?.includes('UNAUTHENTICATED');
                        if (isAuthError) {
                            logger.error(`  ❌ FATAL PROVIDER ERROR: ${err.message}. Stopping entire process.`);
                            throw err; // Re-throw to stop the whole pipeline
                        }
                        logger.error(`  ❌ Batch ${batchId} Runtime Exception:`, err);
                        return 0;
                    }
                });
            })
        );
        const results = await Promise.all(tasks);
        const total = results.reduce((a, b) => a + b, 0);

        logger.info(`🎉 Parallel processing complete. Embedded ${total} rows. Skipped ${skipped} (already done).`);
        return { embedded: total, skipped };

    } finally {
        await client.end();
    }
}

if (require.main === module) {
    embedNewRows().catch(err => {
        logger.error('Pipeline Error:', err);
        process.exit(1);
    });
}
