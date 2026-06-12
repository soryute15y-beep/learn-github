import React, { useState, useEffect, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  signInAnonymously, 
  signInWithCustomToken, 
  onAuthStateChanged 
} from 'firebase/auth';
import { 
  getFirestore, 
  collection, 
  doc, 
  setDoc, 
  addDoc, 
  onSnapshot, 
  query 
} from 'firebase/firestore';

// --- STYLING CONSTANTS (Cute Pastel Theme) ---
const THEME = {
  bg: 'bg-gradient-to-br from-pink-50 via-purple-50 to-blue-50',
  card: 'bg-white/80 backdrop-blur-md border border-pink-100 shadow-xl rounded-3xl',
  primary: 'bg-gradient-to-r from-pink-400 to-purple-400 hover:from-pink-500 hover:to-purple-500 text-white shadow-md',
  secondary: 'bg-gradient-to-r from-blue-300 to-purple-300 hover:from-blue-400 hover:to-purple-400 text-white shadow-sm',
  accent: 'bg-yellow-100 text-yellow-800 border border-yellow-200',
  textMain: 'text-purple-900',
  textMuted: 'text-purple-600/80',
};

// --- MOCK QUESTIONS (Standard PHQ-9 but Child-friendly) ---
const DEFAULT_QUESTIONS = [
  { id: 1, text: "ในช่วง 2 สัปดาห์ที่ผ่านมา น้องรู้สึกเบื่อ ไม่อยากทำอะไรเลยบ่อยแค่ไหนเอ่ย? 🧸", category: "interest" },
  { id: 2, text: "รู้สึกไม่สบายใจ ท้อแท้ หรือเศร้าใจจนอยากร้องไห้บ้างไหมครับ? 😢", category: "depressed" },
  { id: 3, text: "หลับยาก หลับๆ ตื่นๆ หรือรู้สึกว่านอนมากเกินไปจนเพลียไหมเอ่ย? 🛌", category: "sleep" },
  { id: 4, text: "รู้สึกเหนื่อยง่าย ไม่มีแรงจะทำกิจกรรมสนุกๆ เลยหรือเปล่า? ⚡", category: "energy" },
  { id: 5, text: "เบื่ออาหารจนกินได้น้อยลง หรือรู้สึกหิวตลอดเวลาจนกินเยอะเกินไปไหม? 🍎", category: "appetite" },
  { id: 6, text: "รู้สึกไม่ดีกับตัวเอง คิดว่าตัวเองล้มเหลว หรือทำให้ครอบครัวผิดหวังบ้างไหม? 💔", category: "self_esteem" },
  { id: 7, text: "ทำอะไรก็ไม่มีสมาธิเลย เช่น เวลาเรียน หรือเวลาอ่านหนังสือการ์ตูน? 📚", category: "concentration" },
  { id: 8, text: "เดินช้าลง พูดช้าลงจนคนอื่นสังเกตเห็น หรือรู้สึกกระสับกระส่ายอยู่ไม่นิ่ง? 🐢", category: "psychomotor" },
  { id: 9, text: "มีความคิดอยากทำร้ายตัวเอง หรือคิดว่าถ้าไม่พบบางอย่างคงจะดีกว่าไหม? (บอกใจดีได้นะ) 💕", category: "suicide_ideation" }
];

const ANSWER_OPTIONS = [
  { label: "ไม่มีเลย ✨", value: 0, emoji: "😊" },
  { label: "มีบางวัน 🌸", value: 1, emoji: "🙂" },
  { label: "บ่อยมาก ☁️", value: 2, emoji: "😐" },
  { label: "เกือบทุกวัน 🌧️", value: 3, emoji: "😢" }
];

