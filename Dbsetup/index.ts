import { Client } from 'pg';
import * as fs from 'fs';
import csv from 'csv-parser';

import * as dotenv from 'dotenv';
dotenv.config();

const dbConfig = {
    user: process.env.user,
    host: process.env.host,
    database: process.env.database,
    password: process.env.password,
    port: parseInt(process.env.port || '5432'),
};

interface CsvRow {
    Query: string;
    Response: string;
}

async function setupDatabase() {
    const client = new Client(dbConfig);

    try {
        await client.connect();
        console.log('Connected to PostgreSQL database.');

        // 1. Create TABLE1
        console.log('Creating banking_chatbot...');
        const createTable1Query = `
      CREATE TABLE IF NOT EXISTS banking_chatbot (
        id SERIAL PRIMARY KEY,
        query TEXT NOT NULL,
        response TEXT NOT NULL
      );
    `;
        await client.query(createTable1Query);

        // 2. Create TABLE2 (Embeddings)
        // Using simple TEXT for embeddings. If using pgvector, change to: embedding VECTOR(1536)
        console.log('Creating chatbot_embeddings...');
        const createTable2Query = `
      CREATE TABLE IF NOT EXISTS chatbot_embeddings (
        id SERIAL PRIMARY KEY,
        table1_id INTEGER REFERENCES banking_chatbot(id),
        embedding TEXT NOT NULL
      );
    `;
        await client.query(createTable2Query);

        // 3. Read CSV
        console.log('Reading CSV...');
        const results: CsvRow[] = [];

        await new Promise((resolve, reject) => {
            fs.createReadStream('Dummy_data/Dataset_Banking_chatbot.csv')
                .pipe(csv())
                .on('data', (data) => results.push(data))
                .on('end', resolve)
                .on('error', reject);
        });

        console.log(`Processing and inserting ${results.length} rows...`);

        // 4. Insert into TABLE1 and TABLE2
        for (const row of results) {
            if (row.Query && row.Response) {
                // Insert into TABLE1 and get the generated ID
                const insertTable1Query = 'INSERT INTO banking_chatbot (query, response) VALUES ($1, $2) RETURNING id';
                const res = await client.query(insertTable1Query, [row.Query, row.Response]);
                const table1Id = res.rows[0].id;

                // Generate dummy embedding (replace this with your actual LLM embedding call)
                // const dummyEmbedding = [0.01, 0.02, 0.03];
                // const embeddingString = JSON.stringify(dummyEmbedding);

                // // Insert into TABLE2
                // const insertTable2Query = 'INSERT INTO chatbot_embeddings (table1_id, embedding) VALUES ($1, $2)';
                // await client.query(insertTable2Query, [table1Id, embeddingString]);
            }
        }

        console.log('Successfully completed database setup and data insertion!');

    } catch (err) {
        console.error('Error setting up the database:', err);
    } finally {
        await client.end();
        console.log('Database connection closed.');
    }
}

setupDatabase();
