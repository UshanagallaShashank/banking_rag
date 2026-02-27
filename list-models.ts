import * as dotenv from 'dotenv';
dotenv.config();

async function listModels() {
    const key = process.env.GOOGLE_API_KEY;
    const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${key}`;

    console.log('Fetching models from Google AI Studio...');
    try {
        const res = await fetch(url);
        const data: any = await res.json();

        if (data.error) {
            console.error('API Error:', data.error.message);
            return;
        }

        const embeddingModels = data.models.filter((m: any) => m.supportedGenerationMethods.includes('embedContent'));
        console.log('\n✅ Available Embedding Models:');
        embeddingModels.forEach((m: any) => {
            console.log(`- ${m.name}`);
        });

    } catch (e: any) {
        console.error('Fetch failed:', e.message);
    }
}

listModels();