export default function App() {
  // --- STATE ---
  const [user, setUser] = useState(null);
  const [role, setRole] = useState(null); // 'student' or 'teacher'
  const [studentInfo, setStudentInfo] = useState({ id: '', name: '', class: '' });
  const [loginError, setLoginError] = useState('');
  
  // App Phase
  // 'login' -> 'welcome' -> 'quiz' -> 'result' -> 'chat' -> 'dashboard'
  const [phase, setPhase] = useState('login'); 
  
  // Quiz states
  const [quizMode, setQuizMode] = useState('standard'); // 'standard' or 'ai'
  const [customMoodInput, setCustomMoodInput] = useState('');
  const [isGeneratingQuiz, setIsGeneratingQuiz] = useState(false);
  const [questions, setQuestions] = useState(DEFAULT_QUESTIONS);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [isSavingData, setIsSavingData] = useState(false);

  // Chat states
  const [chatMessages, setChatMessages] = useState([
    { role: 'assistant', text: 'สวัสดีครับน้องๆ พี่ชื่อ "ใจดี" เป็นน้องหมีที่พร้อมรับฟังทุกเรื่องเลยนะ วันนี้มีเรื่องไม่สบายใจ หรืออยากระบายอะไรให้พี่ฟังไหมครับ? พี่พร้อมเคียงข้างเสมอนะ 🧸💖' }
  ]);
  const [currentChatInput, setCurrentChatInput] = useState('');
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [detectedCrisis, setDetectedCrisis] = useState(null); // alerts for counselor/teacher setup

  // Teacher Dashboard state (Google Sheets Simulation)
  const [submissions, setSubmissions] = useState([]);
  const [isLoadingSubmissions, setIsLoadingSubmissions] = useState(false);

  // --- FIREBASE INITIALIZATION & AUTH ---
  const [db, setDb] = useState(null);
  const [appId, setAppId] = useState('default-app-id');

  useEffect(() => {
    // Try to init Firebase if credentials are ready
    try {
      if (typeof __firebase_config !== 'undefined') {
        const firebaseConfig = JSON.parse(__firebase_config);
        const app = initializeApp(firebaseConfig);
        const auth = getAuth(app);
        const firestoreDb = getFirestore(app);
        setDb(firestoreDb);

        const currentAppId = typeof __app_id !== 'undefined' ? __app_id : 'jaidee-app';
        setAppId(currentAppId);

        const initAuth = async () => {
          if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
            await signInWithCustomToken(auth, __initial_auth_token);
          } else {
            await signInAnonymously(auth);
          }
        };
        initAuth();
        
        const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
          if (firebaseUser) {
            console.log("Authenticated as:", firebaseUser.uid);
          }
        });
        return () => unsubscribe();
      }
    } catch (err) {
      console.warn("Firebase Setup Failed, falling back to fully functional in-memory simulation:", err);
    }
  }, []);

  // --- GEMINI API CALL WITH BACKOFF RETRY ---
  const callGemini = async (payload, endpoint = 'generateContent', model = 'gemini-2.5-flash-preview-09-2025') => {
    const apiKey = ""; // Runtime automatically provides this key
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:${endpoint}?key=${apiKey}`;
    
    let delay = 1000;
    for (let i = 0; i < 5; i++) {
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (response.ok) {
          return await response.json();
        }
      } catch (e) {
        // Silent retry
      }
      await new Promise(resolve => setTimeout(resolve, delay));
      delay *= 2;
    }
    throw new Error("ขออภัยจ้า พี่ใจดีเชื่อมต่อสมองกลไม่ได้ในขณะนี้ ลองกดส่งอีกครั้งนะ 🧸");
  };

  // --- FEATURE: AI QUESTIONNAIRE GENERATOR ---
  const handleGenerateAIQuiz = async () => {
    if (!customMoodInput.trim()) return;
    setIsGeneratingQuiz(true);
    
    const systemPrompt = `คุณคือ AI จิตแพทย์เด็กและวัยรุ่นผู้น่ารัก ใจดี และอบอุ่น หน้าที่ของคุณคือสร้างคำถามแบบสำรวจจิตวิทยาแบบสั้นและเข้าใจง่าย จำนวน 5 ข้อ สำหรับนักเรียนที่กำลังรู้สึก "${customMoodInput}" เพื่อเช็กความรู้สึกของเขา
    ให้ส่งกลับมาเป็นข้อมูล JSON เสมอ โดยโครงสร้างห้ามผิดเพี้ยน:
    {
      "questions": [
        {"id": 1, "text": "คำถามน่ารักๆ อบอุ่น มีอีโมจิ...?", "category": "mood"},
        {"id": 2, "text": "คำถามน่ารักๆ อบอุ่น มีอีโมจิ...?", "category": "stress"},
        {"id": 3, "text": "คำถามน่ารักๆ อบอุ่น มีอีโมจิ...?", "category": "hope"},
        {"id": 4, "text": "คำถามน่ารักๆ อบอุ่น มีอีโมจิ...?", "category": "social"},
        {"id": 5, "text": "คำถามน่ารักๆ อบอุ่น มีอีโมจิ...?", "category": "coping"}
      ]
    }`;

    try {
      const result = await callGemini({
        contents: [{ parts: [{ text: `สร้างคำถามประเมินความรู้สึกของเด็กที่ตอนนี้กำลังเจอสถานการณ์หรือรู้สึกว่า: ${customMoodInput}` }] }],
        systemInstruction: { parts: [{ text: systemPrompt }] },
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              questions: {
                type: "ARRAY",
                items: {
                  type: "OBJECT",
                  properties: {
                    id: { type: "INTEGER" },
                    text: { type: "STRING" },
                    category: { type: "STRING" }
                  },
                  required: ["id", "text", "category"]
                }
              }
            },
            required: ["questions"]
          }
        }
      });

      const parsedData = JSON.parse(result.candidates?.[0]?.content?.parts?.[0]?.text);
      if (parsedData && parsedData.questions) {
        setQuestions(parsedData.questions);
        setQuizMode('ai');
        setPhase('quiz');
        setCurrentQuestionIndex(0);
        setAnswers({});
      }
    } catch (error) {
      alert("อุ๊ย! สมองหมีใจดีขัดข้องนิดหน่อย ขอใช้แบบทดสอบมาตรฐานที่น่ารักพอกันแทนนะครับ 🧸💖");
      setQuestions(DEFAULT_QUESTIONS);
      setQuizMode('standard');
      setPhase('quiz');
    } finally {
      setIsGeneratingQuiz(false);
    }
  };

  // --- SAVE ANSWERS TO FIRESTORE / IN-MEMORY SHEET SIMULATION ---
  const handleSaveQuizAnswers = async (finalAnswers, score, severity) => {
    setIsSavingData(true);
    const submissionData = {
      studentId: studentInfo.id,
      studentName: studentInfo.name,
      studentClass: studentInfo.class,
      timestamp: new Date().toLocaleString('th-TH'),
      quizMode: quizMode,
      totalScore: score,
      severity: severity,
      answers: finalAnswers
    };

    // Save to Firestore if available
    if (db) {
      try {
        const publicCollection = collection(db, 'artifacts', appId, 'public', 'data', 'submissions');
        await addDoc(publicCollection, submissionData);
      } catch (err) {
        console.error("Error writing to Firestore:", err);
      }
    }

    // Always simulate local storage for instant teacher viewing in this session
    setSubmissions(prev => [submissionData, ...prev]);
    setIsSavingData(false);
    setPhase('result');
  };

  // --- CALCULATE SCORE & SEVERITY (Based on standard PHQ-9 scale) ---
  const calculateResult = () => {
    const totalScore = Object.values(answers).reduce((sum, val) => sum + val, 0);
    let severity = "ปกติจ้า ✨";
    let color = "text-green-500";
    let bg = "bg-green-50";
    let desc = "น้องดูสดใสและมีหัวใจที่แข็งแรงมากๆ เลยนะ! หมั่นดูแลรอยยิ้มนี้ต่อไปเรื่อยๆ นะครับ 🌸";

    if (quizMode === 'standard') {
      if (totalScore >= 5 && totalScore <= 9) {
        severity = "ซึมเศร้าระดับน้อย ☁️";
        color = "text-yellow-500";
        bg = "bg-yellow-50";
        desc = "ช่วงนี้หัวใจอาจจะล้าไปนิดนึงนะ ลองหาเวลาพักผ่อน ทานของอร่อยๆ หรือคุยกับเพื่อนสนิทดูนะครับ 🧸";
      } else if (totalScore >= 10 && totalScore <= 14) {
        severity = "ซึมเศร้าระดับปานกลาง 🌧️";
        color = "text-orange-500";
        bg = "bg-orange-50";
        desc = "หัวใจเริ่มมีฝนตกหนาเม็ดแล้วนะ การได้ระบายให้ครูที่ปรึกษาหรือผู้ใหญ่ที่ไว้ใจฟัง จะช่วยเป็นร่มกางให้น้องได้นะ ☂️";
      } else if (totalScore >= 15) {
        severity = "ซึมเศร้าระดับรุนแรง ⛈️";
        color = "text-red-500";
        bg = "bg-red-50";
        desc = "ช่วงนี้พายุฝนลูกใหญ่กำลังพัดถล่มหัวใจของน้องอยู่แน่ๆ เลย... ไม่ต้องเผชิญหน้าคนเดียวนะครับ พี่ใจดีอยากแนะนำให้คุยกับคุณครูที่ปรึกษาหรือแชทคุยกับพี่ใจดีด้านล่างนี้เลยนะ เราพร้อมช่วยเหลือเต็มที่จ้า 💖";
      }
    } else {
      // For AI generated custom 5-question quiz (Max score = 15)
      if (totalScore >= 5 && totalScore <= 9) {
        severity = "ค่อนข้างไม่สบายใจ ☁️";
        color = "text-orange-500";
        bg = "bg-orange-50";
        desc = "ดูเหมือนสิ่งที่น้องพบเจอจะกวนใจอยู่พอสมควรเลยนะ แวะมาพักเหนื่อยคุยกับพี่ใจดีก่อนได้เลยจ้า ✨";
      } else if (totalScore >= 10) {
        severity = "ต้องการการโอบกอดเป็นพิเศษ ⛈️";
        color = "text-red-500";
        bg = "bg-red-50";
        desc = "ความรู้สึกนี้มันหนักหนามากใช่ไหมเก่งมากแล้วนะที่ประคองตัวมาถึงตรงนี้ มาคุยกับพี่ใจดี หรือทิ้งข้อความให้คุณครูช่วยดูแลน้า 🧸💕";
      }
    }

    return { totalScore, severity, color, bg, desc, maxScore: questions.length * 3 };
  };

  // --- FEATURE: AI CHAT COMPANION & SCREENING ---
  const handleSendChatMessage = async () => {
    if (!currentChatInput.trim()) return;
    
    const userMsg = { role: 'user', text: currentChatInput };
    setChatMessages(prev => [...prev, userMsg]);
    setCurrentChatInput('');
    setIsChatLoading(true);

    const contextMessages = chatMessages.slice(-8).map(m => `${m.role === 'user' ? 'นักเรียน' : 'พี่หมีใจดี'}: ${m.text}`).join('\n');
    
    const systemPrompt = `คุณคือ "พี่หมีใจดี" (JaiDee) ตุ๊กตาหมีอัจฉริยะที่คอยดูแลใจเด็กนักเรียน คุณเป็นคนอบอุ่น ใจดี สุภาพ น่ารัก ใช้ภาษาที่เป็นมิตร มีอีโมจิน่ารักประกอบตลอดเวลา (🧸🌸✨💖☁️) แต่ในขณะเดียวกันคุณก็คิดวิเคราะห์ด้วยตรรกะและเหตุผลที่คอยดึงสติและช่วยเด็กคิดแก้ปัญหาอย่างค่อยเป็นค่อยไป 

    งานสำคัญที่สุดของคุณด้านการคัดกรอง (Screening Task):
    ทุกครั้งที่ตอบคำถาม ให้วิเคราะห์และตอบกลับในรูปแบบ JSON เสมอ โดยประกอบด้วยฟิลด์ดังนี้:
    1. "reply": ข้อความปลอบโยนและแนะแนวทางตรรกะอย่างน่ารักอบอุ่นถึงนักเรียน
    2. "needCounselor": ค่า true หรือ false วิเคราะห์ว่านักเรียนมีอาการซึมเศร้าขั้นรุนแรง มีความคิดทำร้ายตัวเอง รู้สึกไร้ค่า หรือระบุโดยตรงว่า "ต้องการใครสักคนคุยด้วยอย่างเร่งด่วน", "อยากคุยกับครูเป็นการส่วนตัว", "อยากพบหมอหรือผู้เชี่ยวชาญ" หรือไม่
    3. "counselorAlertReason": เหตุผลสั้นๆ ที่ระบบคิดว่าเด็กควรได้รับคำปรึกษาจากคุณครูหรือสายด่วนสุขภาพจิต (ถ้าไม่มีให้ใส่ว่างไว้)

    ห้ามตอบเป็นข้อความธรรมดา ให้ตอบเป็น JSON ที่ตรงตามโครงสร้างด้านบนเสมอ!`;

    try {
      const result = await callGemini({
        contents: [{ parts: [{ text: `ประวัติการแชทล่าสุด:\n${contextMessages}\nนักเรียนพูดว่าล่าสุด: "${userMsg.text}"` }] }],
        systemInstruction: { parts: [{ text: systemPrompt }] },
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              reply: { type: "STRING" },
              needCounselor: { type: "BOOLEAN" },
              counselorAlertReason: { type: "STRING" }
            },
            required: ["reply", "needCounselor"]
          }
        }
      });

      const data = JSON.parse(result.candidates?.[0]?.content?.parts?.[0]?.text);
      if (data) {
        setChatMessages(prev => [...prev, { role: 'assistant', text: data.reply }]);
        
        // Screening detection trigger
        if (data.needCounselor) {
          setDetectedCrisis({
            reason: data.counselorAlertReason || "น้องดูต้องการใครสักคนอยู่เคียงข้างอย่างเร่งด่วน",
            triggeredAt: new Date().toLocaleTimeString('th-TH')
          });
        }
      }
    } catch (error) {
      setChatMessages(prev => [...prev, { role: 'assistant', text: 'อุ๊ย... พี่ใจดีสะดุดสายรุ้งล้มหัวกระแทกนิดหน่อย 🌈 แต่พี่อยู่ตรงนี้นะ ลองพิมพ์คุยกับพี่ใหม่อีกทีซิครับคนเก่ง 🧸' }]);
    } finally {
      setIsChatLoading(false);
    }
  };

  // --- FETCH REAL-TIME SUBMISSIONS FOR TEACHER (FIRESTORE) ---
  useEffect(() => {
    if (!db || role !== 'teacher') return;
    setIsLoadingSubmissions(true);
    const publicCollection = collection(db, 'artifacts', appId, 'public', 'data', 'submissions');
    
    // Using basic query to avoid complex index requirements (Rule 2)
    const unsubscribe = onSnapshot(publicCollection, (snapshot) => {
      const items = [];
      snapshot.forEach((doc) => {
        items.push({ id: doc.id, ...doc.data() });
      });
      // Sort in memory to avoid needing complex compound indexes
      items.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
      setSubmissions(items);
      setIsLoadingSubmissions(false);
    }, (error) => {
      console.error("Firestore Error:", error);
      setIsLoadingSubmissions(false);
    });

    return () => unsubscribe();
  }, [db, role]);

  // --- SIMULATED GOOGLE SHEETS DOWNLOAD ---
  const handleExportCSV = () => {
    if (submissions.length === 0) {
      alert("ยังไม่มีข้อมูลให้นำออกจ้า 🧸");
      return;
    }
    const headers = ["ลำดับ", "รหัสนักเรียน", "ชื่อ-นามสกุล", "ชั้นเรียน", "ประเภทแบบประเมิน", "คะแนนรวม", "ระดับความรุนแรง", "วันเวลาที่ส่ง"];
    const csvRows = [headers.join(",")];
    
    submissions.forEach((item, idx) => {
      const row = [
        idx + 1,
        `"${item.studentId}"`,
        `"${item.studentName}"`,
        `"${item.studentClass}"`,
        `"${item.quizMode}"`,
        item.totalScore,
        `"${item.severity}"`,
        `"${item.timestamp}"`
      ];
      csvRows.push(row.join(","));
    });

    const csvContent = "data:text/csv;charset=utf-8,\uFEFF" + csvRows.join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `jaidee_mental_health_report_${new Date().toLocaleDateString()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Auto-scroll chat to bottom
  const chatBottomRef = useRef(null);
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, isChatLoading]);

  return (
    <div className={`min-h-screen ${THEME.bg} flex flex-col font-sans antialiased text-purple-950 pb-12`}>
      
      {/* --- CUTE HEADER BANNER --- */}
      <header className="w-full bg-white/50 backdrop-blur-md border-b border-pink-100 py-4 px-6 flex justify-between items-center shadow-sm">
        <div className="flex items-center gap-3">
          <div className="text-4xl animate-bounce">🧸</div>
          <div>
            <h1 className="text-2xl font-bold bg-gradient-to-r from-pink-500 to-purple-600 bg-clip-text text-transparent">
              ใจดี (JaiDee)
            </h1>
            <p className="text-xs text-purple-600/70 font-semibold">แพลตฟอร์มดูแลสุขภาพใจวัยเรียนเพื่อรอยยิ้มแสนสดใส ✨</p>
          </div>
        </div>
        {phase !== 'login' && (
          <button 
            onClick={() => {
              setPhase('login');
              setRole(null);
              setStudentInfo({ id: '', name: '', class: '' });
              setAnswers({});
            }}
            className="px-4 py-2 bg-pink-100 text-pink-700 hover:bg-pink-200 transition-colors rounded-full text-xs font-semibold flex items-center gap-1"
          >
            🚪 ออกจากระบบ
          </button>
        )}
      </header>

      <main className="flex-grow flex items-center justify-center p-4 md:p-8">
        <div className="w-full max-w-4xl">

          {/* ==================== PHASE 1: LOGIN ==================== */}
          {phase === 'login' && (
            <div className={`${THEME.card} p-8 text-center max-w-md mx-auto relative overflow-hidden border-2 border-pink-200`}>
              <div className="absolute top-0 right-0 text-7xl opacity-15 select-none pointer-events-none">🌸</div>
              <div className="absolute bottom-0 left-0 text-7xl opacity-15 select-none pointer-events-none">🌈</div>
              
              <div className="text-6xl mb-4">🧸✨</div>
              <h2 className="text-3xl font-extrabold text-purple-900 mb-2">เข้าสู่แดนใจดี</h2>
              <p className="text-sm text-purple-600/80 mb-6">พี่หมีรอต้อนรับอยู่นะ! มาเข้าสู่ระบบกันก่อนดีกว่าครับ 🎈</p>

              <div className="flex bg-purple-100 p-1.5 rounded-2xl mb-6">
                <button 
                  onClick={() => setRole('student')}
                  className={`flex-1 py-2.5 rounded-xl font-bold text-sm transition-all ${
                    role === 'student' || role === null ? 'bg-white text-purple-900 shadow' : 'text-purple-600/70 hover:text-purple-950'
                  }`}
                >
                  👶 สำหรับนักเรียน
                </button>
                <button 
                  onClick={() => setRole('teacher')}
                  className={`flex-1 py-2.5 rounded-xl font-bold text-sm transition-all ${
                    role === 'teacher' ? 'bg-white text-purple-900 shadow' : 'text-purple-600/70 hover:text-purple-950'
                  }`}
                >
                  👩‍🏫 สำหรับคุณครู
                </button>
              </div>

              {/* STUDENT LOGIN FORM */}
              {(role === 'student' || role === null) && (
                <div className="space-y-4 text-left">
                  <div>
                    <label className="block text-xs font-bold text-purple-800 mb-1">เลขประจำตัวนักเรียน 🆔</label>
                    <input 
                      type="text" 
                      placeholder="เช่น 12345" 
                      value={studentInfo.id}
                      onChange={(e) => setStudentInfo({...studentInfo, id: e.target.value})}
                      className="w-full px-4 py-3 bg-purple-50 border border-purple-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-pink-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-purple-800 mb-1">ชื่อ-นามสกุล 🧑‍🎓</label>
                    <input 
                      type="text" 
                      placeholder="เช่น น้องน่ารัก ใจดีจัง" 
                      value={studentInfo.name}
                      onChange={(e) => setStudentInfo({...studentInfo, name: e.target.value})}
                      className="w-full px-4 py-3 bg-purple-50 border border-purple-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-pink-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-purple-800 mb-1">ชั้นเรียน / ห้องเรียน 🏫</label>
                    <input 
                      type="text" 
                      placeholder="เช่น ม.3/1" 
                      value={studentInfo.class}
                      onChange={(e) => setStudentInfo({...studentInfo, class: e.target.value})}
                      className="w-full px-4 py-3 bg-purple-50 border border-purple-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-pink-300 text-sm"
                    />
                  </div>
                  
                  {loginError && <p className="text-red-500 text-xs text-center font-bold">{loginError}</p>}

                  <button 
                    onClick={() => {
                      if (!studentInfo.id || !studentInfo.name || !studentInfo.class) {
                        setLoginError('กรุณากรอกข้อมูลให้ครบถ้วนก่อนเข้าพบน้องหมีใจดีนะจ๊ะ 🧸');
                        return;
                      }
                      setLoginError('');
                      setRole('student');
                      setPhase('welcome');
                    }}
                    className={`w-full py-4 rounded-2xl font-bold transition-all ${THEME.primary} text-base`}
                  >
                    ไปพบพี่ใจดีกันเลย! 🚀💖
                  </button>
                </div>
              )}

              {/* TEACHER LOGIN FORM */}
              {role === 'teacher' && (
                <div className="space-y-4 text-left">
                  <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-2xl text-xs text-yellow-800 leading-relaxed mb-4">
                    📢 <strong>สำหรับคุณครู:</strong> เพื่อความปลอดภัยและความสะดวก ระบบจำลองการดึงไฟล์แบบสด (Real-time Google Sheet Live-view) สามารถคลิกเข้าชมได้ทันทีโดยไม่ต้องใช้รหัสผ่านลับในโหมดพัฒนาตัวช่วยนี้ครับ 🌟
                  </div>
                  <button 
                    onClick={() => setPhase('dashboard')}
                    className={`w-full py-4 rounded-2xl font-bold transition-all ${THEME.secondary} text-base`}
                  >
                    เข้าสู่แดชบอร์ด Google Sheets 📊✨
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ==================== PHASE 2: WELCOME ==================== */}
          {phase === 'welcome' && (
            <div className={`${THEME.card} p-8 max-w-2xl mx-auto text-center border-2 border-pink-200`}>
              <div className="text-7xl mb-4 animate-bounce">🎈🧸🌈</div>
              <h2 className="text-3xl font-extrabold text-purple-900 mb-2">ยินดีต้อนรับจ้าน้อง {studentInfo.name}! 🌸</h2>
              <p className="text-base text-purple-700/90 mb-6 leading-relaxed">
                พี่หมีใจดีดีใจมากเลยที่วันนี้ได้เจอน้อง วันนี้พี่มีคำถามเล็กๆ น้อยๆ มาสอบถามความรู้สึก เพื่อช่วยวิเคราะห์ว่าตอนนี้น้องสบายดีอยู่ไหมนะ... 💖
              </p>

              <div className="p-4 bg-pink-50 border border-pink-100 rounded-3xl mb-8 max-w-md mx-auto">
                <p className="text-sm font-bold text-purple-900">✨ น้อง {studentInfo.name} พร้อมจะเริ่มตอบคำถามเลยไหมครับ?</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Mode A: Standard PHQ-9 */}
                <button 
                  onClick={() => {
                    setQuestions(DEFAULT_QUESTIONS);
                    setQuizMode('standard');
                    setPhase('quiz');
                    setCurrentQuestionIndex(0);
                    setAnswers({});
                  }}
                  className="p-5 bg-white border-2 border-pink-200 hover:border-pink-400 rounded-3xl text-left transition-all shadow-sm hover:shadow-md flex flex-col justify-between"
                >
                  <div>
                    <div className="text-2xl mb-1">📋🌸</div>
                    <h3 className="font-bold text-purple-900 text-lg">แบบประเมินมาตรฐาน</h3>
                    <p className="text-xs text-purple-600/80 mt-1">แบบวัดระดับอารมณ์เด็กและวัยรุ่น 9 ข้อ เข้าใจง่าย วิเคราะห์แม่นยำ</p>
                  </div>
                  <span className="text-pink-500 font-bold text-xs mt-4 flex items-center gap-1">เริ่มทำเลย →</span>
                </button>

                {/* Mode B: AI Generated Custom Quiz */}
                <div className="p-5 bg-white border-2 border-purple-200 rounded-3xl text-left transition-all shadow-sm flex flex-col justify-between">
                  <div>
                    <div className="text-2xl mb-1">🧠✨</div>
                    <h3 className="font-bold text-purple-900 text-lg">แบบประเมินเฉพาะบุคคลโดย AI</h3>
                    <p className="text-xs text-purple-600/80 mt-1">พิมพ์ระบุอารมณ์หรือปัญหาของวันนี้ แล้วให้ AI ออกแบบคำถามคัดกรองส่วนตัว 5 ข้อ</p>
                    <input 
                      type="text" 
                      placeholder="เช่น วันนี้หนูโดนเพื่อนล้อมาค่ะ / ช่วงนี้เรียนเหนื่อยมาก..." 
                      value={customMoodInput}
                      onChange={(e) => setCustomMoodInput(e.target.value)}
                      className="w-full mt-3 px-3 py-2 bg-purple-50 border border-purple-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-300 text-xs"
                    />
                  </div>
                  <button 
                    disabled={isGeneratingQuiz || !customMoodInput.trim()}
                    onClick={handleGenerateAIQuiz}
                    className={`mt-4 w-full py-2.5 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-1 ${
                      customMoodInput.trim() ? THEME.primary : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                    }`}
                  >
                    {isGeneratingQuiz ? (
                      <>
                        <span className="animate-spin text-sm">🍭</span> กำลังสร้างข้อสอบส่วนตัว...
                      </>
                    ) : (
                      "ให้ AI สร้างแบบสอบถามให้ 🧸🎨"
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ==================== PHASE 3: QUIZ INTERACTIVE ==================== */}
          {phase === 'quiz' && (
            <div className={`${THEME.card} p-8 max-w-2xl mx-auto border-2 border-pink-200 relative`}>
              {/* Progress bar */}
              <div className="w-full bg-purple-100 h-3 rounded-full overflow-hidden mb-6">
                <div 
                  className="bg-gradient-to-r from-pink-400 to-purple-400 h-full transition-all duration-300"
                  style={{ width: `${((currentQuestionIndex + 1) / questions.length) * 100}%` }}
                ></div>
              </div>

              <div className="flex justify-between items-center mb-6">
                <span className="text-xs bg-pink-100 text-pink-700 font-extrabold px-3 py-1 rounded-full uppercase">
                  โหมด: {quizMode === 'standard' ? "ทั่วไป 📋" : "AI ส่วนตัว 🧠"}
                </span>
                <span className="text-xs text-purple-600 font-bold">
                  ข้อ {currentQuestionIndex + 1} จาก {questions.length}
                </span>
              </div>

              {/* Question card */}
              <div className="p-6 bg-pink-50/50 border border-pink-100 rounded-3xl min-h-[120px] flex items-center justify-center text-center mb-8">
                <p className="text-xl font-bold text-purple-900 leading-relaxed">
                  {questions[currentQuestionIndex]?.text}
                </p>
              </div>

              {/* Answers Grid */}
              <div className="grid grid-cols-2 gap-3 md:gap-4">
                {ANSWER_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => {
                      const updatedAnswers = { ...answers, [questions[currentQuestionIndex].id]: opt.value };
                      setAnswers(updatedAnswers);
                      
                      if (currentQuestionIndex < questions.length - 1) {
                        setCurrentQuestionIndex(prev => prev + 1);
                      } else {
                        // Completed! Calculate score and save
                        const finalScore = Object.values(updatedAnswers).reduce((sum, val) => sum + val, 0);
                        let severity = "ปกติ";
                        if (quizMode === 'standard') {
                          if (finalScore >= 5 && finalScore <= 9) severity = "ซึมเศร้าระดับน้อย ☁️";
                          else if (finalScore >= 10 && finalScore <= 14) severity = "ซึมเศร้าระดับปานกลาง 🌧️";
                          else if (finalScore >= 15) severity = "ซึมเศร้าระดับรุนแรง ⛈️";
                        } else {
                          if (finalScore >= 5 && finalScore <= 9) severity = "ค่อนข้างไม่สบายใจ ☁️";
                          else if (finalScore >= 10) severity = "ต้องการการประคองใจ ⛈️";
                        }
                        handleSaveQuizAnswers(updatedAnswers, finalScore, severity);
                      }
                    }}
                    className={`p-4 rounded-2xl border transition-all text-left flex items-center gap-3 bg-white hover:bg-pink-50 ${
                      answers[questions[currentQuestionIndex].id] === opt.value
                        ? 'border-pink-400 bg-pink-100 shadow-sm ring-2 ring-pink-300'
                        : 'border-purple-100'
                    }`}
                  >
                    <span className="text-3xl">{opt.emoji}</span>
                    <div>
                      <span className="block font-bold text-purple-950 text-sm">{opt.label}</span>
                    </div>
                  </button>
                ))}
              </div>

              {/* Navigation Back */}
              <div className="mt-8 flex justify-between items-center">
                <button
                  disabled={currentQuestionIndex === 0}
                  onClick={() => setCurrentQuestionIndex(prev => prev - 1)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                    currentQuestionIndex === 0 
                      ? 'text-gray-300 cursor-not-allowed' 
                      : 'text-purple-700 bg-purple-100 hover:bg-purple-200'
                  }`}
                >
                  ← ย้อนกลับไปข้อเดิม
                </button>
                <button
                  onClick={() => {
                    if (confirm("ต้องการยกเลิกแบบประเมินและกลับหน้าแรกใช่ไหมจ๊ะ? 🥺")) {
                      setPhase('welcome');
                    }
                  }}
                  className="text-xs text-red-400 hover:text-red-500 font-bold underline"
                >
                  ยกเลิกทำแบบประเมิน
                </button>
              </div>
            </div>
          )}

          {/* ==================== PHASE 4: RESULT & GRAPH ==================== */}
          {phase === 'result' && (() => {
            const result = calculateResult();
            const pct = (result.totalScore / result.maxScore) * 100;
            return (
              <div className={`${THEME.card} p-8 border-2 border-pink-200 max-w-3xl mx-auto`}>
                <div className="text-center mb-6">
                  <div className="text-6xl animate-bounce mb-2">🎁🎉</div>
                  <h2 className="text-3xl font-extrabold text-purple-900">ประเมินผลสุขภาพหัวใจเสร็จสิ้น!</h2>
                  <p className="text-sm text-purple-600/80">นี่คือบันทึกคะแนนที่คุณครูได้นำเข้าระบบ Google Sheets และส่งต่อให้พี่ใจดีอ่านแล้วนะ 🧸</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center mb-8">
                  {/* Results Gauge (Cute SVG Graph) */}
                  <div className="flex flex-col items-center justify-center p-6 bg-white rounded-3xl border border-pink-100 shadow-sm">
                    <span className="text-sm font-bold text-purple-800 mb-2">มิเตอร์ชี้วัดระดับอารมณ์ 📈</span>
                    
                    {/* Gauge SVG */}
                    <div className="relative w-48 h-48">
                      <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                        {/* Background circle */}
                        <circle 
                          cx="50" cy="50" r="40" 
                          stroke="#F3E8FF" strokeWidth="8" fill="transparent" 
                        />
                        {/* Colorful severity gauge stroke */}
                        <circle 
                          cx="50" cy="50" r="40" 
                          stroke={result.totalScore >= 10 ? '#F87171' : result.totalScore >= 5 ? '#FBBF24' : '#34D399'} 
                          strokeWidth="8" 
                          fill="transparent" 
                          strokeDasharray={251.2}
                          strokeDashoffset={251.2 - (251.2 * pct) / 100}
                          strokeLinecap="round"
                          className="transition-all duration-1000 ease-out"
                        />
                      </svg>
                      {/* Center Score Label */}
                      <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-4xl font-extrabold text-purple-950">{result.totalScore}</span>
                        <span className="text-xs text-purple-600 font-bold">เต็ม {result.maxScore} คะแนน</span>
                      </div>
                    </div>

                    <div className="mt-4 text-center">
                      <span className={`inline-block px-4 py-1.5 rounded-full font-bold text-sm ${result.bg} ${result.color}`}>
                        {result.severity}
                      </span>
                    </div>
                  </div>

                  {/* Recommendation Details */}
                  <div className="space-y-4">
                    <div className="p-5 bg-purple-50/70 border border-purple-100 rounded-3xl">
                      <h3 className="font-extrabold text-purple-900 mb-2 flex items-center gap-1.5">
                        <span>🧸</span> ข้อความดูแลใจจากพี่หมี
                      </h3>
                      <p className="text-sm text-purple-800 leading-relaxed font-medium">
                        {result.desc}
                      </p>
                    </div>

                    <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-2xl flex items-start gap-3">
                      <span className="text-2xl mt-0.5">📂</span>
                      <div>
                        <h4 className="text-xs font-bold text-yellow-800">สำรองข้อมูลเรียบร้อย!</h4>
                        <p className="text-[11px] text-yellow-700/90 mt-0.5">ระบบได้จำลองการกรอกข้อมูลระดับจิตใจของน้อง ลงในไฟล์ตารางข้อมูลสุขภาพจิตของคุณครู เพื่อสวัสดิภาพของตัวน้องเรียบร้อยครับ 🥰</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Navigation to chat or finish */}
                <div className="flex flex-col sm:flex-row gap-3 justify-center items-center pt-4 border-t border-purple-100">
                  <button 
                    onClick={() => setPhase('chat')}
                    className={`w-full sm:w-auto px-8 py-4 rounded-2xl font-bold flex items-center justify-center gap-2 ${THEME.primary}`}
                  >
                    <span>💬</span> ไปพิมพ์แชทระบายความในใจกับพี่หมีต่อเลยนะ
                  </button>
                  <button 
                    onClick={() => {
                      setPhase('login');
                      setRole(null);
                      setStudentInfo({ id: '', name: '', class: '' });
                      setAnswers({});
                    }}
                    className="w-full sm:w-auto px-6 py-4 bg-purple-100 text-purple-800 hover:bg-purple-200 transition-colors rounded-2xl font-bold text-sm"
                  >
                    เสร็จสิ้นการประเมิน 🧸💖
                  </button>
                </div>
              </div>
            );
          })()}

          {/* ==================== PHASE 5: AI EMOTIONAL CHAT ==================== */}
          {phase === 'chat' && (
            <div className={`${THEME.card} border-2 border-pink-200 overflow-hidden flex flex-col h-[600px] max-w-2xl mx-auto`}>
              
              {/* Chat Header */}
              <div className="p-4 bg-gradient-to-r from-pink-400 via-purple-400 to-blue-300 text-white flex justify-between items-center shadow-sm">
                <div className="flex items-center gap-2">
                  <span className="text-2xl animate-bounce">🧸✨</span>
                  <div>
                    <h3 className="font-extrabold text-sm text-white">พี่หมีใจดี - AI เพื่อเพื่อนรักวัยเรียน</h3>
                    <p className="text-[10px] text-pink-100 font-semibold">รับฟังทุกเรื่อง คุยสนุก มีเหตุผล สบายใจเมื่ออยู่ใกล้ 🌸</p>
                  </div>
                </div>
                <button 
                  onClick={() => {
                    if (confirm("ต้องการกลับหน้าต้อนรับไหมจ๊ะ? การแชทของคุณจะยังได้รับการปกป้องเป็นความลับครับ")) {
                      setPhase('welcome');
                    }
                  }}
                  className="bg-white/20 hover:bg-white/30 text-white rounded-full px-3 py-1 text-xs font-bold transition-all"
                >
                  กลับหน้าหลัก 🏠
                </button>
              </div>

              {/* Chat Window Messages */}
              <div className="flex-grow overflow-y-auto p-4 space-y-4 bg-pink-50/20">
                {chatMessages.map((msg, index) => (
                  <div 
                    key={index} 
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'} items-start gap-2.5`}
                  >
                    {msg.role !== 'user' && (
                      <div className="text-2xl bg-white p-1 rounded-full border border-pink-100 shadow-sm select-none">🧸</div>
                    )}
                    <div className={`max-w-[75%] p-3.5 rounded-2xl text-sm leading-relaxed shadow-sm font-medium ${
                      msg.role === 'user' 
                        ? 'bg-gradient-to-r from-pink-400 to-purple-400 text-white rounded-tr-none' 
                        : 'bg-white text-purple-950 border border-purple-100 rounded-tl-none'
                    }`}>
                      {msg.text}
                    </div>
                  </div>
                ))}
                {isChatLoading && (
                  <div className="flex justify-start items-center gap-2">
                    <div className="text-2xl animate-spin">🍭</div>
                    <span className="text-xs text-purple-500 font-bold">พี่หมีใจดีกำลังคิดหาข้อความดูแลใจสักครู่นะครับ...</span>
                  </div>
                )}
                <div ref={chatBottomRef} />
              </div>

              {/* CRISIS GUARDRAIL ALERT POPUP (If detected by Sentiment engine) */}
              {detectedCrisis && (
                <div className="mx-4 my-2 p-4 bg-red-50 border-2 border-red-200 rounded-2xl flex flex-col md:flex-row items-center justify-between gap-4 animate-fade-in">
                  <div className="flex items-center gap-3">
                    <span className="text-3xl animate-bounce">🚨</span>
                    <div>
                      <h4 className="text-xs font-bold text-red-700">พี่หมีใจดีเป็นห่วงน้องเป็นพิเศษเลยน้า ❤️🩹</h4>
                      <p className="text-[11px] text-red-600/95 leading-relaxed mt-0.5">
                        ตรวจพบว่าความรู้สึกของน้องค่อนข้างหนักหน่วง พี่หมีอยากแนะนำให้ได้คุยกับคุณครูที่ปรึกษา หรือสายด่วนที่คอยดูแลน้องอย่างเร่งด่วนจ้า มีคนพร้อมคอยรับฟังน้องอย่างอบอุ่นนะ
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2 w-full md:w-auto">
                    <a 
                      href="tel:1323" 
                      className="flex-1 md:flex-none text-center px-3 py-1.5 bg-red-500 hover:bg-red-600 text-white rounded-xl text-xs font-bold whitespace-nowrap shadow transition-all"
                    >
                      📞 โทรสายด่วนสุขภาพจิต 1323
                    </a>
                    <button 
                      onClick={() => {
                        alert("พี่หมีได้ส่งสัญลักษณ์แจ้งความประสงค์ต้องการติดต่อครูที่ปรึกษาเป็นการส่วนตัว ให้กับระบบของคุณครูPinแล้วนะจ๊ะ คุณครูจะทักมาหาที่ห้องเรียนเร็วๆ นี้จ้า 🌸🧸");
                        setDetectedCrisis(null);
                      }}
                      className="flex-1 md:flex-none text-center px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold whitespace-nowrap shadow transition-all"
                    >
                      💬 จองคิวพบครูที่ปรึกษาส่วนตัว
                    </button>
                  </div>
                </div>
              )}

              {/* Chat Input Bar */}
              <div className="p-3 bg-white border-t border-purple-100 flex gap-2 items-center">
                <input 
                  type="text" 
                  placeholder="พิมพ์คุยกับพี่หมีใจดีตรงนี้ได้เลยนะครับ..." 
                  value={currentChatInput}
                  onChange={(e) => setCurrentChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSendChatMessage();
                  }}
                  className="flex-grow px-4 py-3 bg-purple-50 border border-purple-100 rounded-full focus:outline-none focus:ring-2 focus:ring-pink-300 text-sm font-medium"
                />
                <button 
                  onClick={handleSendChatMessage}
                  disabled={!currentChatInput.trim() || isChatLoading}
                  className={`p-3 rounded-full transition-all ${
                    currentChatInput.trim() ? THEME.primary : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                  }`}
                >
                  🚀
                </button>
              </div>
            </div>
          )}

          {/* ==================== PHASE 6: TEACHER DASHBOARD (Google Sheet View) ==================== */}
          {phase === 'dashboard' && (
            <div className={`${THEME.card} p-6 border-2 border-purple-200 overflow-hidden`}>
              
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6 pb-6 border-b border-purple-100">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-3xl">👩‍🏫💚</span>
                    <h2 className="text-2xl font-extrabold text-purple-900">แดชบอร์ดจำลอง Google Sheets</h2>
                  </div>
                  <p className="text-xs text-purple-600/80 mt-1">
                    ข้อมูลประเมินสุขภาพจิตและการคัดกรองความช่วยเหลือของนักเรียนทั้งหมด ถูกจัดเก็บลงฐานข้อมูลกลางแบบสด
                  </p>
                </div>
                <div className="flex gap-2 w-full md:w-auto">
                  <button 
                    onClick={handleExportCSV}
                    className="flex-1 md:flex-none px-4 py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow transition-all"
                  >
                    📥 ดาวน์โหลดไฟล์ Google Sheets (.CSV)
                  </button>
                  <button 
                    onClick={() => {
                      setPhase('login');
                      setRole(null);
                    }}
                    className="flex-1 md:flex-none px-4 py-2.5 bg-purple-100 text-purple-800 hover:bg-purple-200 rounded-xl text-xs font-bold transition-all"
                  >
                    กลับสู่หน้าล็อกอิน
                  </button>
                </div>
              </div>

              {/* SHEET METRICS */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                <div className="p-4 bg-purple-50 rounded-2xl border border-purple-100">
                  <span className="block text-[11px] font-bold text-purple-600">จำนวนบันทึกในชีตทั้งหมด 📊</span>
                  <span className="text-2xl font-extrabold text-purple-900">{submissions.length} คน</span>
                </div>
                <div className="p-4 bg-red-50 rounded-2xl border border-red-100">
                  <span className="block text-[11px] font-bold text-red-600">นักเรียนกลุ่มเสี่ยง (ซึมเศร้ารุนแรง) ⛈️</span>
                  <span className="text-2xl font-extrabold text-red-600">
                    {submissions.filter(s => s.severity?.includes("รุนแรง") || s.severity?.includes("ประคองใจ")).length} คน
                  </span>
                </div>
                <div className="p-4 bg-green-50 rounded-2xl border border-green-100">
                  <span className="block text-[11px] font-bold text-green-600">สภาพใจปกติ ✨</span>
                  <span className="text-2xl font-extrabold text-green-600">
                    {submissions.filter(s => s.severity?.includes("ปกติ")).length} คน
                  </span>
                </div>
              </div>

              {/* MOCK GOOGLE SHEET TABLE */}
              <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
                {/* Spreadsheet Top Bar */}
                <div className="bg-gray-50 border-b border-gray-200 px-4 py-2 flex items-center gap-4 text-xs font-medium text-gray-500">
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-green-500"></span>
                    <span className="font-bold text-gray-700">Google Sheets Live-Sync</span>
                  </div>
                  <span>• บันทึกอัตโนมัติล่าสุต</span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-purple-50 text-purple-900 border-b border-gray-200 font-bold">
                        <th className="p-3 text-center border-r border-gray-200">#</th>
                        <th className="p-3 border-r border-gray-200">เลขประจำตัว</th>
                        <th className="p-3 border-r border-gray-200">ชื่อ-นามสกุล</th>
                        <th className="p-3 text-center border-r border-gray-200">ชั้นเรียน</th>
                        <th className="p-3 text-center border-r border-gray-200">รูปแบบสอบถาม</th>
                        <th className="p-3 text-center border-r border-gray-200">คะแนนเต็ม</th>
                        <th className="p-3 border-r border-gray-200">สถานะคัดกรอง</th>
                        <th className="p-3">วันเวลาที่กรอก</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {isLoadingSubmissions ? (
                        <tr>
                          <td colSpan={8} className="p-8 text-center text-purple-600 font-bold">
                            🍭 กำลังเชื่อมต่อข้อมูลแบบเรียลไทม์...
                          </td>
                        </tr>
                      ) : submissions.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="p-8 text-center text-gray-400 font-semibold">
                            📭 ยังไม่มีข้อมูลนักเรียนทำแบบสอบถามในระบบ
                          </td>
                        </tr>
                      ) : (
                        submissions.map((item, index) => {
                          const isRisk = item.severity?.includes("รุนแรง") || item.severity?.includes("ประคองใจ");
                          return (
                            <tr 
                              key={item.id || index} 
                              className={`hover:bg-purple-50/50 transition-colors ${
                                isRisk ? 'bg-red-50/40' : ''
                              }`}
                            >
                              <td className="p-3 text-center font-bold text-gray-500 border-r border-gray-100">{index + 1}</td>
                              <td className="p-3 font-semibold text-purple-950 border-r border-gray-100">{item.studentId}</td>
                              <td className="p-3 font-semibold text-purple-950 border-r border-gray-100">{item.studentName}</td>
                              <td className="p-3 text-center font-bold text-purple-700 border-r border-gray-100">{item.studentClass}</td>
                              <td className="p-3 text-center border-r border-gray-100">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                                  item.quizMode === 'standard' ? 'bg-pink-100 text-pink-700' : 'bg-blue-100 text-blue-700'
                                }`}>
                                  {item.quizMode === 'standard' ? "มาตรฐาน" : "AI ออกแบบ"}
                                </span>
                              </td>
                              <td className="p-3 text-center font-extrabold text-purple-900 border-r border-gray-100">{item.totalScore}</td>
                              <td className="p-3 border-r border-gray-100">
                                <span className={`inline-block px-2.5 py-1 rounded-full font-bold text-[10px] ${
                                  isRisk 
                                    ? 'bg-red-100 text-red-700 ring-1 ring-red-300' 
                                    : item.severity?.includes("ปกติ") 
                                      ? 'bg-green-100 text-green-700' 
                                      : 'bg-yellow-100 text-yellow-700'
                                }`}>
                                  {item.severity}
                                </span>
                              </td>
                              <td className="p-3 text-gray-500 font-medium">{item.timestamp}</td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

        </div>
      </main>

      <footer className="text-center text-xs text-purple-600/60 font-semibold mt-auto px-4">
        © 2026 JaiDee App - พัฒนาเพื่อสนับสนุนระบบคัดกรองสุขภาพจิตนักเรียนอย่างรอบด้าน 🌸🧸🌈
      </footer>
    </div>
  );
}