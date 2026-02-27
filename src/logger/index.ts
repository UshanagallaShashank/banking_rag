/**
 * Logger & LangSmith Tracer Setup
 * - Winston for structured file + console logging
 * - LangSmith client for pipeline tracing
 */
import winston from 'winston';
import { Client as LangSmithClient } from 'langsmith';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';
dotenv.config();

// Ensure logs directory exists
const LOGS_DIR = path.resolve('logs');
if (!fs.existsSync(LOGS_DIR)) {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
}

// ─────────────────────────────────────────────
// Winston Logger
// ─────────────────────────────────────────────
const { combine, timestamp, printf, colorize, errors } = winston.format;

const logFormat = printf(({ level, message, timestamp, stack }) => {
    return `[${timestamp}] ${level}: ${stack || message}`;
});

export const logger = winston.createLogger({
    level: process.env.LOG_LEVEL || 'info',
    format: combine(
        timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        errors({ stack: true }),
        logFormat
    ),
    transports: [
        // Pretty console output
        new winston.transports.Console({
            format: combine(colorize(), timestamp({ format: 'HH:mm:ss' }), logFormat),
        }),
        // Persistent file log
        new winston.transports.File({
            filename: 'logs/pipeline.log',
            maxsize: 5 * 1024 * 1024, // 5MB rotate
            maxFiles: 3,
        }),
        // Separate error log
        new winston.transports.File({
            filename: 'logs/error.log',
            level: 'error',
            maxsize: 5 * 1024 * 1024,
            maxFiles: 2,
        }),
    ],
});

logger.info('🚀 Logger initialized. Writing logs to console and ./logs/');


// ─────────────────────────────────────────────
// LangSmith Client
// ─────────────────────────────────────────────
export const langSmithClient = new LangSmithClient({
    apiKey: process.env.LANGSMITH_API_KEY,
    apiUrl: process.env.LANGCHAIN_ENDPOINT || 'https://api.smith.langchain.com',
});

/**
 * Wrap a pipeline step with a LangSmith Run trace.
 * Usage:
 *   const result = await traceStep('embed-doc', { docId }, async () => doWork());
 */
export async function traceStep<T>(
    name: string,
    inputs: Record<string, unknown>,
    fn: () => Promise<T>
): Promise<T> {
    const isTracingEnabled = process.env.LANGCHAIN_TRACING_V2 === 'true';
    const runId = crypto.randomUUID();
    const projectName = process.env.LANGCHAIN_PROJECT || 'banking-rag-pipeline';

    if (isTracingEnabled) {
        try {
            await langSmithClient.createRun({
                id: runId,
                name,
                run_type: 'chain',
                inputs,
                project_name: projectName,
                start_time: Date.now(),
            });
        } catch (err) {
            logger.warn(`Failed to create LangSmith run: ${err instanceof Error ? err.message : String(err)}`);
        }
    }

    try {
        const output = await fn();

        if (isTracingEnabled) {
            try {
                await langSmithClient.updateRun(runId, {
                    outputs: { result: JSON.stringify(output) },
                    end_time: Date.now(),
                });
            } catch (err) {
                logger.warn(`Failed to update LangSmith run: ${err instanceof Error ? err.message : String(err)}`);
            }
        }

        return output;
    } catch (err) {
        if (isTracingEnabled) {
            try {
                await langSmithClient.updateRun(runId, {
                    error: String(err),
                    end_time: Date.now(),
                });
            } catch (tracingErr) {
                logger.warn(`Failed to update LangSmith error run: ${tracingErr instanceof Error ? tracingErr.message : String(tracingErr)}`);
            }
        }
        throw err;
    }
}
