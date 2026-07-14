require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const csv = require('csv-parser');
const fs = require('fs');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const app = express();

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' })); 
const upload = multer({ dest: 'uploads/' });

// Initialize Gemini
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// --- ROUTE 1: Health Check (This is what was missing!) ---
app.get('/api/health', (req, res) => {
    res.status(200).json({ status: 'Backend is running smoothly!' });
});

// --- ROUTE 2: CSV Upload ---
app.post('/api/upload', upload.single('file'), (req, res) => {
    const results = [];

    if (!req.file) {
        return res.status(400).json({ error: 'No file was uploaded' });
    }
    
    fs.createReadStream(req.file.path)
        .pipe(csv())
        .on('data', (data) => results.push(data))
        .on('end', () => {
            fs.unlinkSync(req.file.path);
            res.status(200).json({ 
                message: 'Success', 
                totalRows: results.length,
                preview: results.slice(0, 5),
                fullData: results
            });
        }) 
        .on('error', (error) => {
            res.status(500).json({ error: 'Failed to parse the csv file.' });
        });
});

// --- ROUTE 3: AI Processing ---
app.post('/api/process-ai', async (req, res) => {
    console.log("--- AI REQUEST RECEIVED ---");
    
    try {
        const { records } = req.body;
        if (!records || records.length === 0) {
            return res.status(400).json({ error: 'No records provided' });
        }

        const model = genAI.getGenerativeModel(
            { model: "gemini-2.5-flash" },
            {apiVersion: "v1"}
        );

        const prompt = `Convert this data into a clean JSON array: ${JSON.stringify(records)}`;

        console.log("Sending data to Gemini...");
        const result = await model.generateContent(prompt);
        const aiResponse = result.response.text();
        
        const cleanedResponse = aiResponse.replace(/```json/g, '').replace(/```/g, '').trim();
        
        console.log("Gemini processed successfully!");
        res.status(200).json({ 
            success: true, 
            processedData: JSON.parse(cleanedResponse) 
        });
    } catch (error) {
        console.error("--- BACKEND ERROR ---", error);
        res.status(500).json({ error: 'Failed to process data with AI.' });
    }
});

// --- START SERVER ---
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`Server is listening on port ${PORT}`);
});