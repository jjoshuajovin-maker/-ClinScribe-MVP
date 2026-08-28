const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const { GoogleGenAI } = require('@google/generative-ai');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5000;
const DB_PATH = path.join(__dirname, 'db.json');

// Helper to read DB
const readDB = () => {
  try {
    const data = fs.readFileSync(DB_PATH, 'utf8');
    return JSON.parse(data);
  } catch (e) {
    return [];
  }
};

// Helper to write DB
const writeDB = (data) => {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), 'utf8');
};

// 1. Process Audio Mock Endpoint
app.post('/api/process-audio', (req, res) => {
  // Normally audio file processing happens here. 
  // We mock a realistic clinical conversation.
  const mockTranscript = `Doctor: Good morning. How are you feeling?\nPatient: Not very good, doctor. I've had a sore throat and runny nose since Tuesday. Also, my body aches a bit.\nDoctor: Let me examine your throat. Yes, it looks quite red. Temperature is 99.8. I'll prescribe Ibuprofen 400mg three times daily for body aches, and Azithromycin 250mg once daily for 5 days. Try to rest and drink plenty of fluids. We should get a rapid strep test done today.`;
  
  res.json({
    success: true,
    transcript: mockTranscript
  });
});

// 2. Generate SOAP Endpoint using Gemini
app.post('/api/generate-soap', async (req, res) => {
  const { transcript } = req.body;
  if (!transcript) {
    return res.status(400).json({ error: 'Transcript is required' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.warn("GEMINI_API_KEY environment variable is not defined. Falling back to structured mock response.");
    // Return a structured response with a low-confidence warning for one of the medicines
    return res.json({
      success: true,
      soap: {
        subjective: {
          symptoms: [
            { entity: "Sore throat since Tuesday", confidence_score: 0.95 },
            { entity: "Runny nose since Tuesday", confidence_score: 0.94 },
            { entity: "Body aches", confidence_score: 0.92 }
          ]
        },
        objective: {
          vitals: [
            { entity: "Erythematous pharynx (throat redness)", confidence_score: 0.89 },
            { entity: "Temperature 99.8 F", confidence_score: 0.98 }
          ]
        },
        assessment: {
          diagnosis: [
            { entity: "Pharyngitis", confidence_score: 0.82 },
            { entity: "Upper Respiratory Infection", confidence_score: 0.78 }
          ]
        },
        plan: {
          medicines: [
            { name: "Azithromycin", dosage: "250mg once daily for 5 days", confidence_score: 0.95 },
            { name: "Ibuprofen", dosage: "400mg 3 times daily as needed", confidence_score: 0.58 } // Low confidence trigger
          ],
          tests: [
            { name: "Rapid Strep Test", confidence_score: 0.91 }
          ]
        }
      }
    });
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const model = ai.getGenerativeModel({ model: "gemini-1.5-flash" });

    const prompt = `You are a specialized clinical transcription AI. Analyze the doctor-patient dialogue transcript below.
    Generate a JSON response conforming strictly to the SOAP format:
    {
      "subjective": {
        "symptoms": [{"entity": "symptom description", "confidence_score": 0.0 to 1.0}]
      },
      "objective": {
        "vitals": [{"entity": "vital/exam finding description", "confidence_score": 0.0 to 1.0}]
      },
      "assessment": {
        "diagnosis": [{"entity": "suspected or confirmed condition", "confidence_score": 0.0 to 1.0}]
      },
      "plan": {
        "medicines": [{"name": "drug name", "dosage": "dosage/frequency instruction", "confidence_score": 0.0 to 1.0}],
        "tests": [{"name": "ordered test or follow up", "confidence_score": 0.0 to 1.0}]
      }
    }

    Assign confidence scores between 0.0 and 1.0 to all medical entities based on clarity, specificity, and how explicitly they were mentioned in the dialogue. If there is ambiguity or self-correction in medicine dosages or details, reflect a lower confidence score (e.g. below 0.70).
    Return ONLY valid, minified JSON. No markdown backticks.

    Dialogue Transcript:
    ${transcript}`;

    const result = await model.generateContent(prompt);
    const text = result.response.text().trim();
    // Strip markdown formatting if any
    const cleanJSON = text.replace(/^```json/, '').replace(/```$/, '').trim();
    const soapData = JSON.parse(cleanJSON);

    res.json({
      success: true,
      soap: soapData
    });
  } catch (error) {
    console.error("AI Generation error:", error);
    res.status(500).json({ error: "Failed to generate SOAP note from AI pipeline" });
  }
});

// 3. Save Approved Soap Record
app.post('/api/save-record', (req, res) => {
  const { patientName, transcript, soap } = req.body;
  if (!patientName || !soap) {
    return res.status(400).json({ error: 'Patient name and soap content are required' });
  }

  const db = readDB();
  const newRecord = {
    id: `rec_${Date.now()}`,
    patientName,
    date: new Date().toISOString().split('T')[0],
    transcript,
    soap,
    approved: true
  };

  db.push(newRecord);
  writeDB(db);

  res.json({ success: true, record: newRecord });
});

// Start Server
app.listen(PORT, () => {
  console.log(`ClinScribe Backend running on port ${PORT}`);
});
