require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const csv = require('csv-parser');
const fs = require('fs');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const app = express();

// Middleware configuration
app.use(cors());
app.use(express.json({ limit: '50mb' })); 

// Setup multer for temporary file uploads
const upload = multer({ dest: 'uploads/' });

// Initialize the Google Generative AI client using our API key
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// --- ROUTE 1: Health Check ---
app.get('/api/health', (req, res) => {
    res.status(200).json({ status: 'Backend is running smoothly!' });
});

// --- ROUTE 2: CSV Upload & Parse (Preview Mode) ---
app.post('/api/upload', upload.single('file'), (req, res) => {
    const results = [];

    if (!req.file) {
        return res.status(400).json({ error: 'No file was uploaded' });
    }
    
    // Read the file, parse it line by line using csv-parser
    fs.createReadStream(req.file.path)
        .pipe(csv())
        .on('data', (data) => results.push(data))
        .on('end', () => {
            // Cleanup the temp file once done parsing
            fs.unlinkSync(req.file.path);
            res.status(200).json({ 
                message: 'Success', 
                totalRows: results.length,
                preview: results.slice(0, 10), // Return up to 10 rows for preview table
                fullData: results
            });
        }) 
        .on('error', (error) => {
            console.error("Error reading CSV:", error);
            res.status(500).json({ error: 'Failed to parse the csv file.' });
        });
});

