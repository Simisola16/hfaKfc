import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useKfc } from '../context/KfcContext';
import api from '../lib/api';
import {
  HfaCertificateDocument,
  buildCertificateVerifyUrl,
  toDateInputValue,
  formatCertificateDate
} from '../components/certgenerator';
import {
  Printer,
  Search,
  CheckCircle2,
  Clock,
  CloudUpload,
  Lock,
  ExternalLink,
  Loader2,
  FileCheck2,
  Edit3
} from 'lucide-react';

function buildDefaultCompanyName(store, franchisees = []) {
  let fran = String(store?.franchisee || store?.franchiseeName || '').trim();
  if (!fran && store?.franchiseeId && Array.isArray(franchisees)) {
    const match = franchisees.find(
      (f) => String(f.id) === String(store.franchiseeId) || String(f._id) === String(store.franchiseeId)
    );
    if (match?.name) fran = String(match.name).trim();
  }
  if (!fran) return 'Kentucky Fried Chicken';
  if (/\bt\/a\b/i.test(fran)) return fran;
  return `${fran} t/a Kentucky Fried Chicken`;
}

function buildDefaultStoreAddress(store) {
  const parts = [store?.address, store?.postcode].map((v) => String(v || '').trim()).filter(Boolean);
  return parts.join(', ');
}

function buildDefaultCertNo(store) {
  if (store?.certificateNumber) return store.certificateNumber;
  const code = String(store?.branchCode || '0000').replace(/[^a-zA-Z0-9]/g, '');
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yy = String(now.getFullYear()).slice(-2);
  return `KFC-HFA/${dd}${mm}${yy}/QR${code}`;
}

function formatLongDate(dateObj) {
  return dateObj.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
}

