# 🏦 Banking RAG System

## What is RAG?
**RAG** stands for **Retrieval-Augmented Generation**. 
Think of it like an "Open Book Exam" for an AI. 
- Usually, an AI (like GPT-4) relies only on what it learned during training.
- With **RAG**, the AI first looks at a specific "knowledge base" (like your banking CSV) to find relevant facts, and *then* answers the question based on those facts.

## What are we building?
We are building an automated system that turns a simple spreadsheet of Banking Q&As into a "Smart Brain." It can automatically detect new data, turn it into mathematical vectors (embeddings), and find the best answers for customers in milliseconds.

---

## 🛠️ Project Structure
- **Automatic Pipeline**: Watches your data folder. Move a new CSV there, and it "learns" it automatically.
- **Smart Embedder**: Uses OpenAI to turn text into numbers that represent "meaning."
- **Fast Retriever**: Uses a special database (Postgres + pgvector) to find the most relevant answers using math.
- **Full Tracking**: Uses LangSmith and local logs so you can see exactly what the AI is "thinking" and doing.

## 📖 Learn More
For a deep dive into how the data flows and how the code is organized, check out our architecture guide:
👉 **[View ARCHITECTURE.md](./ARCHITECTURE.md)**

---

## 🚀 Quick Start
1. **Setup DB**: `npm run setup`
2. **Configure**: Fill in your keys in `.env` (use `.env.example` as a template).
3. **Run Pipeline**: `npm run pipeline`
4. **Test Retrieval**: `npm run retrieve "How do I reset my password?"`
5. **Auto-Watch**: `npm run watch` (Automagically process new files)