// --- ROUTE 3: AI Processing ---
// This route takes a batch of raw records, sends it to Gemini for intelligent mapping,
// and then filters and normalizes the results based on our GrowEasy CRM rules.
app.post('/api/process-ai', async (req, res) => {
    try {
        const { records } = req.body;
        if (!records || records.length === 0) {
            return res.status(400).json({ error: 'No records provided' });
        }

        const apiKey = process.env.GEMINI_API_KEY;
        const validCRMStatuses = ["GOOD_LEAD_FOLLOW_UP", "DID_NOT_CONNECT", "BAD_LEAD", "SALE_DONE"];
        const validDataSources = ["leads_on_demand", "meridian_tower", "eden_park", "varah_swamy", "sarjapur_plots"];

        // --- DEMO FALLBACK MODE ---
        // If no GEMINI_API_KEY is defined, map fields programmatically so the app still functions!
        if (!apiKey) {
            console.log("⚠️ GEMINI_API_KEY not set. Running in DEMO/HEURISTIC mapping mode...");
            const processedData = [];
            let skippedCount = 0;

            for (const record of records) {
                let name = "";
                let email = "";
                let phone = "";
                let countryCode = "+91";
                let company = "";
                let city = "";
                let state = "";
                let country = "";
                let crmStatus = "GOOD_LEAD_FOLLOW_UP";
                let dataSource = "";
                let crmNote = "";
                let possessionTime = "";
                let description = "";
                let createdAt = new Date().toISOString();

                // Look through raw key-value pairs
                for (const [key, value] of Object.entries(record)) {
                    if (!value) continue;
                    const valStr = String(value).trim();
                    const keyLower = key.toLowerCase();

                    if (keyLower.includes('name')) {
                        name = valStr;
                    } else if (keyLower.includes('email') || keyLower.includes('mail')) {
                        email = valStr;
                    } else if (keyLower.includes('phone') || keyLower.includes('mobile') || keyLower.includes('contact')) {
                        phone = valStr;
                    } else if (keyLower.includes('country') && keyLower.includes('code') || keyLower.includes('prefix')) {
                        countryCode = valStr;
                    } else if (keyLower.includes('company') || keyLower.includes('org')) {
                        company = valStr;
                    } else if (keyLower.includes('city') || keyLower.includes('town')) {
                        city = valStr;
                    } else if (keyLower.includes('state') || keyLower.includes('region')) {
                        state = valStr;
                    } else if (keyLower.includes('country')) {
                        country = valStr;
                    } else if (keyLower.includes('status')) {
                        const upperVal = valStr.toUpperCase();
                        if (upperVal.includes('CONNECT')) crmStatus = "DID_NOT_CONNECT";
                        else if (upperVal.includes('BAD') || upperVal.includes('JUNK') || upperVal.includes('NOT')) crmStatus = "BAD_LEAD";
                        else if (upperVal.includes('SALE') || upperVal.includes('DONE')) crmStatus = "SALE_DONE";
                    } else if (keyLower.includes('source') || keyLower.includes('tag')) {
                        dataSource = valStr;
                    } else if (keyLower.includes('note') || keyLower.includes('remark') || keyLower.includes('comment')) {
                        crmNote = valStr;
                    } else if (keyLower.includes('possession')) {
                        possessionTime = valStr;
                    } else if (keyLower.includes('desc')) {
                        description = valStr;
                    } else if (keyLower.includes('date') || keyLower.includes('time') || keyLower.includes('registered')) {
                        createdAt = valStr;
                    } else {
                        crmNote += (crmNote ? " | " : "") + `${key}: ${valStr}`;
                    }
                }

                // Check Rule 7: Skip records with neither email nor phone
                const hasEmail = email && email.trim().length > 0;
                const hasMobile = phone && phone.trim().length > 0;

                if (!hasEmail && !hasMobile) {
                    skippedCount++;
                    continue;
                }

                // Clean phone number / country code
                if (phone.startsWith('+')) {
                    const match = phone.match(/^(\+\d+)\s*(.*)$/);
                    if (match) {
                        countryCode = match[1];
                        phone = match[2];
                    }
                }

                // Map data source to allowed list
                let matchedSource = "";
                const cleanSource = dataSource.toLowerCase().replace(/[\s_-]/g, '');
                for (const validSrc of validDataSources) {
                    const cleanValid = validSrc.replace(/_/g, '');
                    if (cleanSource.includes(cleanValid) || cleanValid.includes(cleanSource)) {
                        matchedSource = validSrc;
                        break;
                    }
                }

                // Normalize date
                let finalDate = new Date().toISOString();
                try {
                    const d = new Date(createdAt);
                    if (!isNaN(d.getTime())) {
                        finalDate = d.toISOString();
                    }
                } catch(e){}

                processedData.push({
                    created_at: finalDate,
                    name: name || "Unknown Lead",
                    email,
                    country_code: countryCode,
                    mobile_without_country_code: phone,
                    company,
                    city,
                    state,
                    country,
                    lead_owner: "Demo Representative",
                    crm_status: crmStatus,
                    crm_note: crmNote || "Imported via Demo Mode.",
                    data_source: matchedSource,
                    possession_time: possessionTime,
                    description
                });
            }

            return res.status(200).json({ 
                success: true, 
                demo: true,
                processedData,
                skippedCount,
                totalCount: records.length
            });
        }

        // Define a strict schema for Gemini to respond with.
        // This guarantees that we get valid, structured JSON without code blocks or random text!
        const leadSchema = {
            type: "object",
            properties: {
                created_at: { 
                    type: "string", 
                    description: "Lead creation date/time. Match any date/time field or use current time if missing."
                },
                name: { type: "string", description: "Lead full name" },
                email: { type: "string", description: "Primary email address. If multiple, use first one." },
                country_code: { type: "string", description: "Country dial code (e.g. +91, +1, 91)." },
                mobile_without_country_code: { type: "string", description: "Mobile number. If multiple, use first one." },
                company: { type: "string", description: "Company/Organization name" },
                city: { type: "string", description: "City" },
                state: { type: "string", description: "State" },
                country: { type: "string", description: "Country" },
                lead_owner: { type: "string", description: "Lead owner or assigned representative" },
                crm_status: { 
                    type: "string", 
                    description: "Lead status. Map to one of: GOOD_LEAD_FOLLOW_UP, DID_NOT_CONNECT, BAD_LEAD, SALE_DONE."
                },
                crm_note: { 
                    type: "string", 
                    description: "Notes, remarks, comments, and extra emails/mobiles that do not fit standard fields. Use \\n for line breaks."
                },
                data_source: { 
                    type: "string", 
                    description: "Lead source. Must match one of: leads_on_demand, meridian_tower, eden_park, varah_swamy, sarjapur_plots. Otherwise leave blank."
                },
                possession_time: { type: "string", description: "Property possession timeline" },
                description: { type: "string", description: "Additional details about the lead" }
            },
            required: [
                "created_at", "name", "email", "country_code", "mobile_without_country_code",
                "company", "city", "state", "country", "lead_owner", "crm_status", 
                "crm_note", "data_source", "possession_time", "description"
            ]
        };

        const responseSchema = {
            type: "object",
            properties: {
                leads: {
                    type: "array",
                    items: leadSchema
                }
            },
            required: ["leads"]
        };

        // System instructions to guide Gemini's mapping strategy
        const systemInstruction = `
You are an expert CRM Data Extraction Assistant. Your job is to extract lead records from messy, raw CSV data and map them into the GrowEasy CRM schema.

Here are the strict extraction rules you must follow:
1. Map arbitrary field names to our schema (e.g. "Phone", "Mobile", "Contact" -> mobile_without_country_code).
2. For created_at: convert any provided date to a standard date string. If no date is found, use the current date: "${new Date().toISOString()}".
3. Multiple Emails/Mobiles:
   - If multiple emails exist in the row, put the first one in the "email" field and append the rest into "crm_note".
   - If multiple phone numbers exist, put the first one in "mobile_without_country_code" and append the rest into "crm_note".
4. Allowed CRM Status Values: Map the status to one of these EXACT values:
   - GOOD_LEAD_FOLLOW_UP
   - DID_NOT_CONNECT
   - BAD_LEAD
   - SALE_DONE
   If the status doesn't match, map it to the closest match.
5. Allowed Data Source Values: Map the source to one of these EXACT values (or empty string "" if none match confidently):
   - leads_on_demand
   - meridian_tower
   - eden_park
   - varah_swamy
   - sarjapur_plots
6. CRM Note: Combine any extra remarks, additional info, extra emails, or extra phones here. Do not introduce raw line breaks; use escaped \\n if needed.
`;

        const model = genAI.getGenerativeModel({
            model: "gemini-2.5-flash",
            systemInstruction: systemInstruction,
            generationConfig: {
                responseMimeType: "application/json",
                responseSchema: responseSchema,
                temperature: 0.1, // Keep it deterministic for mapping consistency
            }
        });

        const prompt = `Map these raw CSV rows into CRM leads:\n${JSON.stringify(records)}`;

        console.log(`Sending batch of ${records.length} records to Gemini...`);
        const result = await model.generateContent(prompt);
        const aiResponse = result.response.text();
        
        let parsedLeads = [];
        try {
            const data = JSON.parse(aiResponse);
            parsedLeads = data.leads || [];
        } catch (e) {
            console.error("Failed to parse JSON response from Gemini:", aiResponse);
            throw new Error("Gemini returned invalid JSON structure");
        }

        const processedData = [];
        let skippedCount = 0;

        // Post-processing and strict validation on backend
        for (const lead of parsedLeads) {
            const hasEmail = lead.email && lead.email.trim().length > 0;
            const hasMobile = lead.mobile_without_country_code && lead.mobile_without_country_code.trim().length > 0;

            // GrowEasy CRM Rule 7: Skip invalid records that have neither email nor mobile number
            if (!hasEmail && !hasMobile) {
                skippedCount++;
                continue;
            }

            // Normalise status
            if (!validCRMStatuses.includes(lead.crm_status)) {
                lead.crm_status = "GOOD_LEAD_FOLLOW_UP"; // default fallback
            }

            // Normalise data source
            if (lead.data_source && !validDataSources.includes(lead.data_source)) {
                lead.data_source = ""; // reset to blank if not in allowed list
            }

            // Normalise created_at date format
            try {
                const dateObj = new Date(lead.created_at);
                if (isNaN(dateObj.getTime())) {
                    lead.created_at = new Date().toISOString(); // fallback to current date
                } else {
                    lead.created_at = dateObj.toISOString();
                }
            } catch (err) {
                lead.created_at = new Date().toISOString();
            }

            processedData.push(lead);
        }

        res.status(200).json({ 
            success: true, 
            processedData,
            skippedCount,
            totalCount: parsedLeads.length
        });
    } catch (error) {
        console.error("Backend process-ai error:", error);
        res.status(500).json({ error: 'Failed to process data with AI: ' + error.message });
    }
});

// --- START SERVER ---
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`Server is listening on port ${PORT}`);
});