export default function CertificatesPage() {
  const { stores, franchisees, currentUser } = useKfc();
  const [searchParams] = useSearchParams();

  const certifiedStores = stores.filter((s) => s.status === 'Passed' || s.halalCertified);
  const [scopeFilter, setScopeFilter] = useState('certified');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStoreId, setSelectedStoreId] = useState(() => {
    const paramId = searchParams.get('storeId');
    if (paramId) return String(paramId);
    return String(certifiedStores[0]?.id || stores[0]?.id || '1');
  });

  // Strictly the 6 editable official certificate fields (dates backed by native date pickers)
  const [certificateNo, setCertificateNo] = useState('');
  const [dateOfIssueInput, setDateOfIssueInput] = useState('');
  const [dateOfExpiryInput, setDateOfExpiryInput] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [storeAddress, setStoreAddress] = useState('');
  const [storeIdNo, setStoreIdNo] = useState('');

  const dateOfIssue = formatCertificateDate(dateOfIssueInput);
  const dateOfExpiry = formatCertificateDate(dateOfExpiryInput);

  const [isGenerating, setIsGenerating] = useState(false);
  const [latestIssued, setLatestIssued] = useState(null);
  const [issuedHistory, setIssuedHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    const paramId = searchParams.get('storeId');
    if (paramId) {
      setSelectedStoreId(String(paramId));
      const st = stores.find((s) => String(s.id) === String(paramId));
      if (st && st.status !== 'Passed' && !st.halalCertified) {
        setScopeFilter('all');
      }
    }
  }, [searchParams, stores]);

  const baseList = scopeFilter === 'certified' ? certifiedStores : stores;
  const displayList = baseList.filter((s) => {
    const q = searchQuery.toLowerCase();
    return (
      !q ||
      s.name?.toLowerCase().includes(q) ||
      s.branchCode?.toLowerCase().includes(q) ||
      s.postcode?.toLowerCase().includes(q) ||
      s.franchisee?.toLowerCase().includes(q)
    );
  });

  const currentStore =
    stores.find((s) => String(s.id) === String(selectedStoreId)) ||
    certifiedStores[0] ||
    stores[0];

  const loadStoreCertificates = useCallback(async (branchCode) => {
    if (!branchCode) {
      setIssuedHistory([]);
      setLatestIssued(null);
      return;
    }
    setLoadingHistory(true);
    try {
      const res = await api.getCertificates(String(branchCode));
      if (res?.success && Array.isArray(res.data)) {
        setIssuedHistory(res.data);
        setLatestIssued(res.data[0] || null);
      } else {
        setIssuedHistory([]);
        setLatestIssued(null);
      }
    } catch {
      setIssuedHistory([]);
      setLatestIssued(null);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  // Pre-populate the 6 editable fields whenever the selected store changes
  useEffect(() => {
    if (!currentStore) return;
    const today = new Date();
    const nextYear = new Date(today);
    nextYear.setFullYear(today.getFullYear() + 1);

    setCertificateNo(buildDefaultCertNo(currentStore));
    setDateOfIssueInput(toDateInputValue(currentStore.lastAuditDate, today));
    setDateOfExpiryInput(toDateInputValue(currentStore.nextAuditDueDate, nextYear));
    setCompanyName(buildDefaultCompanyName(currentStore, franchisees));
    setStoreAddress(buildDefaultStoreAddress(currentStore));
    setStoreIdNo(String(currentStore.branchCode || currentStore.id || ''));

    loadStoreCertificates(currentStore.branchCode || currentStore.id);
  }, [currentStore, franchisees, loadStoreCertificates]);

  if (!currentStore) return null;

  const isCertified = currentStore.status === 'Passed' || currentStore.halalCertified;
  const previewQrUrl = latestIssued?.pdfUrl || buildCertificateVerifyUrl('PREVIEW');

  const handleGenerateProtectedPdf = async () => {
    if (
      !certificateNo.trim() ||
      !dateOfIssue.trim() ||
      !dateOfExpiry.trim() ||
      !companyName.trim() ||
      !storeAddress.trim() ||
      !storeIdNo.trim()
    ) {
      toast.error('Please fill in all 6 editable certificate fields.');
      return;
    }

    setIsGenerating(true);
    try {
      const res = await api.generateCertificate({
        certificateNo: certificateNo.trim(),
        dateOfIssue: dateOfIssue.trim(),
        dateOfExpiry: dateOfExpiry.trim(),
        companyName: companyName.trim(),
        storeAddress: storeAddress.trim(),
        storeIdNo: storeIdNo.trim(),
        issuedBy: currentUser?.name || currentUser?.username || 'HFA Admin'
      });

      if (res?.success && res?.data) {
        setLatestIssued(res.data);
        setIssuedHistory((prev) => [res.data, ...prev]);
        toast.success('Protected Halal Certificate PDF generated and stored securely!');
      } else {
        toast.error(res?.error || 'Failed to generate protected certificate PDF.');
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to generate protected certificate PDF.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="page-shell">
      {/* Executive Header - Hidden on Print */}
      <div className="dash-header no-print">
        <div>
          <h1 className="dash-title">Certificate List</h1>
          <div className="dash-subtitle">
            <span>
              {certifiedStores.length} certified KFC stores &bull; Official edit-protected PDF generator
            </span>
          </div>
        </div>

        <div className="dash-controls" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleGenerateProtectedPdf}
            disabled={isGenerating}
            className="btn btn-primary btn-sm"
            style={{ height: 36, padding: '0 16px', backgroundColor: '#1b7a43', borderColor: '#1b7a43' }}
          >
            {isGenerating ? <Loader2 size={15} className="animate-spin" /> : <CloudUpload size={15} />}
            <span>{isGenerating ? 'Generating Protected PDF...' : 'Generate Protected PDF'}</span>
          </button>

          {latestIssued?.pdfUrl && (
            <a
              href={latestIssued.pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary btn-sm"
              style={{ height: 36, padding: '0 14px', textDecoration: 'none' }}
            >
              <ExternalLink size={14} />
              <span>Open Latest PDF</span>
            </a>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="btn btn-secondary btn-sm"
            style={{ height: 36, padding: '0 14px' }}
          >
            <Printer size={15} />
            <span>Print</span>
          </button>
        </div>
      </div>

      {/* 2-Column Workspace: Left Branch Picker + Right Editable Official Certificate */}
      <div className="cert-workspace-grid">
        {/* Left Branch Selector Rail */}
        <div
          className="page-surface no-print cert-picker-rail"
          style={{ display: 'flex', flexDirection: 'column', maxHeight: '1080px' }}
        >
          <div
            style={{
              padding: '14px',
              borderBottom: '1px solid #f1f5f9',
              display: 'flex',
              flexDirection: 'column',
              gap: 10
            }}
          >
            <div className="segmented-tabs" style={{ width: '100%' }}>
              <button
                type="button"
                onClick={() => setScopeFilter('certified')}
                className={`segmented-tab ${scopeFilter === 'certified' ? 'active' : ''}`}
                style={{ flex: 1, justifyContent: 'center', fontSize: '12px' }}
              >
                <CheckCircle2 size={13} color="#059669" />
                <span>Certified ({certifiedStores.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setScopeFilter('all')}
                className={`segmented-tab ${scopeFilter === 'all' ? 'active' : ''}`}
                style={{ flex: 1, justifyContent: 'center', fontSize: '12px' }}
              >
                <span>All ({stores.length})</span>
              </button>
            </div>

            <div className="search-input-wrapper">
              <Search className="search-icon" size={14} />
              <input
                type="text"
                placeholder="Search branch code or store..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="search-input"
                style={{ padding: '8px 10px 8px 34px', fontSize: '12.5px' }}
              />
            </div>
          </div>

          <div style={{ overflowY: 'auto', flex: 1, padding: '6px' }}>
            {displayList.length === 0 ? (
              <div className="empty-state" style={{ padding: '28px 12px' }}>
                No matching stores found.
              </div>
            ) : (
              displayList.map((s, idx) => {
                const selected = String(s.id) === String(currentStore.id);
                const passed = s.status === 'Passed' || s.halalCertified;
                return (
                  <div
                    key={`cert-st-${s.id}-${idx}`}
                    onClick={() => setSelectedStoreId(String(s.id))}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 9,
                      marginBottom: 3,
                      cursor: 'pointer',
                      background: selected ? '#ecfdf5' : 'transparent',
                      borderLeft: selected ? '3px solid #059669' : '3px solid transparent',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6
                      }}
                    >
                      <span className="code-chip" style={{ fontSize: '10.5px', padding: '2px 6px' }}>
                        {s.branchCode}
                      </span>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: '11px',
                          fontWeight: 600,
                          color: passed ? '#059669' : '#d97706'
                        }}
                      >
                        {passed ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                        {passed ? 'Certified' : s.status}
                      </span>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: '13px', color: '#0f172a', marginTop: 5 }}>
                      {s.name}
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#64748b' }}>
                      {s.franchisee} &bull; {s.postcode}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Panel: 6 Editable Fields + Issued History + Official A4 Certificate */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0 }}>
          {!isCertified && (
            <div
              className="no-print"
              style={{
                padding: '10px 14px',
                borderRadius: 10,
                background: '#fffbeb',
                border: '1px solid #fde68a',
                color: '#b45309',
                fontSize: '12.5px',
                fontWeight: 600
              }}
            >
              Notice: This branch currently holds status &ldquo;{currentStore.status}&rdquo;. Approve
              its inspection audit before issuing an official certificate.
            </div>
          )}

          {/* 6 Editable Fields Card */}
          <div
            className="page-surface no-print"
            style={{
              padding: '16px 18px',
              borderRadius: 12,
              background: '#ffffff',
              border: '1px solid #e2e8f0'
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                marginBottom: 12,
                paddingBottom: 10,
                borderBottom: '1px solid #f1f5f9'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 13.5, color: '#0f172a' }}>
                <Edit3 size={15} color="#1b7a43" />
                <span>Editable Certificate Details (Only 6 Fields)</span>
              </div>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 600,
                  color: '#166534',
                  background: '#dcfce7',
                  padding: '3px 9px',
                  borderRadius: 999,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4
                }}
              >
                <Lock size={11} />
                Edit-Protected PDF &bull; Private S3
              </span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                gap: 12
              }}
            >
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: '#334155' }}>
                Certificate No
                <input
                  type="text"
                  value={certificateNo}
                  onChange={(e) => setCertificateNo(e.target.value)}
                  className="form-input"
                  style={{ fontSize: 12.5 }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: '#334155' }}>
                Date Of Issue
                <input
                  type="date"
                  value={dateOfIssueInput}
                  onChange={(e) => setDateOfIssueInput(e.target.value)}
                  className="form-input"
                  style={{ fontSize: 12.5 }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: '#334155' }}>
                Date Of Expiry
                <input
                  type="date"
                  value={dateOfExpiryInput}
                  onChange={(e) => setDateOfExpiryInput(e.target.value)}
                  className="form-input"
                  style={{ fontSize: 12.5 }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: '#334155' }}>
                Company Name
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="form-input"
                  style={{ fontSize: 12.5 }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: '#334155' }}>
                Store Address
                <input
                  type="text"
                  value={storeAddress}
                  onChange={(e) => setStoreAddress(e.target.value)}
                  className="form-input"
                  style={{ fontSize: 12.5 }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: '#334155' }}>
                Store ID No
                <input
                  type="text"
                  value={storeIdNo}
                  onChange={(e) => setStoreIdNo(e.target.value)}
                  className="form-input"
                  style={{ fontSize: 12.5 }}
                />
              </label>
            </div>

            {/* Issued Certificates History for this Store */}
            {(loadingHistory || issuedHistory.length > 0) && (
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid #f1f5f9' }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: '#475569', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <FileCheck2 size={13} color="#1b7a43" />
                  <span>Issued Protected PDFs for Store #{currentStore.branchCode}</span>
                </div>
                {loadingHistory ? (
                  <div style={{ fontSize: 12, color: '#64748b' }}>Loading issued certificates...</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {issuedHistory.slice(0, 4).map((cert) => (
                      <div
                        key={cert.uniqueToken || cert._id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          padding: '7px 10px',
                          borderRadius: 8,
                          background: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          fontSize: 12
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <strong style={{ color: '#0f172a' }}>{cert.certificateNo}</strong>
                          <span style={{ color: '#64748b', marginLeft: 8 }}>
                            {cert.dateOfIssue} &rarr; {cert.dateOfExpiry}
                          </span>
                        </div>
                        <a
                          href={cert.pdfUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            color: '#1b7a43',
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            whiteSpace: 'nowrap',
                            textDecoration: 'none'
                          }}
                        >
                          <Lock size={12} />
                          <span>View PDF</span>
                          <ExternalLink size={12} />
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Exact Official HFA Halal Certificate Preview */}
          <div style={{ display: 'flex', justifyContent: 'center', overflowX: 'auto', paddingBottom: 16 }}>
            <HfaCertificateDocument
              certificateNo={certificateNo}
              dateOfIssue={dateOfIssue}
              dateOfExpiry={dateOfExpiry}
              companyName={companyName}
              storeAddress={storeAddress}
              storeIdNo={storeIdNo}
              qrUrl={previewQrUrl}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
