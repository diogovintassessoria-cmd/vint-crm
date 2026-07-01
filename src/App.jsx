import { useState, useEffect, useRef } from "react";
import {
  collection, onSnapshot, addDoc, updateDoc, deleteDoc,
  doc, serverTimestamp, query, orderBy
} from "firebase/firestore";
import { db } from "./firebase";

const CLOUDINARY_CLOUD = "jnovtzdy";
const CLOUDINARY_PRESET = "q225c4ky";

// Converte URL do Cloudinary para forçar visualização do PDF
function pdfViewUrl(url) {
  if (!url) return url;
  // Troca /raw/upload/ por /raw/upload/fl_attachment/ para forçar download
  // Ou usa o Google Docs Viewer como fallback para visualizar no navegador
  return `https://docs.google.com/viewer?url=${encodeURIComponent(url)}&embedded=true`;
}

const formatBRL = (v) =>
  Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const STATUS = {
  pendente: { label: "Pendente", color: "#f59e0b", bg: "#f59e0b18" },
  pago:     { label: "Pago",     color: "#10b981", bg: "#10b98118" },
  atrasado: { label: "Atrasado", color: "#ef4444", bg: "#ef444418" },
};

const STATUS_CONTRATO = {
  ativo:     { label: "Ativo",     color: "#10b981" },
  encerrado: { label: "Encerrado", color: "#64748b" },
  cancelado: { label: "Cancelado", color: "#ef4444" },
};

