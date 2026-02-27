import * as dotenv from "dotenv";
dotenv.config();

const apiKey = process.env.GOOGLE_API_KEY!;
console.log("Using API key:", apiKey?.slice(0, 8) + "...");

async function main() {
    const model = "text-embedding-004";
    const baseUrl = `https://generativelanguage.googleapis.com/v1/models`;

    console.log("\n--- Test 1: batchEmbedContents (direct v1 REST) ---");
    try {
        const res = await fetch(`${baseUrl}/${model}:batchEmbedContents?key=${apiKey}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                requests: [
                    {
                        model: `models/${model}`,
                        content: { parts: [{ text: "How do I open a bank account?" }] },
                        taskType: "RETRIEVAL_DOCUMENT",
                    }
                ]
            })
        });
        if (!res.ok) { console.error("❌ HTTP", res.status, await res.text()); return; }
        const json = await res.json() as any;
        console.log("✅ Success! Embeddings count:", json.embeddings.length);
        console.log("   First vector length:", json.embeddings[0]?.values?.length);
        console.log("   Sample values:", json.embeddings[0]?.values?.slice(0, 4));
    } catch (e: any) { console.error("❌ FAILED:", e.message); }

    console.log("\n--- Test 2: embedContent / embedQuery (direct v1 REST) ---");
    try {
        const res = await fetch(`${baseUrl}/${model}:embedContent?key=${apiKey}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                model: `models/${model}`,
                content: { parts: [{ text: "How do I open a bank account?" }] },
                taskType: "RETRIEVAL_QUERY",
            })
        });
        if (!res.ok) { console.error("❌ HTTP", res.status, await res.text()); return; }
        const json = await res.json() as any;
        console.log("✅ Success! Vector length:", json.embedding?.values?.length);
    } catch (e: any) { console.error("❌ FAILED:", e.message); }
}

main();
