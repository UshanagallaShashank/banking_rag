import { OpenAIEmbeddings } from '@langchain/openai';
import { GoogleGenerativeAIEmbeddings } from '@langchain/google-genai';
import { VertexAIEmbeddings } from '@langchain/google-vertexai';
import { TaskType } from "@google/generative-ai";
import { Embeddings } from '@langchain/core/embeddings';
import * as dotenv from 'dotenv';
import { logger } from '../logger';

dotenv.config();

export type ProviderType = 'gemini' | 'openai' | 'vertexai';

/**
 * Enterprise Embedding Factory
 * Handles singleton instance and provider-specific configuration.
 */
export class EmbeddingProvider {
    private static instance: Embeddings | null = null;

    static getEmbeddings(): Embeddings {
        if (this.instance) return this.instance;

        const provider = (process.env.EMBEDDING_PROVIDER || 'gemini').toLowerCase() as ProviderType;
        let instance: Embeddings;

        if (provider === 'vertexai') {
            logger.info(`Initializing Google Vertex AI Embeddings...`);
            instance = new VertexAIEmbeddings({
                model: "text-embedding-001",
                authOptions: {
                    projectId: process.env.GOOGLE_CLOUD_PROJECT,
                },
                location: process.env.GOOGLE_CLOUD_LOCATION || 'us-central1',
            });
        } else if (provider === 'gemini') {
            const apiKey = process.env.GOOGLE_API_KEY;
            if (!apiKey || apiKey === 'YOUR_GEMINI_KEY_HERE') {
                throw new Error('GOOGLE_API_KEY is missing or not set in .env');
            }

            logger.info('Initializing Google Gemini Embeddings (models/embedding-001)...');
            instance = new GoogleGenerativeAIEmbeddings({
                apiKey: apiKey,
                modelName: "models/embedding-001",
            });
        } else {
            logger.info('Initializing OpenAI Embeddings...');
            instance = new OpenAIEmbeddings({
                modelName: "text-embedding-3-small",
                openAIApiKey: process.env.OPENAI_API_KEY,
            });
        }

        this.instance = instance;
        return instance;
    }

    /**
     * Gemini/Vertex (text-embedding-004) = 768
     * OpenAI (text-embedding-3-small) = 1536
     */
    static getDimensions(): number {
        const provider = (process.env.EMBEDDING_PROVIDER || 'gemini').toLowerCase();
        return provider === 'openai' ? 1536 : 768;
    }
}
