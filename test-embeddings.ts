import { GoogleGenerativeAIEmbeddings } from '@langchain/google-genai';
import { TaskType } from "@google/generative-ai";
import * as dotenv from 'dotenv';
dotenv.config();

const failingText = "Query: How do I set up an automatic transfer between accounts?\nResponse: Set up an automatic transfer by following these steps.";

async function debugGemini() {
    console.log('--- GEMINI RAW DEBUG ---');
    console.log('Key:', process.env.GOOGLE_API_KEY ? 'Present' : 'MISSING');

    try {
        const embeddings = new GoogleGenerativeAIEmbeddings({
            apiKey: process.env.GOOGLE_API_KEY,
            modelName: "models/text-embedding-004",
            taskType: TaskType.RETRIEVAL_DOCUMENT,
            title: "Debug Test",
        });

        console.log('Sending text to AI...');

        // We use the underlying client to see raw data if possible
        // @ts-ignore - reaching into internals for debug
        const client = embeddings.client;
        const res = await embeddings.embedDocuments([failingText]);

        console.log('Result length:', res.length);
        console.log('Result content:', JSON.stringify(res[0]));

        if (res[0].length === 0) {
            console.log('⚠️ ALERT: Received an empty array []. This means the model succeeded but returned no data.');
            console.log('Trying without TaskType/Title...');
            const fallback = new GoogleGenerativeAIEmbeddings({
                apiKey: process.env.GOOGLE_API_KEY,
                modelName: "models/text-embedding-004",
            });
            const res2 = await fallback.embedQuery(failingText);
            console.log('Fallback (embedQuery) length:', res2.length);
        } else {
            console.log('✅ Success! Dimensions:', res[0].length);
        }

    } catch (e: any) {
        console.error('FAILED with error:');
        console.error('Message:', e.message);
        console.error('Status:', e.status);
        if (e.errorDetails) console.error('Details:', JSON.stringify(e.errorDetails, null, 2));
    }
}

debugGemini();
