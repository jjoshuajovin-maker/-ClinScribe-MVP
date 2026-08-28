import { useState } from 'react';
import { 
  FileText, CheckCircle, AlertTriangle, Download, 
  Plus, Trash2, Edit2, Check, User, Calendar, Loader, FileAudio, RefreshCw 
} from 'lucide-react';
import { jsPDF } from 'jspdf';

interface MedicalEntity {
  entity: string;
  confidence_score: number;
}

interface MedicineEntity {
  name: string;
  dosage: string;
  confidence_score: number;
}

interface TestEntity {
  name: string;
  confidence_score: number;
}

interface SOAPNote {
  subjective: {
    symptoms: MedicalEntity[];
  };
  objective: {
    vitals: MedicalEntity[];
  };
  assessment: {
    diagnosis: MedicalEntity[];
  };
  plan: {
    medicines: MedicineEntity[];
    tests: TestEntity[];
  };
}


const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

export default function App() {
  const [patientName, setPatientName] = useState('John Doe');
  const [transcript, setTranscript] = useState('');
  const [soap, setSoap] = useState<SOAPNote | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isApproved, setIsApproved] = useState(false);
  const [activeTab, setActiveTab] = useState<'subjective' | 'objective' | 'assessment' | 'plan'>('subjective');
  const [editingIndex, setEditingIndex] = useState<{ section: string; field?: string; index: number } | null>(null);
  const [editValue, setEditValue] = useState<any>({});

  // 1. Process Mock Audio
  const handleProcessAudio = async () => {
    setIsProcessing(true);
    setSoap(null);
    setIsApproved(false);
    try {
      const response = await fetch(`${API_BASE_URL}/api/process-audio`, {
        method: 'POST'
      });
      const data = await response.json();
      if (data.success) {
        setTranscript(data.transcript);
      }
    } catch (e) {
      console.error(e);
      alert('Error connecting to backend server. Make sure the Node server is running on port 5000.');
    } finally {
      setIsProcessing(false);
    }
  };

  // 2. Send Transcript to Gemini API / Server SOAP Endpoint
  const handleGenerateSoap = async () => {
    if (!transcript) return;
    setIsGenerating(true);
    setIsApproved(false);
    try {
      const response = await fetch(`${API_BASE_URL}/api/generate-soap`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript })
      });
      const data = await response.json();
      if (data.success) {
        setSoap(data.soap);
      }
    } catch (e) {
      console.error(e);
      alert('Error calling AI pipeline. Make sure backend server is running.');
    } finally {
      setIsGenerating(false);
    }
  };

  // 3. Edit Handler Helpers
  const handleEditStart = (section: string, index: number, currentValue: any, field?: string) => {
    setEditingIndex({ section, index, field });
    setEditValue(currentValue);
  };

  const handleEditSave = () => {
    if (!soap || !editingIndex) return;
    const updatedSoap = { ...soap };
    const { section, index, field } = editingIndex;

    if (section === 'symptoms') {
      updatedSoap.subjective.symptoms[index].entity = editValue;
      updatedSoap.subjective.symptoms[index].confidence_score = 1.0; // Mark high confidence after doctor manual review
    } else if (section === 'vitals') {
      updatedSoap.objective.vitals[index].entity = editValue;
      updatedSoap.objective.vitals[index].confidence_score = 1.0;
    } else if (section === 'diagnosis') {
      updatedSoap.assessment.diagnosis[index].entity = editValue;
      updatedSoap.assessment.diagnosis[index].confidence_score = 1.0;
    } else if (section === 'medicines' && field) {
      const medicine = updatedSoap.plan.medicines[index];
      if (field === 'name') medicine.name = editValue;
      if (field === 'dosage') medicine.dosage = editValue;
      medicine.confidence_score = 1.0; // Approved/Edited -> 100% confidence
    } else if (section === 'tests') {
      updatedSoap.plan.tests[index].name = editValue;
      updatedSoap.plan.tests[index].confidence_score = 1.0;
    }

    setSoap(updatedSoap);
    setEditingIndex(null);
  };

  const handleAddEntity = (section: string) => {
    if (!soap) return;
    const updatedSoap = { ...soap };
    if (section === 'symptoms') {
      updatedSoap.subjective.symptoms.push({ entity: 'New Symptom', confidence_score: 1.0 });
    } else if (section === 'vitals') {
      updatedSoap.objective.vitals.push({ entity: 'New Vital/Exam finding', confidence_score: 1.0 });
    } else if (section === 'diagnosis') {
      updatedSoap.assessment.diagnosis.push({ entity: 'New Diagnosis', confidence_score: 1.0 });
    } else if (section === 'medicines') {
      updatedSoap.plan.medicines.push({ name: 'New Medicine', dosage: 'Dosage instructions', confidence_score: 1.0 });
    } else if (section === 'tests') {
      updatedSoap.plan.tests.push({ name: 'New Test/Action', confidence_score: 1.0 });
    }
    setSoap(updatedSoap);
  };

  const handleDeleteEntity = (section: string, index: number) => {
    if (!soap) return;
    const updatedSoap = { ...soap };
    if (section === 'symptoms') {
      updatedSoap.subjective.symptoms.splice(index, 1);
    } else if (section === 'vitals') {
      updatedSoap.objective.vitals.splice(index, 1);
    } else if (section === 'diagnosis') {
      updatedSoap.assessment.diagnosis.splice(index, 1);
    } else if (section === 'medicines') {
      updatedSoap.plan.medicines.splice(index, 1);
    } else if (section === 'tests') {
      updatedSoap.plan.tests.splice(index, 1);
    }
    setSoap(updatedSoap);
  };

  // 4. PDF Export
  const handleExportPDF = () => {
    if (!soap || !isApproved) return;
    const doc = new jsPDF();

    // Headers & Branding
    doc.setFont("helvetica", "bold");
    doc.setFontSize(22);
    doc.text("ClinScribe - AI Generated Clinical SOAP Note", 14, 20);
    
    doc.setFontSize(11);
    doc.setFont("helvetica", "normal");
    doc.text(`Patient: ${patientName}`, 14, 30);
    doc.text(`Date: ${new Date().toLocaleDateString()}`, 14, 35);
    doc.line(14, 40, 196, 40);

    let y = 48;

    // Helper to print bullet section
    const printSection = (title: string, list: string[]) => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      doc.text(title, 14, y);
      y += 8;
      
      doc.setFont("helvetica", "normal");
      doc.setFontSize(11);
      list.forEach((item) => {
        doc.text(`- ${item}`, 18, y);
        y += 6;
      });
      y += 4;
    };

    // Subjective (Symptoms)
    const symptoms = soap.subjective.symptoms.map(s => s.entity);
    printSection("Subjective (Symptoms)", symptoms.length ? symptoms : ["None reported"]);

    // Objective (Vitals)
    const vitals = soap.objective.vitals.map(v => v.entity);
    printSection("Objective (Vitals & Exams)", vitals.length ? vitals : ["No vitals documented"]);

    // Assessment (Diagnosis)
    const diagnosis = soap.assessment.diagnosis.map(d => d.entity);
    printSection("Assessment (Diagnosis)", diagnosis.length ? diagnosis : ["No diagnosis stated"]);

    // Plan (Medicines & Tests)
    const meds = soap.plan.medicines.map(m => `${m.name} - ${m.dosage}`);
    const tests = soap.plan.tests.map(t => t.name);
    const planItems = [...meds, ...tests];
    printSection("Plan (Medicines & Orders)", planItems.length ? planItems : ["No items listed"]);

    doc.setFont("helvetica", "bolditalic");
    doc.setFontSize(9);
    doc.text("Approved Digitally by Licensed Clinician", 14, y + 10);

    doc.save(`SOAP_Note_${patientName.replace(/\s+/g, '_')}.pdf`);
  };

  // 5. Submit record to backend for storage
  const handleSaveApprovedSoap = async () => {
    if (!soap || !isApproved) return;
    try {
      const response = await fetch(`${API_BASE_URL}/api/save-record`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patientName, transcript, soap })
      });
      const data = await response.json();
      if (data.success) {
        alert("Clinical Record approved and saved to database successfully.");
      }
    } catch (e) {
      console.error(e);
      alert("Failed to sync record to database");
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans antialiased">
      {/* Header */}
      <header className="bg-teal-600 text-white shadow-md">
        <div className="max-w-7xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="bg-white text-teal-600 p-2 rounded-lg font-bold shadow-inner">
              CS
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">ClinScribe MVP</h1>
              <p className="text-xs text-teal-100">Doctor-in-the-Loop Clinical SOAP Assistant</p>
            </div>
          </div>
          <div className="flex items-center space-x-4">
            <span className="text-xs bg-teal-700 px-3 py-1.5 rounded-full font-medium flex items-center">
              <span className="w-2 h-2 rounded-full bg-emerald-400 mr-2 animate-pulse"></span>
              Techathon Sandbox v1.0
            </span>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="max-w-7xl mx-auto px-4 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Left Column: Input, Patient Details & Transcript */}
          <div className="lg:col-span-5 space-y-6">
            
            {/* Patient Header Details */}
            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">Patient Intake Profile</h2>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">Patient Full Name</label>
                  <div className="relative">
                    <User className="absolute left-2.5 top-2.5 w-4 h-4 text-slate-400" />
                    <input 
                      type="text" 
                      className="pl-9 w-full bg-slate-50 border border-slate-200 rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                      value={patientName}
                      onChange={(e) => setPatientName(e.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">Visit Date</label>
                  <div className="relative">
                    <Calendar className="absolute left-2.5 top-2.5 w-4 h-4 text-slate-400" />
                    <input 
                      type="text" 
                      className="pl-9 w-full bg-slate-50 border border-slate-200 rounded-lg p-2 text-sm focus:outline-none"
                      value={new Date().toLocaleDateString()}
                      disabled
                    />
                  </div>
                </div>
              </div>

              {/* Audio Simulation Trigger */}
              <div className="pt-2">
                <button
                  onClick={handleProcessAudio}
                  disabled={isProcessing}
                  className="w-full flex items-center justify-center space-x-2 bg-gradient-to-r from-teal-600 to-teal-500 hover:from-teal-700 hover:to-teal-600 text-white rounded-lg p-3 font-semibold text-sm transition-all shadow-md active:scale-[0.98] disabled:opacity-50"
                >
                  {isProcessing ? (
                    <>
                      <Loader className="w-4 h-4 animate-spin" />
                      <span>Simulating Audio Transcription...</span>
                    </>
                  ) : (
                    <>
                      <FileAudio className="w-4 h-4" />
                      <span>Upload & Process Clinical Audio</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Transcript Panel */}
            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex flex-col h-[400px]">
              <div className="flex items-center justify-between mb-4 border-b border-slate-100 pb-3">
                <h3 className="font-semibold text-slate-700 flex items-center">
                  <FileText className="w-4 h-4 mr-2 text-teal-600" />
                  Diarized Consultation Transcript
                </h3>
                {transcript && (
                  <button 
                    onClick={handleGenerateSoap}
                    disabled={isGenerating}
                    className="text-xs bg-slate-100 hover:bg-slate-200 text-slate-600 px-3 py-1.5 rounded-lg flex items-center space-x-1.5 font-medium transition"
                  >
                    {isGenerating ? (
                      <Loader className="w-3 h-3 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3 h-3" />
                    )}
                    <span>Run AI SOAP Pipeline</span>
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto bg-slate-50 border border-slate-100 rounded-lg p-4 font-mono text-sm leading-relaxed text-slate-600 whitespace-pre-line">
                {transcript || (
                  <div className="h-full flex flex-col items-center justify-center text-slate-400 text-center space-y-2">
                    <FileAudio className="w-8 h-8 stroke-1 text-slate-300" />
                    <p className="text-xs max-w-[240px]">Process the mock audio above to load a consult transcript</p>
                  </div>
                )}
              </div>
              
              {transcript && !soap && (
                <div className="mt-4">
                  <button
                    onClick={handleGenerateSoap}
                    disabled={isGenerating}
                    className="w-full flex items-center justify-center space-x-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg p-3 font-semibold text-sm transition shadow-sm disabled:opacity-50"
                  >
                    {isGenerating ? (
                      <>
                        <Loader className="w-4 h-4 animate-spin" />
                        <span>Generating SOAP Notes via Gemini...</span>
                      </>
                    ) : (
                      <span>Generate structured SOAP note</span>
                    )}
                  </button>
                </div>
              )}
            </div>

          </div>

          {/* Right Column: Structured Editable SOAP Note */}
          <div className="lg:col-span-7">
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col min-h-[580px]">
              
              {/* Tab Navigation */}
              <div className="flex border-b border-slate-100 bg-slate-50 rounded-t-xl overflow-hidden">
                {(['subjective', 'objective', 'assessment', 'plan'] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setActiveTab(tab)}
                    className={`flex-1 py-3 px-4 text-xs font-bold uppercase tracking-wider transition ${
                      activeTab === tab 
                        ? 'bg-white border-b-2 border-teal-600 text-teal-600' 
                        : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              {/* Tab Content Body */}
              <div className="p-6 flex-1 overflow-y-auto max-h-[460px]">
                {!soap ? (
                  <div className="h-full flex flex-col items-center justify-center text-slate-400 text-center py-20">
                    <FileText className="w-12 h-12 stroke-1 text-slate-300 mb-2" />
                    <h4 className="font-semibold text-slate-500">No SOAP Document Generated Yet</h4>
                    <p className="text-xs max-w-sm mt-1">Once generated, clinical entities and safety confidence flags will render here for your validation.</p>
                  </div>
                ) : (
                  <div className="space-y-6">
                    
                    {/* Subjective Section */}
                    {activeTab === 'subjective' && (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-semibold text-slate-500 uppercase tracking-wider">Subjective Symptoms</h3>
                          <button 
                            onClick={() => handleAddEntity('symptoms')}
                            className="text-xs text-teal-600 hover:underline flex items-center space-x-1"
                          >
                            <Plus className="w-3.5 h-3.5" /> <span>Add symptom</span>
                          </button>
                        </div>
                        <div className="space-y-2">
                          {soap.subjective.symptoms.map((item, idx) => (
                            <div key={idx} className="flex items-center justify-between bg-slate-50 border border-slate-150 p-3 rounded-lg group">
                              {editingIndex?.section === 'symptoms' && editingIndex.index === idx ? (
                                <input 
                                  className="bg-white border border-slate-300 rounded p-1 text-sm flex-1 mr-2 focus:ring-1 focus:ring-teal-500 focus:outline-none"
                                  value={editValue}
                                  onChange={(e) => setEditValue(e.target.value)}
                                  autoFocus
                                />
                              ) : (
                                <div className="text-sm font-medium text-slate-700">{item.entity}</div>
                              )}
                              
                              <div className="flex items-center space-x-3">
                                <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                                  item.confidence_score >= 0.7 
                                    ? 'bg-emerald-50 text-emerald-600 border border-emerald-100' 
                                    : 'bg-rose-50 text-rose-600 border border-rose-100 animate-pulse'
                                }`}>
                                  Conf: {Math.round(item.confidence_score * 100)}%
                                </span>
                                
                                <div className="flex items-center space-x-1 opacity-60 group-hover:opacity-100 transition">
                                  {editingIndex?.section === 'symptoms' && editingIndex.index === idx ? (
                                    <button onClick={handleEditSave} className="p-1 hover:text-emerald-600"><Check className="w-4 h-4" /></button>
                                  ) : (
                                    <button onClick={() => handleEditStart('symptoms', idx, item.entity)} className="p-1 hover:text-teal-600"><Edit2 className="w-3.5 h-3.5" /></button>
                                  )}
                                  <button onClick={() => handleDeleteEntity('symptoms', idx)} className="p-1 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Objective Section */}
                    {activeTab === 'objective' && (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-semibold text-slate-500 uppercase tracking-wider">Objective findings & Vitals</h3>
                          <button 
                            onClick={() => handleAddEntity('vitals')}
                            className="text-xs text-teal-600 hover:underline flex items-center space-x-1"
                          >
                            <Plus className="w-3.5 h-3.5" /> <span>Add vitals</span>
                          </button>
                        </div>
                        <div className="space-y-2">
                          {soap.objective.vitals.map((item, idx) => (
                            <div key={idx} className="flex items-center justify-between bg-slate-50 border border-slate-150 p-3 rounded-lg group">
                              {editingIndex?.section === 'vitals' && editingIndex.index === idx ? (
                                <input 
                                  className="bg-white border border-slate-300 rounded p-1 text-sm flex-1 mr-2"
                                  value={editValue}
                                  onChange={(e) => setEditValue(e.target.value)}
                                  autoFocus
                                />
                              ) : (
                                <div className="text-sm font-medium text-slate-700">{item.entity}</div>
                              )}
                              
                              <div className="flex items-center space-x-3">
                                <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                                  item.confidence_score >= 0.7 
                                    ? 'bg-emerald-50 text-emerald-600 border border-emerald-100' 
                                    : 'bg-rose-50 text-rose-600 border border-rose-100 animate-pulse'
                                }`}>
                                  Conf: {Math.round(item.confidence_score * 100)}%
                                </span>
                                
                                <div className="flex items-center space-x-1 opacity-60 group-hover:opacity-100 transition">
                                  {editingIndex?.section === 'vitals' && editingIndex.index === idx ? (
                                    <button onClick={handleEditSave} className="p-1 hover:text-emerald-600"><Check className="w-4 h-4" /></button>
                                  ) : (
                                    <button onClick={() => handleEditStart('vitals', idx, item.entity)} className="p-1 hover:text-teal-600"><Edit2 className="w-3.5 h-3.5" /></button>
                                  )}
                                  <button onClick={() => handleDeleteEntity('vitals', idx)} className="p-1 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Assessment Section */}
                    {activeTab === 'assessment' && (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-semibold text-slate-500 uppercase tracking-wider">Assessment / Diagnoses</h3>
                          <button 
                            onClick={() => handleAddEntity('diagnosis')}
                            className="text-xs text-teal-600 hover:underline flex items-center space-x-1"
                          >
                            <Plus className="w-3.5 h-3.5" /> <span>Add diagnosis</span>
                          </button>
                        </div>
                        <div className="space-y-2">
                          {soap.assessment.diagnosis.map((item, idx) => (
                            <div key={idx} className="flex items-center justify-between bg-slate-50 border border-slate-150 p-3 rounded-lg group">
                              {editingIndex?.section === 'diagnosis' && editingIndex.index === idx ? (
                                <input 
                                  className="bg-white border border-slate-300 rounded p-1 text-sm flex-1 mr-2"
                                  value={editValue}
                                  onChange={(e) => setEditValue(e.target.value)}
                                  autoFocus
                                />
                              ) : (
                                <div className="text-sm font-medium text-slate-700">{item.entity}</div>
                              )}
                              
                              <div className="flex items-center space-x-3">
                                <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                                  item.confidence_score >= 0.7 
                                    ? 'bg-emerald-50 text-emerald-600 border border-emerald-100' 
                                    : 'bg-rose-50 text-rose-600 border border-rose-100 animate-pulse'
                                }`}>
                                  Conf: {Math.round(item.confidence_score * 100)}%
                                </span>
                                
                                <div className="flex items-center space-x-1 opacity-60 group-hover:opacity-100 transition">
                                  {editingIndex?.section === 'diagnosis' && editingIndex.index === idx ? (
                                    <button onClick={handleEditSave} className="p-1 hover:text-emerald-600"><Check className="w-4 h-4" /></button>
                                  ) : (
                                    <button onClick={() => handleEditStart('diagnosis', idx, item.entity)} className="p-1 hover:text-teal-600"><Edit2 className="w-3.5 h-3.5" /></button>
                                  )}
                                  <button onClick={() => handleDeleteEntity('diagnosis', idx)} className="p-1 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Plan Section */}
                    {activeTab === 'plan' && (
                      <div className="space-y-6">
                        
                        {/* Medicines Sub-section */}
                        <div className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Prescribed Medicines</h4>
                            <button 
                              onClick={() => handleAddEntity('medicines')}
                              className="text-xs text-teal-600 hover:underline flex items-center space-x-1"
                            >
                              <Plus className="w-3.5 h-3.5" /> <span>Add drug</span>
                            </button>
                          </div>

                          <div className="space-y-3">
                            {soap.plan.medicines.map((item, idx) => {
                              const isLowConfidence = item.confidence_score < 0.70;
                              return (
                                <div 
                                  key={idx} 
                                  className={`p-3 rounded-lg border transition ${
                                    isLowConfidence 
                                      ? 'bg-rose-50 border-rose-300 ring-2 ring-rose-200/50 animate-[pulse_2s_infinite]' 
                                      : 'bg-slate-50 border-slate-200'
                                  }`}
                                >
                                  <div className="flex items-start justify-between">
                                    <div className="space-y-1.5 flex-1 mr-4">
                                      {/* Drug Name Edit */}
                                      <div className="flex items-center space-x-2">
                                        <span className="text-xs font-semibold text-slate-500">Name:</span>
                                        {editingIndex?.section === 'medicines' && editingIndex.index === idx && editingIndex.field === 'name' ? (
                                          <input 
                                            className="bg-white border border-slate-300 rounded px-1.5 py-0.5 text-sm flex-1 focus:outline-none focus:ring-1 focus:ring-teal-500"
                                            value={editValue}
                                            onChange={(e) => setEditValue(e.target.value)}
                                            autoFocus
                                          />
                                        ) : (
                                          <div className="text-sm font-bold text-slate-800 flex items-center">
                                            {item.name}
                                            <button 
                                              onClick={() => handleEditStart('medicines', idx, item.name, 'name')}
                                              className="ml-2 p-0.5 text-slate-400 hover:text-teal-600 transition"
                                            >
                                              <Edit2 className="w-3 h-3" />
                                            </button>
                                          </div>
                                        )}
                                      </div>

                                      {/* Dosage Instruction Edit */}
                                      <div className="flex items-center space-x-2">
                                        <span className="text-xs font-semibold text-slate-500">Dosage:</span>
                                        {editingIndex?.section === 'medicines' && editingIndex.index === idx && editingIndex.field === 'dosage' ? (
                                          <input 
                                            className="bg-white border border-slate-300 rounded px-1.5 py-0.5 text-sm flex-1 focus:outline-none focus:ring-1 focus:ring-teal-500"
                                            value={editValue}
                                            onChange={(e) => setEditValue(e.target.value)}
                                            autoFocus
                                          />
                                        ) : (
                                          <div className="text-sm font-medium text-slate-700 flex items-center">
                                            {item.dosage}
                                            <button 
                                              onClick={() => handleEditStart('medicines', idx, item.dosage, 'dosage')}
                                              className="ml-2 p-0.5 text-slate-400 hover:text-teal-600 transition"
                                            >
                                              <Edit2 className="w-3 h-3" />
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                    {/* Action Buttons & Confidence badge */}
                                    <div className="flex flex-col items-end space-y-2">
                                      <span className={`text-[9px] px-2 py-0.5 rounded-full font-bold flex items-center space-x-1 ${
                                        isLowConfidence 
                                          ? 'bg-rose-100 text-rose-700' 
                                          : 'bg-emerald-50 text-emerald-700'
                                      }`}>
                                        {isLowConfidence && <AlertTriangle className="w-3 h-3 mr-1 text-rose-600" />}
                                        <span>Conf: {Math.round(item.confidence_score * 100)}%</span>
                                      </span>

                                      <div className="flex items-center space-x-1">
                                        {editingIndex?.section === 'medicines' && editingIndex.index === idx ? (
                                          <button onClick={handleEditSave} className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"><Check className="w-4 h-4" /></button>
                                        ) : null}
                                        <button onClick={() => handleDeleteEntity('medicines', idx)} className="p-1 text-rose-600 hover:bg-rose-50 rounded"><Trash2 className="w-3.5 h-3.5" /></button>
                                      </div>
                                    </div>
                                  </div>
                                  
                                  {isLowConfidence && (
                                    <div className="mt-2 text-xs font-semibold text-rose-600 flex items-center bg-rose-100/50 px-2 py-1 rounded">
                                      <AlertTriangle className="w-3.5 h-3.5 mr-1" />
                                      <span>Check dosage instructions. AI detected low confidence.</span>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Diagnostic Tests / Action Steps */}
                        <div className="space-y-4 pt-2">
                          <div className="flex items-center justify-between">
                            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Ordered Laboratory & Imaging</h4>
                            <button 
                              onClick={() => handleAddEntity('tests')}
                              className="text-xs text-teal-600 hover:underline flex items-center space-x-1"
                            >
                              <Plus className="w-3.5 h-3.5" /> <span>Add ordering</span>
                            </button>
                          </div>
                          
                          <div className="space-y-2">
                            {soap.plan.tests.map((item, idx) => (
                              <div key={idx} className="flex items-center justify-between bg-slate-50 border border-slate-150 p-3 rounded-lg group">
                                {editingIndex?.section === 'tests' && editingIndex.index === idx ? (
                                  <input 
                                    className="bg-white border border-slate-300 rounded p-1 text-sm flex-1 mr-2"
                                    value={editValue}
                                    onChange={(e) => setEditValue(e.target.value)}
                                    autoFocus
                                  />
                                ) : (
                                  <div className="text-sm font-medium text-slate-700">{item.name}</div>
                                )}
                                
                                <div className="flex items-center space-x-3">
                                  <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold bg-emerald-50 text-emerald-600 border border-emerald-100">
                                    Conf: {Math.round(item.confidence_score * 100)}%
                                  </span>
                                  
                                  <div className="flex items-center space-x-1 opacity-60 group-hover:opacity-100 transition">
                                    {editingIndex?.section === 'tests' && editingIndex.index === idx ? (
                                      <button onClick={handleEditSave} className="p-1 hover:text-emerald-600"><Check className="w-4 h-4" /></button>
                                    ) : (
                                      <button onClick={() => handleEditStart('tests', idx, item.name)} className="p-1 hover:text-teal-600"><Edit2 className="w-3.5 h-3.5" /></button>
                                    )}
                                    <button onClick={() => handleDeleteEntity('tests', idx)} className="p-1 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                      </div>
                    )}

                  </div>
                )}
              </div>

              {/* Approval Footer controls */}
              {soap && (
                <div className="border-t border-slate-100 p-6 bg-slate-50 rounded-b-xl space-y-4">
                  <div className="flex items-start">
                    <input 
                      id="approve-note" 
                      type="checkbox" 
                      className="w-4 h-4 text-teal-600 border-slate-300 rounded focus:ring-teal-500 mt-1"
                      checked={isApproved}
                      onChange={(e) => setIsApproved(e.target.checked)}
                    />
                    <label htmlFor="approve-note" className="ml-2 text-xs font-semibold text-slate-600 leading-tight">
                      I have reviewed, corrected, and verified the generated clinical entities. I approve this clinical document for medical records.
                    </label>
                  </div>

                  <div className="flex space-x-4">
                    <button
                      onClick={handleSaveApprovedSoap}
                      disabled={!isApproved}
                      className="flex-1 flex items-center justify-center space-x-2 bg-slate-800 hover:bg-slate-900 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg py-3 px-4 font-semibold text-sm transition"
                    >
                      <CheckCircle className="w-4 h-4 text-emerald-400" />
                      <span>Save Clinical Record</span>
                    </button>
                    
                    <button
                      onClick={handleExportPDF}
                      disabled={!isApproved}
                      className="flex-1 flex items-center justify-center space-x-2 bg-teal-600 hover:bg-teal-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg py-3 px-4 font-semibold text-sm transition shadow-sm"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download Approved PDF</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

        </div>
      </main>
    </div>
  );
}