function Input({ label, value, onChange, type = "text", placeholder }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <label style={{ fontSize: 11, color: "#94a3b8", display: "block", marginBottom: 5, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" }}>{label}</label>
      <input type={type} placeholder={placeholder} value={value} onChange={onChange}
        style={{ width: "100%", background: "#0f172a", border: "1px solid #334155", borderRadius: 8, padding: "9px 13px", color: "#f1f5f9", fontSize: 14, outline: "none", boxSizing: "border-box" }} />
    </div>
  );
}

function Textarea({ label, value, onChange, placeholder, rows = 4 }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <label style={{ fontSize: 11, color: "#94a3b8", display: "block", marginBottom: 5, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" }}>{label}</label>
      <textarea placeholder={placeholder} value={value} onChange={onChange} rows={rows}
        style={{ width: "100%", background: "#0f172a", border: "1px solid #334155", borderRadius: 8, padding: "9px 13px", color: "#f1f5f9", fontSize: 14, outline: "none", boxSizing: "border-box", resize: "vertical", fontFamily: "inherit" }} />
    </div>
  );
}

function SelectField({ label, value, onChange, options }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <label style={{ fontSize: 11, color: "#94a3b8", display: "block", marginBottom: 5, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" }}>{label}</label>
      <select value={value} onChange={onChange}
        style={{ width: "100%", background: "#0f172a", border: "1px solid #334155", borderRadius: 8, padding: "9px 13px", color: "#f1f5f9", fontSize: 14, outline: "none", boxSizing: "border-box" }}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

function Modal({ children, onClose }) {
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: 20 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: "#1e293b", borderRadius: 16, padding: 26, width: "100%", maxWidth: 500, border: "1px solid #334155", maxHeight: "90vh", overflowY: "auto" }}>
        {children}
      </div>
    </div>
  );
}

export default function App() {
  const [aba, setAba] = useState("pagamentos");
  const [clientes, setClientes] = useState([]);
  const [contratos, setContratos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [modalPag, setModalPag] = useState(false);
  const [editPag, setEditPag] = useState(null);
  const [formPag, setFormPag] = useState({ nome: "", valor: "", vencimento: "", status: "pendente", servico: "" });

  const [modalCon, setModalCon] = useState(false);
  const [editCon, setEditCon] = useState(null);
  const [formCon, setFormCon] = useState({ clienteId: "", titulo: "", descricao: "", valor: "", dataInicio: "", dataFim: "", status: "ativo", observacoes: "" });

  const [pdfFile, setPdfFile] = useState(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [existingPdf, setExistingPdf] = useState(null);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef();

  const [detalheId, setDetalheId] = useState(null);
  const [filtro, setFiltro] = useState("todos");
  const [busca, setBusca] = useState("");
  const [buscaCon, setBuscaCon] = useState("");

  useEffect(() => {
    const qC = query(collection(db, "clientes"), orderBy("criadoEm", "desc"));
    const unsubC = onSnapshot(qC, snap => {
      setClientes(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      setLoading(false);
    });
    const qK = query(collection(db, "contratos"), orderBy("criadoEm", "desc"));
    const unsubK = onSnapshot(qK, snap => {
      setContratos(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    return () => { unsubC(); unsubK(); };
  }, []);

  // ── Pagamentos ────────────────────────────────────────────────
  function openPag(c = null) {
    if (c) { setEditPag(c.id); setFormPag({ nome: c.nome, valor: c.valor, vencimento: c.vencimento || "", status: c.status, servico: c.servico || "" }); }
    else   { setEditPag(null); setFormPag({ nome: "", valor: "", vencimento: "", status: "pendente", servico: "" }); }
    setModalPag(true);
  }

  async function savePag() {
    if (!formPag.nome.trim() || !formPag.valor) return;
    setSaving(true);
    const data = { ...formPag, valor: parseFloat(formPag.valor) };
    if (editPag) await updateDoc(doc(db, "clientes", editPag), data);
    else await addDoc(collection(db, "clientes"), { ...data, criadoEm: serverTimestamp() });
    setSaving(false); setModalPag(false); setEditPag(null);
  }

  async function toggleStatus(c) {
    await updateDoc(doc(db, "clientes", c.id), { status: c.status === "pago" ? "pendente" : "pago" });
  }

  async function deletePag(id) {
    if (!confirm("Remover cliente?")) return;
    await deleteDoc(doc(db, "clientes", id));
  }

  // ── Cloudinary upload ─────────────────────────────────────────
  async function uploadToCloudinary(file) {
    return new Promise((resolve, reject) => {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("upload_preset", CLOUDINARY_PRESET);
      formData.append("resource_type", "raw");

      const xhr = new XMLHttpRequest();
      xhr.open("POST", `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD}/raw/upload`);

      xhr.upload.onprogress = e => {
        if (e.lengthComputable) setUploadProgress(Math.round((e.loaded / e.total) * 100));
      };

      xhr.onload = () => {
        if (xhr.status === 200) {
          const res = JSON.parse(xhr.responseText);
          resolve({ url: res.secure_url, nome: file.name, publicId: res.public_id });
        } else {
          reject(new Error("Upload falhou"));
        }
      };

      xhr.onerror = () => reject(new Error("Erro de rede"));
      xhr.send(formData);
    });
  }

  // ── Contratos ─────────────────────────────────────────────────
  function openCon(c = null) {
    if (c) {
      setEditCon(c.id);
      setFormCon({ clienteId: c.clienteId || "", titulo: c.titulo, descricao: c.descricao || "", valor: c.valor || "", dataInicio: c.dataInicio || "", dataFim: c.dataFim || "", status: c.status, observacoes: c.observacoes || "" });
      setExistingPdf(c.pdfUrl ? { url: c.pdfUrl, nome: c.pdfNome || "contrato.pdf" } : null);
    } else {
      setEditCon(null);
      setFormCon({ clienteId: "", titulo: "", descricao: "", valor: "", dataInicio: "", dataFim: "", status: "ativo", observacoes: "" });
      setExistingPdf(null);
    }
    setPdfFile(null); setUploadProgress(0);
    setModalCon(true);
  }

  async function saveCon() {
    if (!formCon.titulo.trim()) return;
    setSaving(true);
    try {
      const data = { ...formCon, valor: formCon.valor ? parseFloat(formCon.valor) : "" };

      if (pdfFile) {
        setUploading(true);
        const pdf = await uploadToCloudinary(pdfFile);
        setUploading(false);
        data.pdfUrl = pdf.url;
        data.pdfNome = pdf.nome;
        data.pdfPublicId = pdf.publicId;
      }

      if (editCon) await updateDoc(doc(db, "contratos", editCon), data);
      else await addDoc(collection(db, "contratos"), { ...data, criadoEm: serverTimestamp() });
    } catch (e) {
      console.error(e);
      alert("Erro ao salvar. Tente novamente.");
    }
    setSaving(false); setUploading(false);
    setModalCon(false); setEditCon(null); setPdfFile(null);
  }

  async function deleteCon(id) {
    if (!confirm("Remover contrato?")) return;
    await deleteDoc(doc(db, "contratos", id));
  }

  function handlePdfFile(file) {
    if (!file) return;
    if (file.type !== "application/pdf") { alert("Apenas arquivos PDF!"); return; }
    setPdfFile(file);
  }

  // ── Filtros ───────────────────────────────────────────────────
  const filtrados = clientes.filter(c => {
    const mF = filtro === "todos" || c.status === filtro;
    const mB = c.nome?.toLowerCase().includes(busca.toLowerCase()) || (c.servico || "").toLowerCase().includes(busca.toLowerCase());
    return mF && mB;
  });

  const filtradosCon = contratos.filter(c => {
    const cl = clientes.find(x => x.id === c.clienteId);
    return c.titulo?.toLowerCase().includes(buscaCon.toLowerCase()) || (cl?.nome || "").toLowerCase().includes(buscaCon.toLowerCase());
  });

  const totalGeral    = clientes.reduce((s, c) => s + (c.valor || 0), 0);
  const totalPago     = clientes.filter(c => c.status === "pago").reduce((s, c) => s + (c.valor || 0), 0);
  const totalPendente = clientes.filter(c => c.status !== "pago").reduce((s, c) => s + (c.valor || 0), 0);
  const detalhe       = contratos.find(c => c.id === detalheId);

  const BtnAba = ({ id, label, icon }) => (
    <button onClick={() => setAba(id)}
      style={{ display: "flex", alignItems: "center", gap: 7, padding: "10px 20px", border: "none", borderBottom: aba === id ? "2px solid #6366f1" : "2px solid transparent", cursor: "pointer", fontSize: 14, fontWeight: 600, background: "transparent", color: aba === id ? "#6366f1" : "#64748b" }}>
      <span>{icon}</span>{label}
    </button>
  );

  return (
    <div style={{ minHeight: "100vh", background: "#0f172a", fontFamily: "'Inter', system-ui, sans-serif", color: "#f1f5f9" }}>

      {/* Header */}
      <div style={{ background: "#1e293b", borderBottom: "1px solid #334155", padding: "16px 28px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.15em", color: "#6366f1", textTransform: "uppercase", marginBottom: 2 }}>Vint Assessoria</div>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: "#f8fafc" }}>Gestão de Clientes</h1>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {(saving || uploading) && <span style={{ fontSize: 12, color: "#64748b" }}>{uploading ? `Enviando PDF… ${uploadProgress}%` : "Salvando…"}</span>}
          <button onClick={() => aba === "pagamentos" ? openPag() : openCon()}
            style={{ background: "#6366f1", border: "none", color: "#fff", borderRadius: 8, padding: "8px 18px", cursor: "pointer", fontWeight: 600, fontSize: 13 }}>
            {aba === "pagamentos" ? "+ Novo Cliente" : "+ Novo Contrato"}
          </button>
        </div>
      </div>

      {/* Abas */}
      <div style={{ background: "#1e293b", borderBottom: "1px solid #334155", padding: "0 20px", display: "flex" }}>
        <BtnAba id="pagamentos" label="Pagamentos" icon="💰" />
        <BtnAba id="contratos"  label="Contratos"  icon="📄" />
      </div>

      <div style={{ padding: "24px 28px", maxWidth: 1100, margin: "0 auto" }}>

        {/* ═══ PAGAMENTOS ═══ */}
        {aba === "pagamentos" && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14, marginBottom: 24 }}>
              {[
                { label: "Total Geral", value: formatBRL(totalGeral),   color: "#6366f1", icon: "💰" },
                { label: "Recebido",    value: formatBRL(totalPago),     color: "#10b981", icon: "✅" },
                { label: "A Receber",   value: formatBRL(totalPendente), color: "#f59e0b", icon: "⏳" },
                { label: "Clientes",    value: clientes.length,          color: "#8b5cf6", icon: "👥" },
              ].map((c, i) => (
                <div key={i} style={{ background: "#1e293b", borderRadius: 12, padding: "16px 18px", border: "1px solid #334155" }}>
                  <div style={{ fontSize: 20, marginBottom: 4 }}>{c.icon}</div>
                  <div style={{ fontSize: 10, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 3 }}>{c.label}</div>
                  <div style={{ fontSize: 20, fontWeight: 700, color: c.color }}>{c.value}</div>
                </div>
              ))}
            </div>

            <div style={{ display: "flex", gap: 10, marginBottom: 18, flexWrap: "wrap" }}>
              <input placeholder="Buscar cliente…" value={busca} onChange={e => setBusca(e.target.value)}
                style={{ flex: 1, minWidth: 180, background: "#1e293b", border: "1px solid #334155", borderRadius: 8, padding: "8px 13px", color: "#f1f5f9", fontSize: 13, outline: "none" }} />
              {["todos", "pendente", "pago", "atrasado"].map(f => (
                <button key={f} onClick={() => setFiltro(f)}
                  style={{ background: filtro === f ? "#6366f1" : "#1e293b", border: "1px solid " + (filtro === f ? "#6366f1" : "#334155"), color: filtro === f ? "#fff" : "#94a3b8", borderRadius: 8, padding: "7px 14px", cursor: "pointer", fontSize: 12, fontWeight: 600 }}>
                  {f === "todos" ? "Todos" : STATUS[f]?.label}
                </button>
              ))}
            </div>

            {loading ? (
              <div style={{ textAlign: "center", padding: 60, color: "#64748b" }}>Conectando…</div>
            ) : filtrados.length === 0 ? (
              <div style={{ textAlign: "center", padding: 60, color: "#64748b" }}>
                <div style={{ fontSize: 36, marginBottom: 10 }}>📋</div>
                <div>Nenhum cliente encontrado</div>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {filtrados.map(c => {
                  const st = STATUS[c.status] || STATUS.pendente;
                  const ctCliente = contratos.filter(ct => ct.clienteId === c.id);
                  return (
                    <div key={c.id} style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: 12, padding: "14px 18px", display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                      <button onClick={() => toggleStatus(c)}
                        style={{ width: 24, height: 24, borderRadius: 6, border: c.status === "pago" ? "2px solid #10b981" : "2px solid #475569", background: c.status === "pago" ? "#10b981" : "transparent", cursor: "pointer", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, color: "#fff" }}>
                        {c.status === "pago" ? "✓" : ""}
                      </button>
                      <div style={{ flex: 1, minWidth: 120 }}>
                        <div style={{ fontWeight: 600, fontSize: 14, color: "#f8fafc" }}>{c.nome}</div>
                        {c.servico && <div style={{ fontSize: 11, color: "#64748b", marginTop: 1 }}>{c.servico}</div>}
                        {ctCliente.length > 0 && <div style={{ fontSize: 11, color: "#6366f1", marginTop: 3 }}>📄 {ctCliente.length} contrato{ctCliente.length > 1 ? "s" : ""}</div>}
                      </div>
                      {c.vencimento && <div style={{ fontSize: 12, color: "#64748b", flexShrink: 0 }}>📅 {new Date(c.vencimento + "T00:00:00").toLocaleDateString("pt-BR")}</div>}
                      <div style={{ fontWeight: 700, fontSize: 16, color: "#f8fafc", flexShrink: 0 }}>{formatBRL(c.valor)}</div>
                      <span style={{ background: st.bg, color: st.color, border: "1px solid " + st.color + "50", borderRadius: 6, padding: "2px 10px", fontSize: 11, fontWeight: 700, flexShrink: 0 }}>{st.label}</span>
                      <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                        <button onClick={() => openPag(c)} style={{ background: "#334155", border: "none", color: "#94a3b8", borderRadius: 6, padding: "5px 9px", cursor: "pointer", fontSize: 12 }}>✏️</button>
                        <button onClick={() => deletePag(c.id)} style={{ background: "#334155", border: "none", color: "#ef4444", borderRadius: 6, padding: "5px 9px", cursor: "pointer", fontSize: 12 }}>🗑</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* ═══ CONTRATOS ═══ */}
        {aba === "contratos" && (
          <>
            <div style={{ display: "flex", gap: 10, marginBottom: 18, flexWrap: "wrap", alignItems: "center" }}>
              <input placeholder="Buscar por título ou cliente…" value={buscaCon} onChange={e => setBuscaCon(e.target.value)}
                style={{ flex: 1, minWidth: 220, background: "#1e293b", border: "1px solid #334155", borderRadius: 8, padding: "8px 13px", color: "#f1f5f9", fontSize: 13, outline: "none" }} />
              <div style={{ fontSize: 13, color: "#64748b" }}>{filtradosCon.length} contrato{filtradosCon.length !== 1 ? "s" : ""}</div>
            </div>

            {filtradosCon.length === 0 ? (
              <div style={{ textAlign: "center", padding: 60, color: "#64748b" }}>
                <div style={{ fontSize: 36, marginBottom: 10 }}>📄</div>
                <div>Nenhum contrato cadastrado</div>
                <div style={{ fontSize: 12, marginTop: 6 }}>Clique em "+ Novo Contrato" para começar</div>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {filtradosCon.map(c => {
                  const cliente = clientes.find(cl => cl.id === c.clienteId);
                  const st = STATUS_CONTRATO[c.status] || STATUS_CONTRATO.ativo;
                  return (
                    <div key={c.id} style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: 12, padding: "14px 18px", display: "flex", alignItems: "flex-start", gap: 14, flexWrap: "wrap" }}>
                      <div style={{ flex: 1, minWidth: 180 }}>
                        <div style={{ fontWeight: 600, fontSize: 15, color: "#f8fafc", marginBottom: 2 }}>{c.titulo}</div>
                        {cliente && <div style={{ fontSize: 12, color: "#6366f1", marginBottom: 4 }}>👤 {cliente.nome}</div>}
                        {c.descricao && <div style={{ fontSize: 12, color: "#94a3b8", lineHeight: 1.5 }}>{c.descricao.slice(0, 100)}{c.descricao.length > 100 ? "…" : ""}</div>}
                        <div style={{ display: "flex", gap: 12, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
                          {c.dataInicio && <div style={{ fontSize: 11, color: "#64748b" }}>Início: {new Date(c.dataInicio + "T00:00:00").toLocaleDateString("pt-BR")}</div>}
                          {c.dataFim    && <div style={{ fontSize: 11, color: "#64748b" }}>Fim: {new Date(c.dataFim + "T00:00:00").toLocaleDateString("pt-BR")}</div>}
                          {c.valor      && <div style={{ fontSize: 11, color: "#10b981", fontWeight: 700 }}>{formatBRL(c.valor)}</div>}
                          {c.pdfUrl && (
                            <a href={pdfViewUrl(c.pdfUrl)} target="_blank" rel="noreferrer"
                              style={{ display: "inline-flex", alignItems: "center", gap: 4, background: "#6366f118", border: "1px solid #6366f140", color: "#818cf8", borderRadius: 6, padding: "2px 8px", fontSize: 11, fontWeight: 700, textDecoration: "none" }}>
                              📄 Abrir PDF
                            </a>
                          )}
                        </div>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8, flexShrink: 0 }}>
                        <span style={{ background: st.color + "20", color: st.color, border: "1px solid " + st.color + "50", borderRadius: 6, padding: "2px 10px", fontSize: 11, fontWeight: 700 }}>{st.label}</span>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button onClick={() => setDetalheId(c.id)} style={{ background: "#334155", border: "none", color: "#94a3b8", borderRadius: 6, padding: "5px 9px", cursor: "pointer", fontSize: 12 }}>👁</button>
                          <button onClick={() => openCon(c)} style={{ background: "#334155", border: "none", color: "#94a3b8", borderRadius: 6, padding: "5px 9px", cursor: "pointer", fontSize: 12 }}>✏️</button>
                          <button onClick={() => deleteCon(c.id)} style={{ background: "#334155", border: "none", color: "#ef4444", borderRadius: 6, padding: "5px 9px", cursor: "pointer", fontSize: 12 }}>🗑</button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* ═══ MODAL PAGAMENTO ═══ */}
      {modalPag && (
        <Modal onClose={() => { setModalPag(false); setEditPag(null); }}>
          <h2 style={{ margin: "0 0 18px", fontSize: 17, fontWeight: 700 }}>{editPag ? "Editar Cliente" : "Novo Cliente"}</h2>
          <Input label="Nome do Cliente *" value={formPag.nome} onChange={e => setFormPag(p => ({ ...p, nome: e.target.value }))} placeholder="Ex: João Silva" />
          <Input label="Serviço" value={formPag.servico} onChange={e => setFormPag(p => ({ ...p, servico: e.target.value }))} placeholder="Ex: Site + CRM" />
          <Input label="Valor (R$) *" type="number" value={formPag.valor} onChange={e => setFormPag(p => ({ ...p, valor: e.target.value }))} placeholder="0,00" />
          <Input label="Vencimento" type="date" value={formPag.vencimento} onChange={e => setFormPag(p => ({ ...p, vencimento: e.target.value }))} />
          <SelectField label="Status" value={formPag.status} onChange={e => setFormPag(p => ({ ...p, status: e.target.value }))}
            options={Object.entries(STATUS).map(([k, v]) => ({ value: k, label: v.label }))} />
          <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
            <button onClick={() => { setModalPag(false); setEditPag(null); }} style={{ flex: 1, background: "#334155", border: "none", color: "#94a3b8", borderRadius: 8, padding: "10px", cursor: "pointer", fontSize: 13, fontWeight: 600 }}>Cancelar</button>
            <button onClick={savePag} disabled={saving} style={{ flex: 2, background: "#6366f1", border: "none", color: "#fff", borderRadius: 8, padding: "10px", cursor: "pointer", fontSize: 13, fontWeight: 700 }}>
              {saving ? "Salvando…" : editPag ? "Salvar" : "Adicionar"}
            </button>
          </div>
        </Modal>
      )}

      {/* ═══ MODAL CONTRATO ═══ */}
      {modalCon && (
        <Modal onClose={() => { setModalCon(false); setEditCon(null); setPdfFile(null); }}>
          <h2 style={{ margin: "0 0 18px", fontSize: 17, fontWeight: 700 }}>{editCon ? "Editar Contrato" : "Novo Contrato"}</h2>
          <SelectField label="Cliente vinculado" value={formCon.clienteId} onChange={e => setFormCon(p => ({ ...p, clienteId: e.target.value }))}
            options={[{ value: "", label: "— Nenhum —" }, ...clientes.map(c => ({ value: c.id, label: c.nome }))]} />
          <Input label="Título do Contrato *" value={formCon.titulo} onChange={e => setFormCon(p => ({ ...p, titulo: e.target.value }))} placeholder="Ex: Desenvolvimento de Site" />
          <Textarea label="Descrição / Escopo" value={formCon.descricao} onChange={e => setFormCon(p => ({ ...p, descricao: e.target.value }))} placeholder="Descreva o que está incluído…" rows={3} />
          <Input label="Valor (R$)" type="number" value={formCon.valor} onChange={e => setFormCon(p => ({ ...p, valor: e.target.value }))} placeholder="0,00" />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <Input label="Data de Início" type="date" value={formCon.dataInicio} onChange={e => setFormCon(p => ({ ...p, dataInicio: e.target.value }))} />
            <Input label="Data de Fim"    type="date" value={formCon.dataFim}    onChange={e => setFormCon(p => ({ ...p, dataFim: e.target.value }))} />
          </div>
          <SelectField label="Status" value={formCon.status} onChange={e => setFormCon(p => ({ ...p, status: e.target.value }))}
            options={Object.entries(STATUS_CONTRATO).map(([k, v]) => ({ value: k, label: v.label }))} />
          <Textarea label="Observações" value={formCon.observacoes} onChange={e => setFormCon(p => ({ ...p, observacoes: e.target.value }))} placeholder="Cláusulas, formas de pagamento…" rows={2} />

          {/* PDF Upload */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 11, color: "#94a3b8", display: "block", marginBottom: 5, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" }}>Contrato em PDF</label>

            {existingPdf && !pdfFile && (
              <div style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8, padding: "10px 14px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 22 }}>📄</span>
                  <div>
                    <div style={{ fontSize: 13, color: "#f1f5f9", fontWeight: 500 }}>{existingPdf.nome}</div>
                    <div style={{ fontSize: 11, color: "#64748b" }}>PDF anexado</div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <a href={pdfViewUrl(existingPdf.url)} target="_blank" rel="noreferrer" style={{ background: "#1e293b", border: "1px solid #334155", color: "#6366f1", borderRadius: 6, padding: "5px 10px", cursor: "pointer", fontSize: 12, textDecoration: "none", fontWeight: 600 }}>Abrir</a>
                  <button onClick={() => { setExistingPdf(null); }} style={{ background: "#1e293b", border: "1px solid #334155", color: "#ef4444", borderRadius: 6, padding: "5px 10px", cursor: "pointer", fontSize: 12 }}>Trocar</button>
                </div>
              </div>
            )}

            {pdfFile ? (
              <div style={{ background: "#0f172a", border: "1px solid #6366f1", borderRadius: 8, padding: "10px 14px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 22 }}>📄</span>
                  <div>
                    <div style={{ fontSize: 13, color: "#f1f5f9", fontWeight: 500 }}>{pdfFile.name}</div>
                    <div style={{ fontSize: 11, color: "#64748b" }}>{(pdfFile.size / 1024).toFixed(0)} KB — pronto para enviar</div>
                  </div>
                </div>
                <button onClick={() => setPdfFile(null)} style={{ background: "transparent", border: "none", color: "#ef4444", cursor: "pointer", fontSize: 18 }}>✕</button>
              </div>
            ) : !existingPdf && (
              <div
                onDragOver={e => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={e => { e.preventDefault(); setDragging(false); handlePdfFile(e.dataTransfer.files[0]); }}
                onClick={() => fileInputRef.current?.click()}
                style={{ border: "2px dashed " + (dragging ? "#6366f1" : "#334155"), borderRadius: 10, padding: "28px 16px", textAlign: "center", cursor: "pointer", background: dragging ? "#6366f110" : "#0f172a", transition: "all .15s" }}>
                <div style={{ fontSize: 30, marginBottom: 8 }}>📎</div>
                <div style={{ fontSize: 13, color: "#94a3b8", marginBottom: 3 }}>Arraste o PDF aqui ou <span style={{ color: "#6366f1", fontWeight: 600 }}>clique para selecionar</span></div>
                <div style={{ fontSize: 11, color: "#475569" }}>Apenas arquivos .pdf</div>
              </div>
            )}

            {uploading && (
              <div style={{ marginTop: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#64748b", marginBottom: 4 }}>
                  <span>Enviando PDF…</span><span>{uploadProgress}%</span>
                </div>
                <div style={{ background: "#0f172a", borderRadius: 99, height: 6, overflow: "hidden" }}>
                  <div style={{ background: "#6366f1", height: "100%", width: uploadProgress + "%", transition: "width .3s", borderRadius: 99 }} />
                </div>
              </div>
            )}
          </div>

          <input ref={fileInputRef} type="file" accept="application/pdf" style={{ display: "none" }} onChange={e => handlePdfFile(e.target.files[0])} />

          <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
            <button onClick={() => { setModalCon(false); setEditCon(null); setPdfFile(null); }} style={{ flex: 1, background: "#334155", border: "none", color: "#94a3b8", borderRadius: 8, padding: "10px", cursor: "pointer", fontSize: 13, fontWeight: 600 }}>Cancelar</button>
            <button onClick={saveCon} disabled={saving || uploading} style={{ flex: 2, background: "#6366f1", border: "none", color: "#fff", borderRadius: 8, padding: "10px", cursor: "pointer", fontSize: 13, fontWeight: 700, opacity: (saving || uploading) ? 0.7 : 1 }}>
              {uploading ? `Enviando… ${uploadProgress}%` : saving ? "Salvando…" : editCon ? "Salvar" : "Criar Contrato"}
            </button>
          </div>
        </Modal>
      )}

      {/* ═══ DETALHE CONTRATO ═══ */}
      {detalhe && (
        <Modal onClose={() => setDetalheId(null)}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
            <div>
              <div style={{ fontSize: 10, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 4 }}>Contrato</div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{detalhe.titulo}</h2>
            </div>
            <button onClick={() => setDetalheId(null)} style={{ background: "#334155", border: "none", color: "#94a3b8", borderRadius: 8, padding: "6px 12px", cursor: "pointer", fontSize: 13 }}>✕</button>
          </div>
          {(() => {
            const cliente = clientes.find(cl => cl.id === detalhe.clienteId);
            const st = STATUS_CONTRATO[detalhe.status] || STATUS_CONTRATO.ativo;
            return (
              <>
                {cliente && (
                  <div style={{ background: "#0f172a", borderRadius: 10, padding: "12px 16px", marginBottom: 16, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <div style={{ fontSize: 10, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 3 }}>Cliente</div>
                      <div style={{ fontWeight: 600, color: "#f8fafc" }}>{cliente.nome}</div>
                      {cliente.servico && <div style={{ fontSize: 12, color: "#64748b" }}>{cliente.servico}</div>}
                    </div>
                    <span style={{ background: st.color + "20", color: st.color, border: "1px solid " + st.color + "50", borderRadius: 6, padding: "3px 12px", fontSize: 12, fontWeight: 700 }}>{st.label}</span>
                  </div>
                )}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 16 }}>
                  {[
                    { label: "Valor",  value: detalhe.valor     ? formatBRL(detalhe.valor) : "—" },
                    { label: "Início", value: detalhe.dataInicio ? new Date(detalhe.dataInicio + "T00:00:00").toLocaleDateString("pt-BR") : "—" },
                    { label: "Fim",    value: detalhe.dataFim    ? new Date(detalhe.dataFim + "T00:00:00").toLocaleDateString("pt-BR") : "—" },
                  ].map((item, i) => (
                    <div key={i} style={{ background: "#0f172a", borderRadius: 10, padding: "12px 14px" }}>
                      <div style={{ fontSize: 10, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 4 }}>{item.label}</div>
                      <div style={{ fontWeight: 700, fontSize: 14, color: "#f8fafc" }}>{item.value}</div>
                    </div>
                  ))}
                </div>

                {detalhe.pdfUrl && (
                  <div style={{ background: "#0f172a", borderRadius: 10, padding: "16px", marginBottom: 16, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ fontSize: 30 }}>📄</span>
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 600, color: "#f8fafc" }}>{detalhe.pdfNome || "contrato.pdf"}</div>
                        <div style={{ fontSize: 11, color: "#64748b" }}>PDF do contrato</div>
                      </div>
                    </div>
                    <a href={pdfViewUrl(detalhe.pdfUrl)} target="_blank" rel="noreferrer"
                      style={{ background: "#6366f1", border: "none", color: "#fff", borderRadius: 8, padding: "8px 16px", cursor: "pointer", fontSize: 13, fontWeight: 600, textDecoration: "none", whiteSpace: "nowrap" }}>
                      Abrir PDF ↗
                    </a>
                  </div>
                )}

                {detalhe.descricao && (
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 11, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 6, fontWeight: 700 }}>Escopo</div>
                    <div style={{ background: "#0f172a", borderRadius: 10, padding: "14px 16px", fontSize: 14, color: "#cbd5e1", lineHeight: 1.7, whiteSpace: "pre-wrap" }}>{detalhe.descricao}</div>
                  </div>
                )}
                {detalhe.observacoes && (
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 11, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 6, fontWeight: 700 }}>Observações</div>
                    <div style={{ background: "#0f172a", borderRadius: 10, padding: "14px 16px", fontSize: 14, color: "#cbd5e1", lineHeight: 1.7, whiteSpace: "pre-wrap" }}>{detalhe.observacoes}</div>
                  </div>
                )}
                <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
                  <button onClick={() => { setDetalheId(null); openCon(detalhe); }} style={{ flex: 1, background: "#334155", border: "none", color: "#94a3b8", borderRadius: 8, padding: "10px", cursor: "pointer", fontSize: 13, fontWeight: 600 }}>✏️ Editar</button>
                  <button onClick={() => setDetalheId(null)} style={{ flex: 1, background: "#6366f1", border: "none", color: "#fff", borderRadius: 8, padding: "10px", cursor: "pointer", fontSize: 13, fontWeight: 700 }}>Fechar</button>
                </div>
              </>
            );
          })()}
        </Modal>
      )}
    </div>
  );
}
