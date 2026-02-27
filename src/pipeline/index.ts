/**
 * Automatic Pipeline Watcher
 * ─────────────────────────────────────────────────────────────────
 * Watches the Dummy_data/ folder for new/changed CSV files and
 * automatically runs the embedding pipeline when one is detected.
 *
 * Also supports a one-shot manual run via: npm run pipeline
 * ─────────────────────────────────────────────────────────────────
 * Flow:
 *   New / changed CSV detected
 *     → load rows into banking_chatbot table
 *     → call embedNewRows() in src/embeddings
 *     → checksums skip any already-embedded rows
 * ─────────────────────────────────────────────────────────────────
 */

import * as fs from 'fs';
import * as path from 'path';
import chokidar from 'chokidar';
import { Client } from 'pg';
import csv from 'csv-parser';
import * as crypto from 'crypto';
import * as dotenv from 'dotenv';
import { logger, traceStep } from '../logger';
import { embedNewRows } from '../embeddings';
dotenv.config();

// ── Config ───────────────────────────────────────────────────────
const WATCH_DIR = path.resolve('Dummy_data');
const DEBOUNCE_MS = 2000; // wait 2 s after last change before triggering

// ── DB helper ────────────────────────────────────────────────────
function makeDbClient() {
    return new Client({
        user: process.env.user,
        host: process.env.host,
        database: process.env.database,
        password: process.env.password,
        port: parseInt(process.env.port || '5432'),
    });
}

interface CsvRow {
    Query: string;
    Response: string;
}

/** MD5 of row content for CSV-level dedup */
function rowChecksum(query: string, response: string) {
    return crypto.createHash('md5').update(`${query}|||${response}`).digest('hex');
}

// ── CSV → DB ingestion ───────────────────────────────────────────
async function ingestCsv(filePath: string): Promise<number> {
    logger.info(`📄 Ingesting CSV: ${filePath}`);
    const db = makeDbClient();
    await db.connect();

    try {
        // Read existing query checksums so we don't insert duplicates in source table
        const existing = await db.query<{ checksum: string }>(
            `SELECT MD5(query || '|||' || response) AS checksum FROM banking_chatbot`
        );
        const existingSet = new Set(existing.rows.map((r) => r.checksum));

        const rows: CsvRow[] = await new Promise((resolve, reject) => {
            const results: CsvRow[] = [];
            fs.createReadStream(filePath)
                .pipe(csv())
                .on('data', (d: CsvRow) => results.push(d))
                .on('end', () => resolve(results))
                .on('error', reject);
        });

        let inserted = 0;
        for (const row of rows) {
            if (!row.Query || !row.Response) continue;
            const cs = rowChecksum(row.Query, row.Response);
            if (existingSet.has(cs)) continue; // already in source table

            await db.query(
                'INSERT INTO banking_chatbot (query, response) VALUES ($1, $2)',
                [row.Query, row.Response]
            );
            inserted++;
        }

        logger.info(`  ↳ Inserted ${inserted} new rows from CSV (${rows.length - inserted} duplicates skipped)`);
        return inserted;
    } finally {
        await db.end();
    }
}

// ── Full pipeline ────────────────────────────────────────────────
async function runPipeline(filePath: string): Promise<void> {
    logger.info('═══════════════════════════════════════════════');
    logger.info('🚀 Pipeline triggered');
    logger.info(`   File: ${filePath}`);
    logger.info('═══════════════════════════════════════════════');

    try {
        // Phase 1 – ingest CSV rows
        const inserted = await traceStep(
            'ingest-csv',
            { file: filePath },
            () => ingestCsv(filePath)
        );

        if (inserted === 0) {
            logger.info('No new rows to embed — pipeline short-circuits here.');
            return;
        }

        // Phase 2 – embed new rows (handles its own checksum dedup)
        const stats = await traceStep(
            'embed-new-rows',
            { file: filePath, newSourceRows: inserted },
            () => embedNewRows()
        );

        logger.info('═══════════════════════════════════════════════');
        logger.info(`✅ Pipeline complete — embedded: ${stats.embedded}, skipped: ${stats.skipped}`);
        logger.info('═══════════════════════════════════════════════');
    } catch (err) {
        logger.error('❌ Pipeline failed', err);
    }
}

// ── File watcher ─────────────────────────────────────────────────
function startWatcher(): void {
    logger.info(`👁  Watching folder: ${WATCH_DIR}`);

    const timers: Record<string, ReturnType<typeof setTimeout>> = {};

    const watcher = chokidar.watch(path.join(WATCH_DIR, '*.csv'), {
        persistent: true,
        ignoreInitial: false,   // also process files already in folder on startup
        awaitWriteFinish: {
            stabilityThreshold: 1000,
            pollInterval: 200,
        },
    });

    const triggerDebounced = (filePath: string) => {
        if (timers[filePath]) clearTimeout(timers[filePath]);
        timers[filePath] = setTimeout(() => {
            delete timers[filePath];
            runPipeline(filePath);
        }, DEBOUNCE_MS);
    };

    watcher
        .on('add', (p) => { logger.info(`➕ New file detected: ${p}`); triggerDebounced(p); })
        .on('change', (p) => { logger.info(`✏️  File changed: ${p}`); triggerDebounced(p); })
        .on('error', (err) => logger.error('Watcher error', err));

    process.on('SIGINT', () => {
        logger.info('Stopping watcher…');
        watcher.close();
        process.exit(0);
    });
}

// ── Entry point ──────────────────────────────────────────────────
if (require.main === module) {
    const mode = process.argv[2]; // "watch" | undefined

    if (mode === 'watch') {
        startWatcher();
    } else {
        // One-shot: run on every CSV currently in WATCH_DIR
        const csvFiles = fs
            .readdirSync(WATCH_DIR)
            .filter((f) => f.endsWith('.csv'))
            .map((f) => path.join(WATCH_DIR, f));

        if (csvFiles.length === 0) {
            logger.warn('No CSV files found in Dummy_data/');
            process.exit(0);
        }

        (async () => {
            for (const f of csvFiles) {
                await runPipeline(f);
            }
        })();
    }
}

export { runPipeline, startWatcher };
