/**
 * DB Setup
 * ────────────────────────────────────────────────────────────────
 * Creates tables + pgvector extension, then bulk-loads the CSV
 * into banking_chatbot.  Embedding happens separately via the
 * embeddings pipeline (npm run embed).
 * ────────────────────────────────────────────────────────────────
 */
import { Client } from 'pg';
import * as fs from 'fs';
import csv from 'csv-parser';
import * as dotenv from 'dotenv';
import { logger } from '../src/logger';
dotenv.config();

const db = new Client({
    user: process.env.user,
    host: process.env.host,
    database: process.env.database,
    password: process.env.password,
    port: parseInt(process.env.port || '5432'),
});

interface CsvRow {
    Query: string;
    Response: string;
}

async function setupDatabase() {
    await db.connect();
    logger.info('✅ Connected to PostgreSQL');

    try {
        // ── pgvector extension ──────────────────────────────────────
        let hasVector = true;
        try {
            logger.info('Enabling pgvector extension...');
            await db.query('CREATE EXTENSION IF NOT EXISTS vector');
        } catch (e) {
            logger.warn('pgvector extension not found. Falling back to universal JSONB storage.');
            hasVector = false;
        }

        // ── Source table ───────────────────────────────────────────
        logger.info('Creating banking_chatbot...');
        await db.query(`
      CREATE TABLE IF NOT EXISTS banking_chatbot (
        id       SERIAL PRIMARY KEY,
        query    TEXT NOT NULL,
        response TEXT NOT NULL
      )
    `);

        // ── Embeddings table ───────────────────────────────────────────
        const vectorType = hasVector ? 'vector(1536)' : 'jsonb';
        logger.info(`Creating chatbot_embeddings (Using: ${vectorType})...`);

        await db.query(`
      CREATE TABLE IF NOT EXISTS chatbot_embeddings (
        id         SERIAL PRIMARY KEY,
        table1_id  INTEGER REFERENCES banking_chatbot(id) ON DELETE CASCADE,
        checksum   TEXT NOT NULL UNIQUE,
        embedding  ${vectorType} NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

        // ── Load CSV ───────────────────────────────────────────────
        logger.info('Reading CSV...');
        const rows: CsvRow[] = [];

        await new Promise<void>((resolve, reject) => {
            fs.createReadStream('Dummy_data/Dataset_Banking_chatbot.csv')
                .pipe(csv())
                .on('data', (d: CsvRow) => rows.push(d))
                .on('end', resolve)
                .on('error', reject);
        });

        logger.info(`Found ${rows.length} rows — inserting into banking_chatbot...`);

        let inserted = 0;
        for (const row of rows) {
            if (!row.Query || !row.Response) continue;
            await db.query(
                'INSERT INTO banking_chatbot (query, response) VALUES ($1, $2)',
                [row.Query, row.Response]
            );
            inserted++;
        }

        logger.info(`✅ Inserted ${inserted} rows into banking_chatbot`);
        logger.info('👉 Now run: npm run embed  — to generate embeddings');

    } catch (err) {
        logger.error('Setup failed:', err);
        process.exit(1);
    } finally {
        await db.end();
        logger.info('DB connection closed.');
    }
}

setupDatabase();
