import * as dotenv from 'dotenv';
dotenv.config();

async function rawDebug() {
    const key = process.env.GOOGLE_API_KEY;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/embedding-001:embedContent?key=${key}`;
    
    const body = {
        content: {
            parts: [{ text: "How can I open a bank account?" }]
        },
        taskType: "RETRIEVAL_DOCUMENT",
        title: "Debug Search"
    };

    console.log('--- RAW HTTP PROBE ---');
    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        
        const data = await response.json();
        console.log('Status:', response.status);
        console.log('Response Body:', JSON.stringify(data, null, 2));

        if (data.embedding && data.embedding.values) {
            console.log('✅ SUCCESS: Found vector with length:', data.embedding.values.length);
        } else {
            console.log('❌ FAIL: No embedding.values found in response.');
        }
    } catch (e: any) {
        console.error('Fetch error:', e.message);
    }
}

rawDebug();
