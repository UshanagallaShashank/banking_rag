/**
 * RAG Retriever
 * ─────────────────────────────────────────────────────────────────
 * Given a user question, find top-K most relevant rows.
 * Uses DB-side vector search if available, falls back to JS math.
 * ─────────────────────────────────────────────────────────────────
 */

import { Client } from 'pg';
import * as dotenv from 'dotenv';
import { logger, traceStep } from '../logger';
import { EmbeddingProvider } from '../providers/embeddings';
import { cosineSimilarity } from '../utils/ai-helpers';

dotenv.config();

const dbConfig = {
    user: process.env.user,
    host: process.env.host,
    database: process.env.database,
    password: process.env.password,
    port: parseInt(process.env.port || '5432'),
};

export interface RetrievedDoc {
    id: number;
    query: string;
    response: string;
    similarity: number;
}

const embedder = EmbeddingProvider.getEmbeddings();

export async function retrieve(question: string, topK = 5): Promise<RetrievedDoc[]> {
    const db = new Client(dbConfig);
    await db.connect();

    try {
        logger.info(`Searching for: "${question}"`);

        const [queryVector] = await traceStep('embed-query', { question }, () =>
            embedder.embedDocuments([question])
        );

        const res = await db.query(`
      SELECT data_type FROM information_schema.columns 
      WHERE table_name = 'chatbot_embeddings' AND column_name = 'embedding'
    `);
        const isVector = res.rows[0]?.data_type === 'USER-DEFINED';

        if (isVector) {
            return await traceStep('db-vector-search', { topK }, async () => {
                const vectorStr = `[${queryVector.join(',')}]`;
                const { rows } = await db.query<RetrievedDoc>(
                    `SELECT bc.id, bc.query, bc.response, 1 - (ce.embedding <=> $1::vector) AS similarity
           FROM chatbot_embeddings ce
           JOIN banking_chatbot bc ON bc.id = ce.table1_id
           ORDER BY ce.embedding <=> $1::vector LIMIT $2`,
                    [vectorStr, topK]
                );
                return rows;
            });
        } else {
            return await traceStep('js-fallback-search', { topK }, async () => {
                const { rows } = await db.query<{ id: number; query: string; response: string; embedding: any }>(
                    `SELECT bc.id, bc.query, bc.response, ce.embedding 
           FROM chatbot_embeddings ce 
           JOIN banking_chatbot bc ON bc.id = ce.table1_id`
                );

                return rows
                    .map(r => ({
                        id: r.id,
                        query: r.query,
                        response: r.response,
                        similarity: cosineSimilarity(queryVector, typeof r.embedding === 'string' ? JSON.parse(r.embedding) : r.embedding)
                    }))
                    .sort((a, b) => b.similarity - a.similarity)
                    .slice(0, topK);
            });
        }
    } finally {
        await db.end();
    }
}

if (require.main === module) {
    const q = process.argv[2] || 'How to open an account?';
    retrieve(q).then(docs => {
        docs.forEach((d, i) => logger.info(`[${i + 1}] ${(d.similarity * 100).toFixed(1)}% - ${d.query}`));
    });
}