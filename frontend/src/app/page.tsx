'use client';

import React, { useState, useEffect, useRef } from 'react';
import { 
  Upload, 
  FileSpreadsheet, 
  CheckCircle2, 
  AlertCircle, 
  ArrowRight, 
  RefreshCw, 
  Database,
  User,
  Mail,
  Phone,
  MapPin,
  Calendar,
  Building,
  HelpCircle,
  FileText,
  Download,
  Check,
  X,
  Sun,
  Moon,
  Info
} from 'lucide-react';

export default function LeadImporter() {
  // --- STATE VARIABLES ---
  const [step, setStep] = useState<number>(1);
  const [file, setFile] = useState<File | null>(null);
  const [rawRows, setRawRows] = useState<any[]>([]);
  const [previewRows, setPreviewRows] = useState<any[]>([]);
  const [processedLeads, setProcessedLeads] = useState<any[]>([]);
  
  // Stats and Progress
  const [skippedCount, setSkippedCount] = useState<number>(0);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [batchProgress, setBatchProgress] = useState<number>(0);
  const [totalBatches, setTotalBatches] = useState<number>(0);
  const [retryMessage, setRetryMessage] = useState<string>("");
  const [error, setError] = useState<string>("");

  // Notes Modal State
  const [selectedLeadForNotes, setSelectedLeadForNotes] = useState<any | null>(null);
  
  // Theme State
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  // Drag & Drop visual indicator
  const [isDragActive, setIsDragActive] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // --- INITIALIZE THEME ---
  useEffect(() => {
    // Read theme from localStorage or system preferences, default to dark
    const storedTheme = localStorage.getItem('theme') as 'light' | 'dark' | null;
    if (storedTheme) {
      setTheme(storedTheme);
    } else {
      localStorage.setItem('theme', 'dark');
      setTheme('dark');
    }
  }, []);

  useEffect(() => {
    // Toggle the dark class on root document element
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem('theme', theme);
  }, [theme]);

  // --- DRAG & DROP HANDLERS ---
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setIsDragActive(true);
    } else if (e.type === "dragleave") {
      setIsDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const droppedFile = e.dataTransfer.files[0];
      if (droppedFile.name.endsWith('.csv')) {
        setFile(droppedFile);
        uploadCSV(droppedFile);
      } else {
        setError("Only CSV files are supported.");
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      setFile(selectedFile);
      uploadCSV(selectedFile);
    }
  };

  // --- API CALL 1: UPLOAD & PARSE CSV (Step 2 Preview) ---
  const uploadCSV = async (selectedFile: File) => {
    setIsUploading(true);
    setError("");
    
    const formData = new FormData();
    formData.append('file', selectedFile);

    try {
      const response = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'Failed to upload and parse CSV.');
      }

      const data = await response.json();
      setRawRows(data.fullData || []);
      setPreviewRows(data.preview || []);
      setStep(2); // Go to Preview page
    } catch (err: any) {
      console.error(err);
      setError(err.message || "An error occurred while uploading the file.");
    } finally {
      setIsUploading(false);
    }
  };

  // --- API CALL 2: BATCH AI PROCESSING WITH RETRIES ---
  const startAIImport = async () => {
    if (rawRows.length === 0) return;

    setStep(3); // Transition to importing state
    setIsProcessing(true);
    setError("");
    setProcessedLeads([]);
    setSkippedCount(0);

    const batchSize = 15; // Process in chunks of 15 records to manage rate limits and tokens
    const total = Math.ceil(rawRows.length / batchSize);
    setTotalBatches(total);

    let allProcessed: any[] = [];
    
    // Process batches sequentially to display progress and catch rate limit issues
    for (let i = 0; i < total; i++) {
      setBatchProgress(i + 1);
      const start = i * batchSize;
      const end = Math.min(start + batchSize, rawRows.length);
      const batch = rawRows.slice(start, end);

      let success = false;
      let attempt = 0;
      const maxRetries = 3;
      let batchResult: any = null;

      while (!success && attempt < maxRetries) {
        try {
          if (attempt > 0) {
            setRetryMessage(`Retrying batch ${i + 1} of ${total} (Attempt ${attempt}/${maxRetries})...`);
            // Exponential backoff delay (1s -> 2s -> 4s)
            await new Promise(resolve => setTimeout(resolve, Math.pow(2, attempt) * 1000));
          }

          const response = await fetch('/api/process-ai', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ records: batch }),
          });

          if (!response.ok) {
            const errData = await response.json();
            throw new Error(errData.error || `HTTP ${response.status}`);
          }

          batchResult = await response.json();
          success = true;
        } catch (err: any) {
          attempt++;
          console.warn(`Batch ${i + 1} attempt ${attempt} failed:`, err.message);
          if (attempt >= maxRetries) {
            setError(`Import failed at batch ${i + 1} after ${maxRetries} retries: ${err.message}`);
            setIsProcessing(false);
            setRetryMessage("");
            return;
          }
        }
      }

      setRetryMessage("");
      if (batchResult && batchResult.success) {
        allProcessed = [...allProcessed, ...batchResult.processedData];
        // Incrementally display results in table as they arrive
        setProcessedLeads(prev => [...prev, ...batchResult.processedData]);
        setSkippedCount(prev => prev + batchResult.skippedCount);
      }
    }

    setIsProcessing(false);
    setStep(4); // Completed, go to final results screen
  };

  // --- DOWNLOAD SAMPLE CSV TEMPLATE ---
  const downloadSampleCSV = (type: 'standard' | 'messy') => {
    let csvContent = "";
    if (type === 'standard') {
      // Standard schema file
      csvContent = 
        "created_at,name,email,country_code,mobile_without_country_code,company,city,state,country,lead_owner,crm_status,crm_note,data_source,possession_time,description\n" +
        "2026-05-13 14:20:48,John Doe,john.doe@example.com,+91,9876543210,GrowEasy,Mumbai,Maharashtra,India,test@gmail.com,GOOD_LEAD_FOLLOW_UP,Client is asking to reschedule demo,,,\n" +
        "2026-05-13 14:25:30,Sarah Johnson,sarah.johnson@example.com,+91,9876543211,Tech Solutions,Bangalore,Karnataka,India,test@gmail.com,DID_NOT_CONNECT,\"Person was busy, will try again next week\",,,\n" +
        "2026-05-13 14:30:15,Rajesh Patel,rajesh.patel@example.com,+91,9876543212,Startup Inc,Delhi,Delhi,India,test@gmail.com,BAD_LEAD,Not interested in our services,,,\n" +
        "2026-05-13 14:35:22,Priya Singh,priya.singh@example.com,+91,9876543213,Enterprise Corp,Pune,Maharashtra,India,test@gmail.com,SALE_DONE,\"Deal closed, onboarding in progress\",,,";
    } else {
      // Custom/Messy layout showing AI mapping capability
      csvContent =
        "Date Registered,Client Name,Email Address,Country Prefix,Phone Number,Company,Location,Source Tag,Status,Notes\n" +
        "06/20/2026,Alex Mercer,alex@mercer.com,+1,5550199,Mercer Tech,New York,leads_on_demand,Warm Lead,Wants demo on Friday\n" +
        "06/21/2026,Elena Rostova,elena@rostov.io,+7,9123456,Rostov Corp,Moscow,,Invalid status here,Requires follow up\n" +
        "06/22/2026,David Kim,,+82,2345678,Kim Capital,Seoul,meridian_tower,No answer,No email provided\n" +
        "06/23/2026,Only Notes,,,,,,,,This row has no contact info so it should be skipped";
    }

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `groweasy_${type}_leads.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const resetImporter = () => {
    setStep(1);
    setFile(null);
    setRawRows([]);
    setPreviewRows([]);
    setProcessedLeads([]);
    setSkippedCount(0);
    setError("");
  };

  // Badge colors helper
  const getStatusBadgeClass = (status: string) => {
    switch (status) {
      case 'GOOD_LEAD_FOLLOW_UP':
        return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/40';
      case 'DID_NOT_CONNECT':
        return 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 border-amber-200 dark:border-amber-800/40';
      case 'BAD_LEAD':
        return 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300 border-rose-200 dark:border-rose-800/40';
      case 'SALE_DONE':
        return 'bg-purple-100 text-purple-800 dark:bg-purple-950/50 dark:text-purple-300 border-purple-200 dark:border-purple-800/40';
      default:
        return 'bg-zinc-100 text-zinc-800 dark:bg-zinc-900/50 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800/40';
    }
  };

  return (
    <div className="min-h-screen bg-[#fafbfc] dark:bg-[#070b13] text-zinc-900 dark:text-zinc-100 font-sans transition-colors duration-300 flex flex-col">
      {/* --- PREMIUM NAVBAR --- */}
      <header className="sticky top-0 z-40 w-full border-b border-zinc-200/80 dark:border-zinc-800/80 bg-white/70 dark:bg-[#070b13]/70 backdrop-blur-md transition-colors duration-300">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center shadow-lg shadow-emerald-500/20">
              <Database className="h-5 w-5 text-white" />
            </div>
            <div>
              <span className="font-bold text-lg tracking-tight bg-gradient-to-r from-emerald-500 to-teal-400 bg-clip-text text-transparent">
                GrowEasy
              </span>
              <span className="text-zinc-400 dark:text-zinc-500 text-xs ml-2 font-medium border-l border-zinc-200 dark:border-zinc-800 pl-2">
                CSV Importer
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {/* Dark Mode Switcher */}
            <button
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-650 dark:text-zinc-305 transition-all duration-200 active:scale-95 cursor-pointer"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="h-4.5 w-4.5 text-amber-400" /> : <Moon className="h-4.5 w-4.5 text-indigo-500" />}
            </button>
          </div>
        </div>
      </header>

      {/* --- CORE WORKSPACE --- */}
      <main className="flex-grow max-w-7xl w-full mx-auto px-6 py-10 flex flex-col gap-8">
        
        {/* --- STEP BREADCRUMBS --- */}
        <div className="w-full flex items-center justify-between max-w-3xl mx-auto mb-4 relative">
          <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-zinc-200 dark:bg-zinc-800 -translate-y-1/2 z-0"></div>
          
          {[
            { nr: 1, label: "Upload" },
            { nr: 2, label: "Preview" },
            { nr: 3, label: "AI Process" },
            { nr: 4, label: "Results" }
          ].map((s) => {
            const isActive = step >= s.nr;
            const isCurrent = step === s.nr;
            return (
              <div key={s.nr} className="flex flex-col items-center gap-2 z-10">
                <div 
                  className={`h-9 w-9 rounded-full flex items-center justify-center font-semibold text-sm transition-all duration-300 border ${
                    isCurrent 
                      ? 'bg-emerald-505 text-white border-emerald-500 shadow-md shadow-emerald-500/20 scale-110' 
                      : isActive 
                        ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500 dark:bg-emerald-950/30'
                        : 'bg-white dark:bg-zinc-900 text-zinc-400 border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  {isActive && step > s.nr ? <Check className="h-4.5 w-4.5 text-emerald-550" /> : s.nr}
                </div>
                <span className={`text-xs font-semibold ${isCurrent ? 'text-emerald-555' : 'text-zinc-400'}`}>
                  {s.label}
                </span>
              </div>
            );
          })}
        </div>

        {error && (
          <div className="max-w-4xl mx-auto w-full p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40 text-rose-805 dark:text-rose-300 text-sm flex gap-3 items-start animate-in fade-in slide-in-from-top-2 duration-300">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
            <div className="flex-grow">
              <span className="font-semibold">Error:</span> {error}
            </div>
            <button onClick={() => setError("")} className="text-rose-600 hover:text-rose-800 dark:text-rose-400 dark:hover:text-rose-200">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* --- STEP 1: UPLOAD FILE --- */}
        {step === 1 && (
          <section className="max-w-3xl mx-auto w-full flex flex-col gap-6">
            <div className="text-center flex flex-col gap-2">
              <h1 className="text-3xl font-extrabold tracking-tight bg-gradient-to-r from-zinc-900 via-zinc-800 to-zinc-700 dark:from-white dark:via-zinc-100 dark:to-zinc-300 bg-clip-text text-transparent">
                Import leads in any format
              </h1>
              <p className="text-zinc-520 dark:text-zinc-400 max-w-lg mx-auto text-sm">
                Drop your lead sheet here. Our AI will automatically identify your columns, extract records, clean mobile numbers, and format them into CRM.
              </p>
            </div>

            <div
              onDragEnter={handleDrag}
              onDragLeave={handleDrag}
              onDragOver={handleDrag}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`w-full py-16 px-8 rounded-3xl border-2 border-dashed flex flex-col items-center justify-center gap-4 cursor-pointer transition-all duration-305 bg-white dark:bg-zinc-900/40 backdrop-blur-sm ${
                isDragActive 
                  ? 'border-emerald-500 bg-emerald-500/5 dark:bg-emerald-950/10' 
                  : 'border-zinc-200 dark:border-zinc-800 hover:border-emerald-500/50 hover:bg-zinc-50/50 dark:hover:bg-zinc-900/60'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                onChange={handleFileChange}
                className="hidden"
              />
              
              <div className={`h-16 w-16 rounded-2xl flex items-center justify-center transition-all duration-300 shadow-md ${
                isDragActive 
                  ? 'bg-emerald-500 text-white shadow-emerald-500/10' 
                  : 'bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 hover:border-emerald-500/30'
              }`}>
                {isUploading ? (
                  <RefreshCw className="h-8 w-8 animate-spin text-emerald-500" />
                ) : (
                  <Upload className={`h-8 w-8 ${isDragActive ? 'text-white' : 'text-zinc-400 dark:text-zinc-500'}`} />
                )}
              </div>

              <div className="text-center flex flex-col gap-1">
                <p className="font-semibold text-sm">
                  {isUploading ? "Reading file structure..." : "Drag & drop CSV file here, or click to browse"}
                </p>
                <p className="text-xs text-zinc-400 dark:text-zinc-500">
                  Only .csv files up to 5MB supported
                </p>
              </div>
            </div>

            {/* Template Download Section */}
            <div className="p-6 rounded-3xl bg-white dark:bg-zinc-900/30 border border-zinc-200/80 dark:border-zinc-800/80 backdrop-blur-sm flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl bg-amber-500/10 flex items-center justify-center border border-amber-500/20 text-amber-500">
                  <Download className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm">Download Test Templates</h3>
                  <p className="text-xs text-zinc-400 dark:text-zinc-500">Quickly test AI extraction with pre-built lead layouts</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-1">
                <button
                  onClick={(e) => { e.stopPropagation(); downloadSampleCSV('standard'); }}
                  className="flex items-center justify-between p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-905 border border-zinc-200 dark:border-zinc-800 hover:border-emerald-500/40 text-left transition-all hover:-translate-y-0.5 duration-200 group cursor-pointer"
                >
                  <div className="flex flex-col">
                    <span className="font-semibold text-xs text-zinc-900 dark:text-zinc-200">Standard CRM Format</span>
                    <span className="text-[10px] text-zinc-400 mt-0.5">Pre-mapped exact CRM headers</span>
                  </div>
                  <Download className="h-4 w-4 text-zinc-400 group-hover:text-emerald-500 transition-colors" />
                </button>

                <button
                  onClick={(e) => { e.stopPropagation(); downloadSampleCSV('messy'); }}
                  className="flex items-center justify-between p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-905 border border-zinc-200 dark:border-zinc-800 hover:border-emerald-500/40 text-left transition-all hover:-translate-y-0.5 duration-200 group cursor-pointer"
                >
                  <div className="flex flex-col">
                    <span className="font-semibold text-xs text-zinc-900 dark:text-zinc-200">Messy Custom Format</span>
                    <span className="text-[10px] text-zinc-400 mt-0.5">Different column names, needs AI parsing</span>
                  </div>
                  <Download className="h-4 w-4 text-zinc-400 group-hover:text-emerald-500 transition-colors" />
                </button>
              </div>
            </div>
          </section>
        )}

        {/* --- STEP 2: PREVIEW RAW FILE --- */}
        {step === 2 && (
          <section className="w-full flex flex-col gap-6 animate-in fade-in duration-300">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-2 border-b border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-500">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="font-extrabold text-xl">{file?.name}</h1>
                  <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-0.5">
                    Successfully parsed {rawRows.length} records. Renders below are previewing the first 10 rows.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 self-stretch sm:self-auto">
                <button
                  onClick={resetImporter}
                  className="flex-grow sm:flex-grow-0 px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 font-semibold text-xs hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-all active:scale-95 text-center cursor-pointer"
                >
                  Reset
                </button>
                <button
                  onClick={startAIImport}
                  className="flex-grow sm:flex-grow-0 px-5 py-2.5 rounded-xl bg-emerald-505 hover:bg-emerald-600 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-all shadow-md shadow-emerald-500/10 hover:shadow-emerald-500/20 active:scale-95 cursor-pointer"
                >
                  Confirm Import
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* PREVIEW TABLE CONTAINER */}
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/40 backdrop-blur-sm overflow-hidden flex flex-col">
              <div className="p-4 bg-zinc-50 dark:bg-zinc-900/80 border-b border-zinc-200 dark:border-zinc-850 flex items-center gap-2.5 text-zinc-500 text-xs">
                <Info className="h-4.5 w-4.5 text-emerald-500 shrink-0" />
                <span><strong>No AI mapping has happened yet.</strong> Below is a preview of the raw CSV headers and data exactly as they exist in your file.</span>
              </div>
              
              <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
                <table className="w-full text-left border-collapse min-w-max">
                  <thead>
                    <tr className="bg-zinc-50/50 dark:bg-zinc-900/50 text-[10px] uppercase font-bold tracking-wider text-zinc-500 border-b border-zinc-200 dark:border-zinc-800 sticky top-0 backdrop-blur-sm bg-white/95 dark:bg-[#070b13]/95 z-10">
                      {previewRows.length > 0 && Object.keys(previewRows[0]).map((header) => (
                        <th key={header} className="p-4 border-r border-zinc-200/50 dark:border-zinc-800/50">
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.map((row, idx) => (
                      <tr 
                        key={idx} 
                        className="text-xs hover:bg-zinc-50/50 dark:hover:bg-zinc-900/30 border-b border-zinc-200 dark:border-zinc-800/60 transition-colors"
                      >
                        {Object.values(row).map((val: any, valIdx) => (
                          <td key={valIdx} className="p-4 text-zinc-700 dark:text-zinc-300 max-w-[200px] truncate border-r border-zinc-200/50 dark:border-zinc-800/50">
                            {val === null || val === undefined ? "" : String(val)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* --- STEP 3: PROCESSING AI BATCHES --- */}
        {step === 3 && (
          <section className="max-w-2xl mx-auto w-full py-16 flex flex-col items-center justify-center gap-8 animate-in fade-in duration-300">
            <div className="h-20 w-20 rounded-3xl bg-emerald-500/10 flex items-center justify-center text-emerald-500 relative shadow-inner">
              <RefreshCw className="h-10 w-10 animate-spin" />
              <div className="absolute inset-0 rounded-3xl border border-emerald-500/20 animate-ping"></div>
            </div>

            <div className="text-center flex flex-col gap-2">
              <h2 className="font-extrabold text-2xl">Processing with AI</h2>
              <p className="text-zinc-500 dark:text-zinc-400 text-sm">
                Mapping, parsing dates, normalizing statuses, and cleaning records batch by batch.
              </p>
            </div>

            {/* Progress Container */}
            <div className="w-full flex flex-col gap-3 bg-white dark:bg-zinc-900/40 p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800/80 shadow-md backdrop-blur-sm">
              <div className="flex justify-between items-center text-xs font-semibold">
                <span className="text-zinc-500">Batch progress</span>
                <span className="text-emerald-500">{batchProgress} / {totalBatches} ({Math.round((batchProgress / totalBatches) * 100)}%)</span>
              </div>
              
              {/* Progress Bar */}
              <div className="w-full h-2.5 bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                <div 
                  className="h-full bg-emerald-500 transition-all duration-500 ease-out rounded-full"
                  style={{ width: `${(batchProgress / totalBatches) * 100}%` }}
                ></div>
              </div>

              {retryMessage && (
                <div className="mt-2 text-center text-xs font-semibold text-amber-505 animate-pulse flex items-center justify-center gap-2">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  {retryMessage}
                </div>
              )}

              <div className="flex justify-between items-center mt-3 pt-3 border-t border-zinc-100 dark:border-zinc-800 text-[11px] text-zinc-400">
                <span>Leads processed so far: {processedLeads.length}</span>
                <span>Skipped (no email/phone): {skippedCount}</span>
              </div>
            </div>
          </section>
        )}

        {/* --- STEP 4: MAPPED LEADS TABLE AND STATS --- */}
        {step === 4 && (
          <section className="w-full flex flex-col gap-6 animate-in fade-in duration-500">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-2 border-b border-zinc-200 dark:border-zinc-800">
              <div>
                <h1 className="font-extrabold text-2xl flex items-center gap-2">
                  <CheckCircle2 className="h-6 w-6 text-emerald-500" />
                  Import Completed Successfully
                </h1>
                <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-1">
                  AI successfully completed matching, cleaning and validation.
                </p>
              </div>

              <button
                onClick={resetImporter}
                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-semibold text-xs transition-all duration-200 active:scale-95 shadow-md shadow-emerald-500/10 hover:shadow-emerald-500/20 cursor-pointer"
              >
                Import New File
              </button>
            </div>

            {/* --- METRICS CARDS GRID --- */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: "Total Rows Mapped", val: processedLeads.length + skippedCount, color: "text-zinc-905 dark:text-white" },
                { label: "Total Imported", val: processedLeads.length, color: "text-emerald-500 font-extrabold" },
                { label: "Skipped (Invalid)", val: skippedCount, color: skippedCount > 0 ? "text-amber-500" : "text-zinc-400" },
                { label: "Processing Batches", val: totalBatches, color: "text-zinc-500" }
              ].map((m, idx) => (
                <div key={idx} className="p-5 rounded-2xl bg-white dark:bg-zinc-900/40 border border-zinc-200 dark:border-zinc-800/80 shadow-sm flex flex-col gap-1 backdrop-blur-sm animate-in zoom-in-95 duration-300">
                  <span className="text-[10px] uppercase tracking-wider font-bold text-zinc-400">{m.label}</span>
                  <span className={`text-2xl font-black ${m.color}`}>{m.val}</span>
                </div>
              ))}
            </div>

            {/* --- LEADS OUTPUT TABLE --- */}
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/40 backdrop-blur-sm overflow-hidden flex flex-col">
              <div className="overflow-x-auto overflow-y-auto max-h-[500px]">
                <table className="w-full text-left border-collapse min-w-max">
                  <thead>
                    <tr className="bg-zinc-50/50 dark:bg-zinc-900/50 text-[10px] uppercase font-bold tracking-wider text-zinc-500 border-b border-zinc-200 dark:border-zinc-800 sticky top-0 backdrop-blur-sm bg-white/95 dark:bg-[#070b13]/95 z-10">
                      <th className="p-4">Lead Info</th>
                      <th className="p-4">Contact Info</th>
                      <th className="p-4">Company</th>
                      <th className="p-4">Location</th>
                      <th className="p-4">Status</th>
                      <th className="p-4">Source</th>
                      <th className="p-4">Possession</th>
                      <th className="p-4 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {processedLeads.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="p-10 text-center text-zinc-400 text-xs font-semibold">
                          No leads were successfully imported (all skipped or failed).
                        </td>
                      </tr>
                    ) : (
                      processedLeads.map((lead, idx) => (
                        <tr 
                          key={idx} 
                          className="text-xs hover:bg-zinc-50/50 dark:hover:bg-zinc-900/30 border-b border-zinc-200 dark:border-zinc-800/60 transition-colors"
                        >
                          {/* Name and Created At */}
                          <td className="p-4">
                            <div className="flex flex-col gap-1">
                              <span className="font-bold text-zinc-950 dark:text-zinc-50">{lead.name || "N/A"}</span>
                              <span className="text-[10px] text-zinc-400 dark:text-zinc-500 flex items-center gap-1.5 mt-0.5">
                                <Calendar className="h-3 w-3 shrink-0" />
                                {lead.created_at ? new Date(lead.created_at).toLocaleDateString(undefined, {
                                  year: 'numeric',
                                  month: 'short',
                                  day: 'numeric'
                                }) : "N/A"}
                              </span>
                            </div>
                          </td>

                          {/* Email and Mobile */}
                          <td className="p-4">
                            <div className="flex flex-col gap-1">
                              {lead.email ? (
                                <span className="flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300">
                                  <Mail className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                                  {lead.email}
                                </span>
                              ) : (
                                <span className="text-zinc-400 italic">No Email</span>
                              )}
                              
                              {lead.mobile_without_country_code ? (
                                <span className="flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300 mt-0.5">
                                  <Phone className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                                  {lead.country_code ? lead.country_code : ""} {lead.mobile_without_country_code}
                                </span>
                              ) : (
                                <span className="text-zinc-400 italic mt-0.5">No Mobile</span>
                              )}
                            </div>
                          </td>

                          {/* Company */}
                          <td className="p-4 text-zinc-700 dark:text-zinc-300">
                            {lead.company ? (
                              <span className="flex items-center gap-1.5">
                                <Building className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                                {lead.company}
                              </span>
                            ) : (
                              <span className="text-zinc-400">-</span>
                            )}
                          </td>

                          {/* Location */}
                          <td className="p-4 text-zinc-700 dark:text-zinc-300">
                            <span className="flex items-center gap-1.5">
                              <MapPin className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                              {[lead.city, lead.state, lead.country].filter(Boolean).join(', ') || <span className="text-zinc-400">-</span>}
                            </span>
                          </td>

                          {/* Status */}
                          <td className="p-4">
                            <span className={`px-2.5 py-1 rounded-full text-[9px] font-bold uppercase border ${getStatusBadgeClass(lead.crm_status)}`}>
                              {lead.crm_status ? lead.crm_status.replace(/_/g, ' ') : "N/A"}
                            </span>
                          </td>

                          {/* Data Source */}
                          <td className="p-4 text-zinc-700 dark:text-zinc-305 font-semibold text-[10px]">
                            {lead.data_source ? (
                              <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                                {lead.data_source.replace(/_/g, ' ')}
                              </span>
                            ) : (
                              <span className="text-zinc-400">-</span>
                            )}
                          </td>

                          {/* Property Possession Time */}
                          <td className="p-4 text-zinc-700 dark:text-zinc-300">
                            {lead.possession_time || <span className="text-zinc-400">-</span>}
                          </td>

                          {/* Actions */}
                          <td className="p-4 text-center">
                            <button
                              onClick={() => setSelectedLeadForNotes(lead)}
                              className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900 font-semibold text-[11px] text-emerald-500 hover:text-emerald-650 transition-colors inline-flex items-center gap-1 cursor-pointer"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              View Notes
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* --- PREMIUM FOOTER --- */}
      <footer className="mt-auto w-full py-6 border-t border-zinc-200 dark:border-zinc-900 text-center text-xs text-zinc-400 dark:text-zinc-500 bg-white/50 dark:bg-[#070b13]/50">
        <span>&copy; 2026 GrowEasy CRM. Built with premium Next.js and Google Gemini AI.</span>
      </footer>

      {/* --- VIEW NOTES DRAWER/MODAL --- */}
      {selectedLeadForNotes && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-lg bg-white dark:bg-[#0f172a] rounded-3xl border border-zinc-200 dark:border-zinc-800 p-6 flex flex-col gap-5 shadow-2xl relative animate-in zoom-in-95 duration-200">
            <button 
              onClick={() => setSelectedLeadForNotes(null)} 
              className="absolute top-4 right-4 p-1.5 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-400 hover:text-zinc-650 dark:hover:text-zinc-300 transition-colors cursor-pointer"
            >
              <X className="h-4.5 w-4.5" />
            </button>
            
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-500">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-base text-zinc-900 dark:text-white">CRM Notes & Metadata</h3>
                <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-0.5">Leads: {selectedLeadForNotes.name}</p>
              </div>
            </div>

            <div className="flex flex-col gap-4 bg-zinc-50 dark:bg-zinc-950/40 p-4.5 rounded-2xl border border-zinc-200/60 dark:border-zinc-900/60">
              <div className="flex flex-col gap-1.5">
                <span className="text-[10px] uppercase font-bold text-zinc-400">Extracted CRM Notes</span>
                <p className="text-xs text-zinc-750 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                  {selectedLeadForNotes.crm_note ? selectedLeadForNotes.crm_note.replace(/\\n/g, '\n') : "No notes or remarks available."}
                </p>
              </div>

              {selectedLeadForNotes.description && (
                <div className="flex flex-col gap-1.5 border-t border-zinc-200/50 dark:border-zinc-850 pt-3.5 mt-2">
                  <span className="text-[10px] uppercase font-bold text-zinc-400">Additional Description</span>
                  <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                    {selectedLeadForNotes.description}
                  </p>
                </div>
              )}
            </div>

            <button
              onClick={() => setSelectedLeadForNotes(null)}
              className="w-full py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-white font-semibold text-xs transition-all active:scale-95 text-center mt-1 cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
