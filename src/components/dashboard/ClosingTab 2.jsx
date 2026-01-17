'use client';
import { useState, useEffect, useRef, useCallback } from 'react';
import { Download, Cloud, FolderOpen, Save, FileText, Upload, X, Edit, Trash2, Plus, FileSpreadsheet, FileDown, ChevronDown } from 'lucide-react';
import { collection, query, where, getDocs, doc, setDoc, addDoc, updateDoc, deleteDoc, Timestamp, onSnapshot } from 'firebase/firestore';
import { db, appId } from '@/lib/firebase';
import jsPDF from 'jspdf';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

const DEFAULT_CARD_RATES = {
  pix: 0,
  dinheiro: 0,
  debito: 0.0199,
  credito_1x: 0.0499,
  credito_2x: 0.0599,
};

export default function ClosingTab() {
  const { user, config, isAdmin } = useAuth();
  const [dates, setDates] = useState({ start: '', end: '' });
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState(null);
  const [saving, setSaving] = useState(false);
  const autoProcessKeyRef = useRef(null);
  const [cloudItems, setCloudItems] = useState([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudSearch, setCloudSearch] = useState('');
  const [isCloudCollapsed, setIsCloudCollapsed] = useState(true);
  const [isMonthlyCollapsed, setIsMonthlyCollapsed] = useState(true);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const [jsonPreview, setJsonPreview] = useState(null);
  const [downloadIncludeMeta, setDownloadIncludeMeta] = useState(true);
  const [downloadCompact, setDownloadCompact] = useState(false);
  const [backfillRunning, setBackfillRunning] = useState(false);
  const [backfillCount, setBackfillCount] = useState(0);
  const [backupLoading, setBackupLoading] = useState(false);
  
  // PDF Recibo Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedCollab, setSelectedCollab] = useState(null);
  const [reciboOptions, setReciboOptions] = useState({
    adjustment: '',
    reason: '',
    addToCashFlow: false
  });

  // Edit Fichas Modal State
  const [editListModalOpen, setEditListModalOpen] = useState(false);
  const [collabFichas, setCollabFichas] = useState([]);
  const [editingFicha, setEditingFicha] = useState(null); // If not null, shows edit form


  useEffect(() => {
    // Logic: Start of week (Monday) to Today
    const today = new Date();
    const day = today.getDay(); // 0 (Sun) - 6 (Sat)
    // Adjust to Monday: If Sunday(0), go back 6 days. If Mon(1), go back 0 days.
    const diff = today.getDate() - day + (day === 0 ? -6 : 1);
    
    const start = new Date(today);
    start.setDate(diff);
    
    const formatDate = (d) => {
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    };
    
    setDates({
      start: formatDate(start),
      end: formatDate(today)
    });
  }, []);

  // Use card rates from config, fallback to defaults
  const cardRates = config?.cardRates || DEFAULT_CARD_RATES;

  const calculateData = useCallback((fichas) => {
    const collabs = {};
    const products = [];
    let gross = 0;
    let fees = 0;

    const formatShortDate = (iso) => {
      try {
        if (!iso) return '';
        const parts = String(iso).split('-');
        if (parts.length < 3) return String(iso);
        return `${parts[2]}/${parts[1]}`;
      } catch {
        return '';
      }
    };

    // Regex robusta para adiantamentos/vales
    const parseCurrency = (s) => {
      if (!s) return 0;
      const n = s.replace(/–/g, '-').replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3})/g, '').replace(',', '.');
      const v = parseFloat(n);
      return isNaN(v) ? 0 : v;
    };
    const extractAdvances = (text) => {
      if (!text) return 0;
      const t = String(text).toLowerCase();
      const kw = /\b(?:sinal|adiantamento|vale)\b/g;
      let sum = 0;
      let m;
      while ((m = kw.exec(t))) {
        const idx = m.index;
        const after = t.slice(idx + m[0].length, idx + m[0].length + 40);
        const before = t.slice(Math.max(0, idx - 40), idx);
        const findNum = (s) => {
          const matches = [...s.matchAll(/([+-]?\s*\d+(?:[.,]\d{2})?)/g)];
          if (!matches.length) return null;
          const raw = matches[0][1].replace(/\s+/g, '');
          return parseCurrency(raw);
        };
        let val = findNum(after);
        if (val === null) {
          const matches = [...before.matchAll(/([+-]?\s*\d+(?:[.,]\d{2})?)/g)];
          if (matches.length) {
            const raw = matches[matches.length - 1][1].replace(/\s+/g, '');
            val = parseCurrency(raw);
          }
        }
        if (val) sum += Math.abs(val);
      }
      return sum;
    };

    (Array.isArray(fichas) ? fichas : []).forEach(f => {
        const prof = f?.professionalName || 'Desconhecido';
        if (!collabs[prof]) {
            collabs[prof] = { name: prof, total: 0, items: [], obsList: [], advances: 0, advanceDetails: [], fichas: [] };
        }
        
        collabs[prof].fichas.push(f);

        if (f.obs) {
            const dateLabel = formatShortDate(f?.date);
            const clientLabel = f?.clientName || 'Cliente';
            collabs[prof].obsList.push(`${dateLabel ? `${dateLabel} ` : ''}(${clientLabel}): ${String(f.obs)}`);
            const advSum = extractAdvances(String(f.obs));
            if (advSum) {
                collabs[prof].advances += advSum;
                collabs[prof].advanceDetails.push({
                    date: f.date,
                    clientName: f.clientName,
                    obs: f.obs,
                    value: advSum
                });
            }
        }

        if (f.items && Array.isArray(f.items)) {
            f.items.forEach(i => {
                if (!i || typeof i !== 'object') return;
                const value = Number(i.value) || 0;
                const method = i.method || 'dinheiro';
                const fee = value * (cardRates[method] || 0);
                fees += fee;
                gross += value;

                if (i.type === 'servico' || !i.type) { // Default to service if type undefined
                    collabs[prof].total += value;
                    collabs[prof].items.push({ c: f.clientName, s: i.name, v: value, m: method, d: f.date });
                } else {
                    products.push({ p: i.name, s: prof, c: f.clientName, v: value, d: f.date });
                }
            });
        }
    });

    let paidToStaff = 0;
    Object.values(collabs).forEach(c => {
        const share = c.total * 0.30;
        const pay = c.total - share - c.advances;
        paidToStaff += pay;
    });

    const net = gross - paidToStaff - fees;
    setReport({ start: dates.start, end: dates.end, gross, fees, net, collabs, products, paidToStaff });
  }, [cardRates, dates.end, dates.start]);

  const processReport = useCallback(async () => {
    if (!user) return toast.error("Faça login.");
    if (!dates.start || !dates.end) return toast.error("Selecione as datas.");

    setLoading(true);
    try {
        const col = collection(db, `artifacts/${appId}/public/data/fichas`);
        const qStr = query(col, where('date', '>=', dates.start), where('date', '<=', dates.end));
        const qTs = query(col, where('dateTs', '>=', Timestamp.fromDate(new Date(dates.start))), where('dateTs', '<=', Timestamp.fromDate(new Date(dates.end + 'T23:59'))));

        const fichasMap = new Map();
        const snapStr = await getDocs(qStr);
        snapStr.forEach(d => fichasMap.set(d.id, { id: d.id, ...d.data() }));
        const snapTs = await getDocs(qTs);
        snapTs.forEach(d => fichasMap.set(d.id, { id: d.id, ...d.data() }));
        const fichas = Array.from(fichasMap.values());

        if (fichas.length === 0) {
            setReport(null);
            toast.info("Nenhum dado encontrado neste período.");
            setLoading(false);
            return;
        }

        calculateData(fichas);
    } catch (error) {
        console.error("Error generating report:", error);
        toast.error("Erro ao processar: " + error.message);
    } finally {
        setLoading(false);
    }
  }, [calculateData, dates.end, dates.start, user]);

  useEffect(() => {
    if (!user) return;
    if (!dates.start || !dates.end) return;

    const key = `${user.uid || ''}|${dates.start}|${dates.end}`;
    const lastKeyRef = autoProcessKeyRef;
    if (lastKeyRef.current !== key) {
      lastKeyRef.current = key;
      processReport();
    }
  }, [dates.end, dates.start, processReport, user]);

  const normalizeBackupValue = (value) => {
    if (Array.isArray(value)) {
      return value.map((item) => normalizeBackupValue(item));
    }
    if (value && typeof value === 'object') {
      if (value.toDate && typeof value.toDate === 'function' && typeof value.seconds === 'number') {
        try {
          return value.toDate().toISOString();
        } catch {
          return null;
        }
      }
      const result = {};
      Object.keys(value).forEach((key) => {
        result[key] = normalizeBackupValue(value[key]);
      });
      return result;
    }
    if (value === undefined) {
      return null;
    }
    return value;
  };

  const fetchBackupCollection = async (path) => {
    const snap = await getDocs(collection(db, path));
    const items = [];
    snap.forEach((d) => {
      const raw = d.data();
      items.push({ id: d.id, ...normalizeBackupValue(raw || {}) });
    });
    return items;
  };

  const exportMonthlyCSV = async () => {
    if (!report) return toast.error('Nada processado');
    try {
      const start = dates.start;
      const end = dates.end;
      const pathExpenses = `artifacts/${appId}/public/data/expenses`;
      const qExp = query(collection(db, pathExpenses), where('date', '>=', start), where('date', '<=', end));
      const snap = await getDocs(qExp);
      const expenseRows = [];
      snap.forEach((d) => {
        const e = d.data();
        expenseRows.push({ date: e.date, desc: e.desc, category: e.category || 'outros', type: e.type || 'out', method: '-', value: e.value });
      });

      const rows = [];
      Object.values(report.collabs).forEach((c) => {
        c.items.forEach((it) => {
          rows.push({ date: it.d, desc: `Serviço: ${it.s} (${it.c})`, category: 'Serviços', type: 'in', method: it.m, value: it.v });
        });
        if (c.advances && c.advances > 0) {
          rows.push({ date: end, desc: `Adiantamentos/Sinais - ${c.name}`, category: 'pessoal', type: 'out', method: '-', value: c.advances });
        }
        const share = c.total * 0.30;
        const pay = c.total - share - c.advances;
        if (pay > 0) {
          rows.push({ date: end, desc: `Pgto Profissional - ${c.name}`, category: 'pessoal', type: 'out', method: '-', value: pay });
        }
      });

      report.products.forEach((p) => {
        rows.push({ date: p.d, desc: `Venda: ${p.p} (${p.c})`, category: 'Vendas', type: 'in', method: '-', value: p.v });
      });

      const all = [...rows, ...expenseRows];
      all.sort((a, b) => new Date(a.date) - new Date(b.date));

      const header = ['data', 'descricao', 'categoria', 'tipo', 'metodo', 'valor'];
      const csvBody = all.map(r => [r.date, r.desc, r.category, r.type, r.method, r.value].map((x) => {
        const s = String(x ?? '');
        return s.includes(',') ? `"${s.replace(/"/g, '""')}"` : s;
      }).join(',')).join('\n');
      const csv = header.join(',') + '\n' + csvBody;

      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `livro_caixa_${start}_a_${end}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('CSV gerado');
    } catch (e) {
      console.error(e);
      toast.error('Falha ao gerar CSV');
    }
  };

  const handleFullBackup = async () => {
    if (!user) {
      toast.error('Faça login.');
      return;
    }
    if (!isAdmin) {
      toast.error('Apenas administradores podem gerar backup.');
      return;
    }
    if (backupLoading) {
      return;
    }
    setBackupLoading(true);
    try {
      const basePath = `artifacts/${appId}/public/data`;
      const [
        clientes,
        agenda,
        fichas,
        expenses,
        estoque,
        fechamentosSemanais,
        fechamentosMensais,
      ] = await Promise.all([
        fetchBackupCollection(`${basePath}/clientes`),
        fetchBackupCollection(`${basePath}/agenda`),
        fetchBackupCollection(`${basePath}/fichas`),
        fetchBackupCollection(`${basePath}/expenses`),
        fetchBackupCollection(`${basePath}/estoque`),
        fetchBackupCollection(`${basePath}/fechamentos_semanais`),
        fetchBackupCollection(`${basePath}/fechamentos_mensais`),
      ]);

      const payload = {
        version: 1,
        appId: appId || null,
        exportedAt: new Date().toISOString(),
        collections: {
          clientes,
          agenda,
          fichas,
          expenses,
          estoque,
          fechamentosSemanais,
          fechamentosMensais,
        },
      };

      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup_salao_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('Backup exportado com sucesso.');
    } catch (error) {
      console.error('Error generating backup:', error);
      toast.error('Erro ao gerar backup. Tente novamente.');
    } finally {
      setBackupLoading(false);
    }
  };

  const exportMonthlyPDF = () => {
    if (!report) return toast.error('Nada processado');
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text('Relatório Contábil Mensal', 10, 20);
    doc.setFontSize(11);
    doc.text(`Período: ${report.start.split('-').reverse().join('/')} a ${report.end.split('-').reverse().join('/')}`, 10, 28);
    doc.line(10, 32, 200, 32);

    const methodTotals = {};
    Object.values(report.collabs).forEach(c => {
      c.items.forEach(it => {
        methodTotals[it.m] = (methodTotals[it.m] || 0) + it.v;
      });
    });

    let y = 40;
    doc.setFontSize(12);
    doc.text('Resumo', 10, y); y += 6;
    doc.setFontSize(10);
    doc.text(`Bruto: R$ ${report.gross.toFixed(2)}`, 10, y); y += 5;
    doc.text(`Taxas cartão (est.): - R$ ${report.fees.toFixed(2)}`, 10, y); y += 5;
    doc.text(`Pagamentos profissionais: - R$ ${report.paidToStaff.toFixed(2)}`, 10, y); y += 5;
    doc.text(`Líquido salão: R$ ${report.net.toFixed(2)}`, 10, y); y += 8;

    doc.text('Por método de pagamento', 10, y); y += 6;
    Object.entries(methodTotals).forEach(([m, v]) => { doc.text(`${m}: R$ ${v.toFixed(2)}`, 10, y); y += 5; });
    y += 4;
    doc.line(10, y, 200, y); y += 8;

    doc.setFontSize(12);
    doc.text('Por profissional', 10, y); y += 6;
    doc.setFontSize(10);
    Object.values(report.collabs).forEach(c => {
      const share = c.total * 0.30;
      const pay = c.total - share - c.advances;
      if (y > 280) { doc.addPage(); y = 20; }
      doc.text(`${c.name}`, 10, y);
      doc.text(`Bruto: R$ ${c.total.toFixed(2)} | Retenção: R$ ${share.toFixed(2)} | Vales: R$ ${c.advances.toFixed(2)} | Líquido: R$ ${pay.toFixed(2)}`, 10, y+5);
      y += 10;
    });

    doc.save(`resumo_mensal_${report.start}_a_${report.end}.pdf`);
    toast.success('PDF gerado');
  };

  const openReceiptModal = (collabName) => {
      setSelectedCollab(collabName);
      setReciboOptions({ adjustment: '', reason: '', addToCashFlow: false });
      setModalOpen(true);
  };

  const handleFileAndGenerate = (e) => {
    const file = e.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onloadend = () => {
            generateFinalPDF(reader.result);
        };
        reader.readAsDataURL(file);
    }
  };

  const generateFinalPDF = async (receiptImg = null) => {
    if (!report || !selectedCollab) return;
    const cData = report.collabs[selectedCollab];
    if (!cData) return;

    const advanceDetails = cData.advanceDetails || [];

    // Calculate Values
    const share = cData.total * 0.30;
    const vales = cData.advances;
    const adjustment = parseFloat(reciboOptions.adjustment) || 0;
    const finalPay = cData.total - share - vales + adjustment;

    // Cash Flow Entry
    if (reciboOptions.addToCashFlow) {
        try {
             await addDoc(collection(db, `artifacts/${appId}/public/data/expenses`), {
                date: new Date().toISOString().split('T')[0],
                desc: `Pagamento Fechamento - ${selectedCollab}`,
                category: 'pessoal',
                type: 'out',
                value: finalPay,
                createdBy: user.uid,
                createdAt: Timestamp.now()
             });
             toast.success("Lançado no Fluxo de Caixa!");
        } catch (error) {
            console.error("Error adding to cash flow:", error);
            toast.error("Erro ao lançar no caixa.");
        }
    }

    const doc = new jsPDF();
    doc.setFontSize(18);
    // Add Logo if available
    // Note: In client-side jsPDF, adding image requires Base64. 
    // Since logo.png is static, we'd need to fetch and convert it, which is complex here.
    // For now, text only.
    doc.text("Espaço Fran Kokott", 10, 20);
    doc.setFontSize(12);
    doc.text(`Recibo de Pagamento - ${selectedCollab}`, 10, 30);
    doc.text(`Período: ${report.start.split('-').reverse().join('/')} a ${report.end.split('-').reverse().join('/')}`, 10, 36);
    doc.line(10, 40, 200, 40);

    let y = 50;
    doc.setFontSize(11);
    doc.text(`Total Bruto de Serviços:`, 10, y);
    doc.text(`R$ ${cData.total.toFixed(2)}`, 150, y, { align: 'right' });
    y += 8;

    doc.text(`Retenção Salão (30%):`, 10, y);
    doc.setTextColor(200, 0, 0);
    doc.text(`- R$ ${(cData.total * 0.3).toFixed(2)}`, 150, y, { align: 'right' });
    doc.setTextColor(0, 0, 0);
    y += 8;

    if (cData.advances > 0) {
        doc.text(`Adiantamentos/Vales:`, 10, y);
        doc.setTextColor(200, 0, 0);
        doc.text(`- R$ ${cData.advances.toFixed(2)}`, 150, y, { align: 'right' });
        doc.setTextColor(0, 0, 0);
        y += 8;
    }

    if (adjustment !== 0) {
        doc.text(`Ajuste Manual${reciboOptions.reason ? ` (${reciboOptions.reason})` : ''}:`, 10, y);
        if (adjustment < 0) doc.setTextColor(200, 0, 0);
        else doc.setTextColor(0, 100, 0);
        doc.text(`${adjustment < 0 ? '-' : '+'} R$ ${Math.abs(adjustment).toFixed(2)}`, 150, y, { align: 'right' });
        doc.setTextColor(0, 0, 0);
        y += 8;
    }

    doc.line(10, y, 160, y);
    y += 8;

    doc.setFontSize(14);
    doc.setFont(undefined, 'bold');
    doc.text(`Líquido a Receber:`, 10, y);
    doc.text(`R$ ${finalPay.toFixed(2)}`, 150, y, { align: 'right' });

    y += 14;

    if (advanceDetails.length > 0) {
        const formatDateShort = (d) => {
            if (!d || typeof d !== 'string') return '';
            const parts = d.split('-');
            if (parts.length !== 3) return d;
            return `${parts[2]}/${parts[1]}`;
        };

        doc.setFontSize(12);
        doc.setFont(undefined, 'bold');
        doc.text('Detalhamento de Adiantamentos / Sinais', 10, y);
        y += 6;

        doc.setFontSize(9);
        doc.setFont(undefined, 'normal');
        doc.text('Data', 10, y);
        doc.text('Cliente', 30, y);
        doc.text('Descrição', 80, y);
        doc.text('Valor', 150, y, { align: 'right' });
        y += 5;

        const lineHeight = 4.5;

        advanceDetails.forEach(det => {
            const dateStr = formatDateShort(det.date);
            const client = det.clientName || '';
            const obsText = det.obs || '';
            const valueStr = `R$ ${det.value.toFixed(2)}`;

            const descriptionLines = doc.splitTextToSize(obsText, 60);
            const blockHeight = Math.max(1, descriptionLines.length) * lineHeight;

            if (y + blockHeight > 280) {
                doc.addPage();
                y = 20;
            }

            doc.text(dateStr, 10, y);
            doc.text(client, 30, y);
            doc.text(descriptionLines, 80, y);
            doc.text(valueStr, 150, y, { align: 'right' });

            y += blockHeight + 1.5;
        });

        y += 8;
    }

    doc.setFontSize(10);
    doc.setFont(undefined, 'normal');
    doc.text("Detalhamento dos Serviços:", 10, y);
    y += 6;

    cData.items.forEach(item => {
        if (y > 280) { doc.addPage(); y = 20; }
        doc.text(`${item.c} - ${item.s}`, 10, y);
        doc.text(`R$ ${item.v.toFixed(2)} (${item.m})`, 150, y, { align: 'right' });
        y += 6;
    });

    if (receiptImg) {
        doc.addPage();
        doc.setFontSize(14);
        doc.setFont(undefined, 'bold');
        doc.text("Comprovante Pix Anexado", 10, 20);
        
        try {
            const pdfWidth = doc.internal.pageSize.getWidth();
            const pdfHeight = doc.internal.pageSize.getHeight();
            const margin = 10;
            const maxWidth = pdfWidth - (margin * 2);
            const maxHeight = pdfHeight - 40;

            const imgProps = doc.getImageProperties(receiptImg);
            const ratio = imgProps.width / imgProps.height;
            
            let w = maxWidth;
            let h = w / ratio;
            
            if (h > maxHeight) {
                h = maxHeight;
                w = h * ratio;
            }
            
            doc.addImage(receiptImg, 'JPEG', margin, 30, w, h);
        } catch (e) {
            console.error("Error adding image to PDF", e);
            doc.text("Erro ao anexar imagem do comprovante.", 10, 40);
        }
    }

    doc.save(`recibo_${selectedCollab}_${report.end}.pdf`);
    setModalOpen(false);
  };

  const saveToCloud = async () => {
    if (!report) return;
    setSaving(true);
    try {
        const path = `artifacts/${appId}/public/data/fechamentos_semanais`;
        const docId = `${report.end}_sem`;
        const name = `Fechamento_${report.start}_a_${report.end}`;
        await setDoc(doc(db, path, docId), { ...report, name, updatedAt: Timestamp.now() });
        toast.success("Fechamento salvo na nuvem com sucesso!");
    } catch (error) {
        console.error("Error saving closing:", error);
        toast.error("Erro ao salvar: " + error.message);
    } finally {
        setSaving(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    setCloudLoading(true);
    const path = `artifacts/${appId}/public/data/fechamentos_semanais`;
    const unsub = onSnapshot(collection(db, path), (snap) => {
      const items = [];
      snap.forEach((d) => items.push({ id: d.id, ...d.data() }));
      items.sort((a, b) => {
        const ad = new Date(a.end || a.updatedAt?.toDate?.() || 0);
        const bd = new Date(b.end || b.updatedAt?.toDate?.() || 0);
        return bd - ad;
      });
      setCloudItems(items);
      setCloudLoading(false);
    }, () => setCloudLoading(false));
    return () => unsub();
  }, [user]);

  const [monthlyItems, setMonthlyItems] = useState([]);
  const [monthlyLoading, setMonthlyLoading] = useState(false);
  useEffect(() => {
    if (!user) return;
    setMonthlyLoading(true);
    const path = `artifacts/${appId}/public/data/fechamentos_mensais`;
    const unsub = onSnapshot(collection(db, path), (snap) => {
      const items = [];
      snap.forEach((d) => items.push({ id: d.id, ...d.data() }));
      items.sort((a, b) => (b.end || b.updatedAt?.toDate?.() || 0) - (a.end || a.updatedAt?.toDate?.() || 0));
      setMonthlyItems(items);
      setMonthlyLoading(false);
    }, () => setMonthlyLoading(false));
    return () => unsub();
  }, [user]);

  const filteredCloudItems = cloudItems.filter((it) => {
    const q = cloudSearch.trim().toLowerCase();
    if (!q) return true;
    const name = (it.name || '').toLowerCase();
    const range = `${it.start || ''}_${it.end || ''}`.toLowerCase();
    return name.includes(q) || range.includes(q);
  });

  const loadFromCloud = (item) => {
    if (!item) return;
    const r = { ...item };
    delete r.id;
    delete r.updatedAt;
    delete r.name;
    setReport(r);
    toast.success('Fechamento carregado da nuvem!');
  };

  const deleteFromCloud = async (id) => {
    const confirmWord = prompt('Digite EXCLUIR para confirmar');
    if (confirmWord !== 'EXCLUIR') return;
    try {
      const path = `artifacts/${appId}/public/data/fechamentos_semanais`;
      await deleteDoc(doc(db, path, id));
      toast.success('Item excluído da nuvem.');
    } catch (e) {
      toast.error('Erro ao excluir da nuvem');
    }
  };

  const handleDownload = () => {
    if (!report) return toast.error('Nada para baixar');
    const payload = downloadIncludeMeta ? { ...report } : (() => {
      const { start, end, gross, fees, net, collabs, products, paidToStaff } = report;
      return { start, end, gross, fees, net, collabs, products, paidToStaff };
    })();
    const json = downloadCompact ? JSON.stringify(payload) : JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Fechamento_${report.start}_a_${report.end}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setDownloadModalOpen(false);
  };

  const handleUploadFile = (file) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const obj = JSON.parse(reader.result);
        setJsonPreview(obj);
        toast.success('Arquivo carregado, pronto para validar.');
      } catch (e) {
        toast.error('JSON inválido');
      }
    };
    reader.readAsText(file);
  };

  const validateJsonPreview = () => {
    if (!jsonPreview) return toast.error('Nenhum JSON carregado');
    const ok = ['start','end','gross','fees','net','collabs'].every(k => k in jsonPreview);
    if (ok) toast.success('JSON válido');
    else toast.error('Schema incompleto');
  };

  const importJsonPreview = () => {
    if (!jsonPreview) return;
    setReport(jsonPreview);
    setUploadModalOpen(false);
    toast.success('Fechamento importado do arquivo.');
  };

  const backfillDateTs = useCallback(async (skipConfirm = false) => {
    if (backfillRunning) return;
    if (!skipConfirm) {
      const ok = confirm('Corrigir datas antigas? Isso adiciona Timestamp nas fichas sem alterar valores.');
      if (!ok) return;
    }
    try {
      setBackfillRunning(true);
      setBackfillCount(0);
      const col = collection(db, `artifacts/${appId}/public/data/fichas`);
      const snap = await getDocs(col);
      let count = 0;
      for (const d of snap.docs) {
        const data = d.data();
        const hasTs = !!data.dateTs;
        const dateStr = data.date;
        let targetTs = null;
        if (!hasTs) {
          if (dateStr) {
            const [y, m, da] = String(dateStr).split('-').map(Number);
            targetTs = Timestamp.fromDate(new Date(y || 0, (m || 1) - 1, da || 1));
          } else if (data.createdAt?.toDate) {
            targetTs = data.createdAt;
          }
          if (targetTs) {
            await updateDoc(doc(db, `artifacts/${appId}/public/data/fichas`, d.id), { dateTs: targetTs });
            count += 1;
            setBackfillCount(count);
          }
        }
      }
      toast.success(`Datas corrigidas: ${count}`);
      try { if (typeof window !== 'undefined') localStorage.setItem(`backfill_done_${appId}`, 'true'); } catch {}
    } catch (e) {
      toast.error('Falha ao corrigir datas');
    } finally {
      setBackfillRunning(false);
    }
  }, [backfillRunning]);

  useEffect(() => {
    if (!user || !isAdmin) return;
    try {
      if (typeof window !== 'undefined') {
        const key = `backfill_done_${appId}`;
        const done = localStorage.getItem(key);
        if (!done) backfillDateTs(true);
      }
    } catch {}
  }, [user, isAdmin, backfillDateTs]);

  // Edit Handlers
  const openEditList = (collabName) => {
    if (!report || !report.collabs[collabName]) return;
    setSelectedCollab(collabName);
    setCollabFichas(report.collabs[collabName].fichas);
    setEditListModalOpen(true);
  };

  const handleDeleteFicha = async (id) => {
      if (!confirm("Tem certeza que deseja excluir esta ficha?")) return;
      try {
          await deleteDoc(doc(db, `artifacts/${appId}/public/data/fichas`, id));
          toast.success("Ficha excluída.");
          
          // Update local state to reflect change immediately in modal
          setCollabFichas(prev => prev.filter(f => f.id !== id));
          
          // Refresh main report
          processReport(); 
      } catch (error) {
          console.error("Error deleting ficha:", error);
          toast.error("Erro ao excluir ficha.");
      }
  };

  const handleUpdateFicha = async (updatedFicha) => {
      try {
          const { id, ...data } = updatedFicha;
          await updateDoc(doc(db, `artifacts/${appId}/public/data/fichas`, id), {
              ...data,
              updatedAt: Timestamp.now()
          });
          toast.success("Ficha atualizada!");
          setEditingFicha(null);
          
          // Refresh list and report
          setCollabFichas(prev => prev.map(f => f.id === id ? updatedFicha : f));
          processReport();
      } catch (error) {
          console.error("Error updating ficha:", error);
          toast.error("Erro ao atualizar ficha.");
      }
  };

  return (
    <div className="space-y-6">
       <div className="card border-t-4 border-green-500 p-6">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
             <div>
                <h2 className="text-lg font-bold text-gray-800 flex items-center">
                  Fechamento Financeiro
                  <span className="ml-2 px-2 py-0.5 rounded text-[10px] bg-red-100 text-red-600 uppercase tracking-wider font-bold">Admin</span>
                </h2>
                <p className="text-sm text-gray-700 mt-1">Busca dados de TODOS os usuários.</p>
             </div>
          </div>
          
          <div className="bg-gray-50 p-4 sm:p-6 rounded-xl border border-gray-200">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                <div>
                   <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-2">Início</label>
                   <input 
                     type="date" 
                     className="input-field bg-white" 
                     value={dates.start}
                     onChange={e => setDates({...dates, start: e.target.value})}
                   />
                </div>
                <div>
                   <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-2">Fim</label>
                   <input 
                     type="date" 
                     className="input-field bg-white" 
                     value={dates.end}
                     onChange={e => setDates({...dates, end: e.target.value})}
                   />
                </div>
                <div className="flex flex-wrap items-stretch gap-2 col-span-1 md:col-span-2 lg:col-span-4 overflow-x-auto p-1">
                  <button 
                    onClick={processReport}
                    disabled={loading}
                    className="btn bg-green-600 text-white hover:bg-green-700 whitespace-nowrap px-3 h-[46px] shadow-sm text-xs sm:text-sm"
                  >
                     {loading ? 'Processando...' : 'Processar'}
                  </button>
                  {report && (
                    <>
                      <button 
                         onClick={saveToCloud}
                         disabled={saving}
                        className="btn btn-primary whitespace-nowrap px-3 h-[46px] shadow-sm text-xs sm:text-sm flex items-center justify-center gap-2"
                      >
                         <Cloud className="w-4 h-4" /> {saving ? 'Salvando...' : 'Salvar Nuvem'}
                      </button>
                      <button
                         onClick={() => setDownloadModalOpen(true)}
                         className="btn bg-gray-800 text-white whitespace-nowrap px-3 h-[46px] shadow-sm text-xs sm:text-sm flex items-center gap-2"
                       >
                         <FileDown className="w-4 h-4" /> Baixar JSON
                       </button>
                      <button
                         onClick={exportMonthlyCSV}
                         className="btn bg-emerald-600 text-white whitespace-nowrap px-3 h-[46px] shadow-sm text-xs sm:text-sm flex items-center gap-2"
                       >
                         <FileSpreadsheet className="w-4 h-4" /> Exportar CSV
                       </button>
                      <button
                         onClick={exportMonthlyPDF}
                         className="btn bg-purple-600 text-white whitespace-nowrap px-3 h-[46px] shadow-sm text-xs sm:text-sm flex items-center gap-2"
                       >
                         <FileText className="w-4 h-4" /> Exportar PDF
                       </button>
                      <button
                        onClick={handleFullBackup}
                        disabled={backupLoading}
                        className="btn bg-red-600 text-white whitespace-nowrap px-3 h-[46px] shadow-sm text-xs sm:text-sm flex items-center gap-2"
                      >
                        <Download className="w-4 h-4" /> {backupLoading ? 'Gerando backup...' : 'Backup Completo'}
                      </button>
                      <button
                        onClick={backfillDateTs}
                        disabled={backfillRunning}
                        className="btn bg-amber-600 text-white whitespace-nowrap px-3 h-[46px] shadow-sm text-xs sm:text-sm"
                      >
                        {backfillRunning ? `Corrigindo (${backfillCount})` : 'Corrigir Datas'}
                      </button>
                      <button
                         onClick={async () => {
                           try {
                             if (!report) return;
                             const path = `artifacts/${appId}/public/data/fechamentos_mensais`;
                             const id = `${report.start}_${report.end}`;
                             const name = `Fechamento Mensal ${report.start} a ${report.end}`;
                             await setDoc(doc(db, path, id), { ...report, name, updatedAt: Timestamp.now() });
                             toast.success('Salvo em Fechamentos Mensais');
                           } catch (e) {
                             toast.error('Falha ao salvar mensal');
                           }
                         }}
                         className="btn bg-indigo-700 text-white whitespace-nowrap px-3 h-[46px] shadow-sm text-xs sm:text-sm"
                       >
                         Salvar Mensal
                       </button>
                    </>
                  )}
                  <button
                     onClick={() => setUploadModalOpen(true)}
                     className="btn bg-indigo-600 text-white whitespace-nowrap px-3 h-[46px] shadow-sm text-xs sm:text-sm"
                  >
                    Carregar JSON
                  </button>
                </div>
            </div>
          </div>
      </div>

       {!report && !loading && (
	       <div className="text-center py-16">
	          <div className="bg-gray-100 rounded-full w-20 h-20 flex items-center justify-center mx-auto mb-4">
	             <Download className="w-10 h-10 text-gray-500" />
	          </div>
	          <h3 className="text-lg font-medium text-gray-900">Nenhum dado processado</h3>
	          <p className="text-gray-600 mt-1">Selecione as datas para buscar fichas de toda a equipe.</p>
	       </div>
	   )}

       {report && (
        <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-6">
            {/* Summary Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
	            <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100">
	                <span className="text-xs text-gray-700 uppercase font-bold">Faturamento Bruto</span>
	                <div className="text-2xl font-bold text-gray-800 mt-1">R$ {report.gross.toFixed(2)}</div>
	            </div>
	            <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100">
	                <span className="text-xs text-gray-700 uppercase font-bold">Taxas Cartão (Estimado)</span>
	                <div className="text-2xl font-bold text-red-500 mt-1">- R$ {report.fees.toFixed(2)}</div>
	            </div>
	            <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100">
	                <span className="text-xs text-gray-700 uppercase font-bold">Líquido Salão</span>
	                <div className="text-2xl font-bold text-green-600 mt-1">R$ {report.net.toFixed(2)}</div>
                <p className="text-xs text-gray-600 mt-1">Após pgto profissionais e taxas</p>
	            </div>
	        </div>

            {/* Collaborators List */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {Object.values(report.collabs).map(c => {
                    const share = c.total * 0.30;
                    const pay = c.total - share - c.advances;
                    
                    return (
	                        <div key={c.name} className="bg-white border border-gray-100 rounded-xl p-6 shadow-sm relative">
	                            <div className="flex justify-between items-start mb-4 border-b pb-4">
	                                <div>
	                                    <h4 className="font-bold text-lg text-gray-800">{c.name}</h4>
	                                    <span className="text-xs bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded">{c.items.length} serviços</span>
	                                </div>
	                                <div className="text-right">
	                                    <span className="text-xs font-semibold text-gray-700 uppercase">A Pagar</span>
	                                    <div className="font-bold text-2xl text-green-600">R$ {pay.toFixed(2)}</div>
	                                </div>
	                            </div>
                            
	                            <div className="grid grid-cols-2 gap-4 text-sm mb-4 bg-gray-50 p-3 rounded-lg">
	                                <div><span className="text-xs text-gray-700 uppercase block">Bruto</span><span className="font-bold text-gray-800">R$ {c.total.toFixed(2)}</span></div>
	                                <div><span className="text-xs text-gray-700 uppercase block">Retenção (30%)</span><span className="font-bold text-red-500">- R$ {share.toFixed(2)}</span></div>
	                            </div>

                            {c.advances > 0 && (
                                <div className="text-red-600 font-bold text-sm mb-2">
                                    (-) Adiantamentos/Sinais: R$ {c.advances.toFixed(2)}
                                </div>
                            )}

                            {c.obsList.length > 0 && (
                                <div className="mt-3 bg-amber-50 p-2 rounded text-[10px] text-amber-800 border border-amber-100 mb-4">
                                    <strong>Obs Fichas:</strong>
                                    <ul className="list-disc pl-3 mt-1">
                                        {c.obsList.map((obs, i) => <li key={i}>{obs}</li>)}
                                    </ul>
                                </div>
                            )}

	                            <div className="flex justify-between items-center mt-4 pt-4 border-t border-gray-100">
	                                <details className="group">
	                                    <summary className="text-xs font-bold text-indigo-500 cursor-pointer list-none flex items-center gap-1">
	                                        Ver Detalhes
	                                    </summary>
	                                    <ul className="mt-2 text-xs text-gray-700 space-y-1 max-h-40 overflow-y-auto bg-gray-50 p-2 rounded">
                                        {c.items.map((i, idx) => (
                                            <li key={idx} className="flex justify-between">
                                                <span>{i.c} - {i.s}</span>
                                                <span className="font-mono">R$ {i.v.toFixed(0)} ({i.m})</span>
                                            </li>
                                        ))}
                                    </ul>
                                </details>
                                <button 
                                        onClick={() => openEditList(c.name)}
                                        className="text-xs bg-indigo-600 text-white px-3 py-2 rounded hover:bg-indigo-700 flex items-center gap-2"
                                    >
                                        <Edit className="w-3 h-3" /> Editar
                                    </button>
                                    <button 
                                        onClick={() => openReceiptModal(c.name)}
                                        className="text-xs bg-gray-800 text-white px-3 py-2 rounded hover:bg-gray-700 flex items-center gap-2"
                                    >
                                        <FileText className="w-3 h-3" /> PDF Recibo
                                    </button>
                                </div>
                        </div>
                    );
                })}
            </div>
            
            {report.products.length > 0 && (
                <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
                    <h3 className="font-bold text-gray-800 mb-4">Vendas de Produtos</h3>
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left">
                            <thead className="bg-gray-50 text-gray-600 uppercase font-semibold text-xs">
                                <tr>
                                    <th className="p-3">Produto</th>
                                    <th className="p-3">Profissional</th>
                                    <th className="p-3">Cliente</th>
                                    <th className="p-3 text-right">Valor</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {report.products.map((p, i) => (
	                                    <tr key={i}>
	                                        <td className="p-3 font-medium">{p.p}</td>
	                                        <td className="p-3 text-gray-700">{p.s}</td>
	                                        <td className="p-3 text-gray-700">{p.c}</td>
	                                        <td className="p-3 text-right font-mono">R$ {p.v.toFixed(2)}</td>
	                                    </tr>
                                ))}
                                <tr className="bg-gray-50 font-bold">
                                    <td colSpan="3" className="p-3 text-right">Total Produtos:</td>
                                    <td className="p-3 text-right">R$ {report.products.reduce((a,b) => a + b.v, 0).toFixed(2)}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
              <div
                className={`flex justify-between items-center ${isCloudCollapsed ? '' : 'mb-4'} cursor-pointer select-none`}
                role="button"
                tabIndex={0}
                aria-expanded={!isCloudCollapsed}
                aria-controls="cloud-section"
                onClick={() => setIsCloudCollapsed((v) => !v)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setIsCloudCollapsed((v) => !v);
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ChevronDown className={`w-4 h-4 text-gray-700 shrink-0 transition-transform ${isCloudCollapsed ? '' : 'rotate-180'}`} />
                  <h3 className="font-bold text-gray-800 truncate">Arquivos na Nuvem</h3>
                </div>
                <div className="flex items-center gap-2">
                  {!isCloudCollapsed && (
                    <input
                      type="text"
                      value={cloudSearch}
                      onChange={(e) => setCloudSearch(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                      className="input-field text-sm"
                      placeholder="Pesquisar por nome ou período"
                    />
                  )}
                  <span className="text-xs text-gray-700">{filteredCloudItems.length} itens</span>
                </div>
              </div>
	            {!isCloudCollapsed && (
                <div id="cloud-section">
	                {cloudLoading ? (
	                  <div className="p-6 text-center text-gray-700">Carregando...</div>
	                ) : filteredCloudItems.length === 0 ? (
	                  <div className="p-6 text-center text-gray-700">Nenhum arquivo na nuvem.</div>
	                ) : (
	                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
	                    {filteredCloudItems.map((it) => (
	                      <div key={it.id} className="border border-gray-100 rounded-lg p-4 bg-gray-50">
	                        <div className="flex justify-between items-start mb-2">
	                          <div>
	                            <div className="font-bold text-gray-800 text-sm">{it.name || `Fechamento ${it.start} a ${it.end}`}</div>
	                            <div className="text-xs text-gray-700">Atualizado: {it.updatedAt?.toDate ? it.updatedAt.toDate().toLocaleString('pt-BR') : '-'}</div>
	                          </div>
	                          <div className="flex gap-2">
	                            <button onClick={() => loadFromCloud(it)} className="text-xs bg-green-600 text-white px-3 py-1 rounded">Carregar</button>
	                            <button onClick={() => deleteFromCloud(it.id)} className="text-xs bg-red-600 text-white px-3 py-1 rounded">Excluir</button>
	                          </div>
	                        </div>
	                        <div className="grid grid-cols-3 gap-2 text-xs">
	                          <div><span className="text-gray-700">Período</span><div className="font-mono text-gray-800">{it.start} → {it.end}</div></div>
	                          <div><span className="text-gray-700">Bruto</span><div className="font-mono text-gray-800">R$ {(it.gross||0).toFixed?.(2) || (it.gross? it.gross : 0)}</div></div>
	                          <div><span className="text-gray-700">Líquido</span><div className="font-mono text-gray-800">R$ {(it.net||0).toFixed?.(2) || (it.net? it.net : 0)}</div></div>
	                        </div>
	                      </div>
	                    ))}
	                  </div>
	                )}
                </div>
              )}
            </div>

            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
              <div
                className={`flex justify-between items-center ${isMonthlyCollapsed ? '' : 'mb-4'} cursor-pointer select-none`}
                role="button"
                tabIndex={0}
                aria-expanded={!isMonthlyCollapsed}
                aria-controls="monthly-section"
                onClick={() => setIsMonthlyCollapsed((v) => !v)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setIsMonthlyCollapsed((v) => !v);
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ChevronDown className={`w-4 h-4 text-gray-700 shrink-0 transition-transform ${isMonthlyCollapsed ? '' : 'rotate-180'}`} />
                  <h3 className="font-bold text-gray-800 truncate">Fechamentos Mensais</h3>
                </div>
	              <span className="text-xs text-gray-700">{monthlyItems.length} itens</span>
              </div>
	            {!isMonthlyCollapsed && (
                <div id="monthly-section">
	                {monthlyLoading ? (
	                  <div className="p-6 text-center text-gray-700">Carregando...</div>
	                ) : monthlyItems.length === 0 ? (
	                  <div className="p-6 text-center text-gray-700">Nenhum fechamento mensal salvo.</div>
	                ) : (
	                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
	                    {monthlyItems.map((it) => (
	                      <div key={it.id} className="border border-gray-100 rounded-lg p-4 bg-gray-50">
	                        <div className="flex justify-between items-start mb-2">
	                          <div>
	                            <div className="font-bold text-gray-800 text-sm">{it.name || `Mensal ${it.start} a ${it.end}`}</div>
	                            <div className="text-xs text-gray-700">Atualizado: {it.updatedAt?.toDate ? it.updatedAt.toDate().toLocaleString('pt-BR') : '-'}</div>
	                          </div>
	                          <div className="flex gap-2">
	                            <button onClick={() => loadFromCloud(it)} className="text-xs bg-green-600 text-white px-3 py-1 rounded">Carregar</button>
	                            <button onClick={() => deleteFromCloud(it.id)} className="text-xs bg-red-600 text-white px-3 py-1 rounded">Excluir</button>
	                          </div>
	                        </div>
	                        <div className="grid grid-cols-3 gap-2 text-xs">
	                          <div><span className="text-gray-700">Período</span><div className="font-mono text-gray-800">{it.start} → {it.end}</div></div>
	                          <div><span className="text-gray-700">Bruto</span><div className="font-mono text-gray-800">R$ {(it.gross||0).toFixed?.(2) || (it.gross? it.gross : 0)}</div></div>
	                          <div><span className="text-gray-700">Líquido</span><div className="font-mono text-gray-800">R$ {(it.net||0).toFixed?.(2) || (it.net? it.net : 0)}</div></div>
	                        </div>
	                      </div>
	                    ))}
	                  </div>
	                )}
                </div>
              )}
            </div>
        </div>
      )}

      {/* Modal Receipt */}
      {modalOpen && selectedCollab && report && report.collabs[selectedCollab] && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
              <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6 animate-in fade-in zoom-in duration-200 max-h-[90vh] overflow-y-auto">
                  <div className="flex justify-between items-center mb-6">
                      <h3 className="text-lg font-bold text-gray-800">Gerar PDF Individual</h3>
                      <button onClick={() => setModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                          <X className="w-5 h-5" />
                      </button>
                  </div>
                  
                  {(() => {
                      const cData = report.collabs[selectedCollab];
                      const share = cData.total * 0.30;
                      const vales = cData.advances;
                      const adj = parseFloat(reciboOptions.adjustment) || 0;
                      const finalPay = cData.total - share - vales + adj;

                      return (
                          <div className="space-y-4">
                              <div className="bg-yellow-50 p-4 rounded-lg border border-yellow-100">
                                  <h4 className="font-bold text-yellow-800 mb-2 text-sm">Confirme os valores antes de gerar:</h4>
                                  <div className="space-y-1 text-sm">
                                      <div className="flex justify-between">
                                          <span className="text-yellow-700">Total Serviços:</span>
                                          <span className="font-bold text-yellow-900">R$ {cData.total.toFixed(2)}</span>
                                      </div>
                                      <div className="flex justify-between">
                                          <span className="text-yellow-700">Retenção (30%):</span>
                                          <span className="font-bold text-red-600">- R$ {share.toFixed(2)}</span>
                                      </div>
                                      <div className="flex justify-between">
                                          <span className="text-yellow-700">Sinais/Vales:</span>
                                          <span className="font-bold text-red-600">- R$ {vales.toFixed(2)}</span>
                                      </div>
                                      <div className="border-t border-yellow-200 pt-2 mt-2 flex justify-between items-center">
                                          <span className="text-yellow-800 font-bold text-lg">A Pagar:</span>
                                          <span className="font-bold text-green-700 text-xl">R$ {finalPay.toFixed(2)}</span>
                                      </div>
                                  </div>
                              </div>

                              <div>
                                  <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">Ajuste Manual (Opcional)</label>
                                  <div className="flex gap-2 mb-2">
                                      <input 
                                          type="number" 
                                          step="0.01"
                                          className="input-field" 
                                          placeholder="Ex: -50.00 ou 20.00"
                                          value={reciboOptions.adjustment}
                                          onChange={e => setReciboOptions({...reciboOptions, adjustment: e.target.value})}
                                      />
                                      <button className="btn bg-gray-200 text-gray-700 px-4 text-sm font-bold opacity-50 cursor-not-allowed">Aplicar</button>
                                  </div>
                                  <input 
                                      type="text" 
                                      className="input-field" 
                                      placeholder="Motivo do ajuste (Ex: Vale transporte)"
                                      value={reciboOptions.reason}
                                      onChange={e => setReciboOptions({...reciboOptions, reason: e.target.value})}
                                  />
                                  <p className="text-[10px] text-gray-600 mt-1">Use valores negativos (-) para descontos extras.</p>
                              </div>

                              <div className="bg-gray-50 p-3 rounded-lg border border-gray-100 flex items-center gap-3">
                                  <input 
                                      type="checkbox" 
                                      id="cashflow"
                                      className="w-5 h-5 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                                      checked={reciboOptions.addToCashFlow}
                                      onChange={e => setReciboOptions({...reciboOptions, addToCashFlow: e.target.checked})}
                                  />
                                  <label htmlFor="cashflow" className="text-sm font-medium text-gray-700 cursor-pointer select-none">
                                      Lançar saída no Fluxo de Caixa
                                  </label>
                              </div>

                              <div>
                                  <p className="text-sm font-medium text-gray-700 mb-3">
                                      Deseja anexar o comprovante de pagamento ao PDF da <span className="font-bold">{selectedCollab}</span>?
                                  </p>
                                  
                                  <div className="space-y-3">
                                      <label className="btn w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 rounded-lg shadow-sm flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-95">
                                          <Upload className="w-5 h-5" />
                                          Sim, anexar (Abrir Arquivos)
                                          <input 
                                              type="file" 
                                              accept="image/*" 
                                              onChange={handleFileAndGenerate}
                                              className="hidden"
                                          />
                                      </label>
                                      
                                      <button 
                                          onClick={() => generateFinalPDF(null)}
                                          className="btn w-full bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold py-3 rounded-lg border border-gray-200 transition-colors"
                                      >
                                          Não, gerar sem comprovante
                                      </button>
                                      
                                      <button 
                                          onClick={() => setModalOpen(false)}
                                          className="btn w-full bg-white text-gray-500 font-medium py-2 rounded-lg border border-gray-200 hover:bg-gray-50"
                                      >
                                          Cancelar
                                      </button>
                                  </div>
                              </div>
                          </div>
                      );
                  })()}
              </div>
          </div>
      )}

      {uploadModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6 animate-in fade-in zoom-in duration-200">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-gray-800">Carregar arquivo .json</h3>
              <button onClick={() => setUploadModalOpen(false)} className="text-gray-400 hover:text-gray-600">✕</button>
            </div>
            <div className="border-2 border-dashed rounded-lg p-6 text-center mb-4">
              <input type="file" accept="application/json" onChange={(e) => e.target.files && handleUploadFile(e.target.files[0])} />
            </div>
            <div className="bg-gray-50 rounded p-3 text-xs max-h-40 overflow-auto mb-4">
              {jsonPreview ? <pre>{JSON.stringify(jsonPreview, null, 2)}</pre> : <div className="text-gray-600">Nenhum arquivo selecionado</div>}
            </div>
            <div className="flex gap-2">
              <button onClick={validateJsonPreview} className="btn bg-gray-200 text-gray-800 flex-1">Validar</button>
              <button onClick={importJsonPreview} className="btn bg-indigo-600 text-white flex-1">Importar</button>
            </div>
          </div>
        </div>
      )}

      {downloadModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6 animate-in fade-in zoom-in duration-200">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-gray-800">Baixar .json</h3>
              <button onClick={() => setDownloadModalOpen(false)} className="text-gray-400 hover:text-gray-600">✕</button>
            </div>
            <div className="space-y-2 text-sm mb-4">
              <label className="flex items-center gap-2"><input type="checkbox" checked={downloadIncludeMeta} onChange={(e)=>setDownloadIncludeMeta(e.target.checked)} /> Incluir metadados</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={downloadCompact} onChange={(e)=>setDownloadCompact(e.target.checked)} /> Compactar (sem identação)</label>
            </div>
            <div className="flex gap-2">
              <button onClick={handleDownload} className="btn bg-gray-800 text-white flex-1">Baixar</button>
            </div>
          </div>
        </div>
      )}
      {/* Edit List Modal */}
      {editListModalOpen && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
              <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl p-6 animate-in fade-in zoom-in duration-200 max-h-[90vh] overflow-y-auto">
                  <div className="flex justify-between items-center mb-6">
                      <h3 className="text-lg font-bold text-gray-800">Editar Fichas - {selectedCollab}</h3>
                      <button onClick={() => setEditListModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                          <X className="w-5 h-5" />
                      </button>
                  </div>
                  
                  <div className="space-y-3">
                      {collabFichas.length === 0 ? (
	                          <p className="text-center text-gray-600 py-8">Nenhuma ficha encontrada neste período.</p>
	                      ) : (
                          collabFichas.map(ficha => (
                              <div key={ficha.id} className="bg-gray-50 border border-gray-100 rounded-lg p-4 flex flex-col sm:flex-row justify-between gap-4">
                                  <div>
                                      <div className="flex items-center gap-2 mb-1">
                                          <span className="font-bold text-gray-800">
                                              {ficha.date ? ficha.date.split('-').reverse().join('/') : 'Data Inválida'}
                                          </span>
                                          <span className="text-xs text-gray-600 bg-white border border-gray-200 px-1.5 py-0.5 rounded">
                                              {ficha.time || '12:00'}
                                          </span>
                                      </div>
                                      <p className="text-sm text-indigo-900 font-medium mb-1">{ficha.clientName}</p>
                                      
                                      {ficha.obs && (
                                          <p className="text-xs text-amber-700 bg-amber-50 px-2 py-1 rounded inline-block mb-2">
                                              Obs: {ficha.obs}
                                          </p>
                                      )}

                                      <div className="space-y-1">
	                                          {ficha.items && ficha.items.map((item, idx) => (
	                                              <div key={idx} className="text-xs text-gray-600 flex items-center gap-1">
	                                                  <span>{item.type === 'servico' ? '✂️' : '🛍️'}</span>
	                                                  <span>{item.name}</span>
	                                                  <span className="font-mono text-gray-600">- R$ {item.value.toFixed(2)}</span>
	                                              </div>
	                                          ))}
	                                      </div>
                                  </div>
                                  
                                  <div className="flex flex-row sm:flex-col items-end justify-between sm:justify-start gap-2 min-w-[120px]">
                                      <span className="font-bold text-lg text-green-600">R$ {ficha.total.toFixed(2)}</span>
                                      
                                      <div className="flex gap-2 mt-2">
                                          <button 
                                              onClick={() => setEditingFicha(ficha)}
                                              className="p-2 text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
                                              title="Editar Ficha"
                                          >
                                              <Edit className="w-4 h-4" />
                                          </button>
                                          <button 
                                              onClick={() => handleDeleteFicha(ficha.id)}
                                              className="p-2 text-red-500 hover:bg-red-50 rounded transition-colors"
                                              title="Excluir Ficha"
                                          >
                                              <Trash2 className="w-4 h-4" />
                                          </button>
                                      </div>
                                  </div>
                              </div>
                          ))
                      )}
                  </div>
              </div>
          </div>
      )}

      {/* Edit Single Ficha Form Modal */}
      {editingFicha && (
          <div className="fixed inset-0 bg-black/50 z-60 flex items-center justify-center p-4 backdrop-blur-sm">
              <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg p-6 animate-in fade-in zoom-in duration-200 max-h-[90vh] overflow-y-auto">
                  <div className="flex justify-between items-center mb-6">
	                      <h3 className="text-lg font-bold text-gray-800">Editar Ficha</h3>
                      <button onClick={() => setEditingFicha(null)} className="text-gray-400 hover:text-gray-600">
                          <X className="w-5 h-5" />
                      </button>
                  </div>
                  
                  <div className="space-y-4">
	                      <div className="grid grid-cols-2 gap-4">
	                          <div>
	                              <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">Data</label>
                              <input 
                                  type="date" 
                                  className="input-field" 
                                  value={editingFicha.date}
                                  onChange={e => setEditingFicha({...editingFicha, date: e.target.value})}
                              />
                          </div>
	                          <div>
	                              <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">Hora</label>
                              <input 
                                  type="time" 
                                  className="input-field" 
                                  value={editingFicha.time || '12:00'}
                                  onChange={e => setEditingFicha({...editingFicha, time: e.target.value})}
                              />
                          </div>
                      </div>

	                      <div>
	                          <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">Cliente</label>
                          <input 
                              type="text" 
                              className="input-field" 
                              value={editingFicha.clientName}
                              onChange={e => setEditingFicha({...editingFicha, clientName: e.target.value})}
                          />
                      </div>

	                      <div>
	                          <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">Observações</label>
                          <input 
                              type="text" 
                              className="input-field" 
                              placeholder="Ex: Vale, Sinal..." 
                              value={editingFicha.obs || ''}
                              onChange={e => setEditingFicha({...editingFicha, obs: e.target.value})}
                          />
                      </div>

	                      <div className="border-t border-gray-100 pt-4">
	                           <div className="flex justify-between items-center mb-2">
	                              <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider">Itens</label>
                              <button 
                                  onClick={() => setEditingFicha({
                                      ...editingFicha, 
                                      items: [...(editingFicha.items || []), { name: '', value: 0, method: 'pix', type: 'servico' }]
                                  })} 
                                  className="text-xs bg-indigo-50 text-indigo-600 px-2 py-1 rounded hover:bg-indigo-100 flex items-center gap-1"
                              >
                                  <Plus className="w-3 h-3" /> Adicionar
                              </button>
                           </div>
                           
                           <div className="space-y-3">
                              {(editingFicha.items || []).map((item, i) => (
                                <div key={i} className="bg-gray-50 p-3 rounded-lg border border-gray-200 relative group">
                                   <button 
                                      onClick={() => {
                                          const newItems = editingFicha.items.filter((_, idx) => idx !== i);
                                          setEditingFicha({...editingFicha, items: newItems});
                                      }}
                                      className="absolute -right-2 -top-2 bg-white text-red-500 rounded-full p-1 shadow border border-gray-100 opacity-0 group-hover:opacity-100 transition-opacity"
                                   >
                                      <X className="w-3 h-3" />
                                   </button>
                                   
                                   <div className="grid grid-cols-12 gap-2 mb-2">
                                      <div className="col-span-8">
                                          <input 
                                              type="text" 
                                              placeholder="Nome do serviço" 
                                              className="w-full input-field text-sm bg-white !py-1"
                                              value={item.name}
                                              onChange={e => {
                                                  const newItems = [...editingFicha.items];
                                                  newItems[i].name = e.target.value;
                                                  setEditingFicha({...editingFicha, items: newItems});
                                              }}
                                          />
                                      </div>
                                      <div className="col-span-4">
                                          <select 
                                              className="w-full input-field text-xs bg-white !py-1"
                                              value={item.type || 'servico'}
                                              onChange={e => {
                                                  const newItems = [...editingFicha.items];
                                                  newItems[i].type = e.target.value;
                                                  setEditingFicha({...editingFicha, items: newItems});
                                              }}
                                          >
                                              <option value="servico">Serviço</option>
                                              <option value="produto">Produto</option>
                                          </select>
                                      </div>
                                   </div>

                                   <div className="grid grid-cols-2 gap-2">
                                      <div className="relative">
                                            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400 text-xs">R$</span>
                                            <input 
                                                type="number" 
                                                step="0.01" 
                                                className="w-full input-field text-sm text-right bg-white !py-1 pl-6"
                                                value={item.value}
                                                onChange={e => {
                                                    const newItems = [...editingFicha.items];
                                                    newItems[i].value = parseFloat(e.target.value) || 0;
                                                    setEditingFicha({...editingFicha, items: newItems});
                                                }}
                                            />
                                      </div>
                                      <select 
                                          className="w-full input-field text-xs bg-white !py-1"
                                          value={item.method}
                                          onChange={e => {
                                              const newItems = [...editingFicha.items];
                                              newItems[i].method = e.target.value;
                                              setEditingFicha({...editingFicha, items: newItems});
                                          }}
                                      >
                                          <option value="pix">Pix</option>
                                          <option value="dinheiro">Dinheiro</option>
                                          <option value="debito">Débito</option>
                                          <option value="credito_1x">Crédito 1x</option>
                                          <option value="credito_2x">Crédito 2x</option>
                                      </select>
                                   </div>
                                </div>
                              ))}
                           </div>
                      </div>

                      <div className="pt-4 flex gap-3">
                          <button 
                              onClick={() => setEditingFicha(null)}
                              className="flex-1 btn bg-gray-100 text-gray-700 hover:bg-gray-200"
                          >
                              Cancelar
                          </button>
                          <button 
                              onClick={() => {
                                  const total = (editingFicha.items || []).reduce((acc, item) => acc + (item.value || 0), 0);
                                  handleUpdateFicha({...editingFicha, total});
                              }}
                              className="flex-1 btn btn-primary"
                          >
                              Salvar Alterações
                          </button>
                      </div>
                  </div>
              </div>
          </div>
      )}
    </div>
  );
}
