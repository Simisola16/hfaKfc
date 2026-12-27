import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useKfc } from '../context/KfcContext';
import api from '../lib/api';
import {
  HfaCertificateDocument,
  buildCertificateVerifyUrl,
  toDateInputValue,
  getDefaultExpiryDateInput,
  formatCertificateDate
} from '../components/certgenerator';
import {
  Printer,
  Search,
  CheckCircle2,
  Clock,
  CloudUpload,
  ExternalLink,
  Loader2,
  FileCheck2,
  Edit3,
  Layers,
  X,
  AlertCircle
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

  // Single Store Generate Modal state (Step 1: Franchisee -> Step 2: Store)
  const [showSingleModal, setShowSingleModal] = useState(false);
  const [modalFranchisee, setModalFranchisee] = useState('');
  const [modalStoreSearch, setModalStoreSearch] = useState('');
  const [modalStoreId, setModalStoreId] = useState('');
  const [modalCertNo, setModalCertNo] = useState('');
  const [modalIssueInput, setModalIssueInput] = useState('');
  const [modalExpiryInput, setModalExpiryInput] = useState('');
  const [modalCompanyName, setModalCompanyName] = useState('');
  const [modalStoreAddress, setModalStoreAddress] = useState('');
  const [modalStoreIdNo, setModalStoreIdNo] = useState('');

  // Bulk Generate Modal state
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkScope, setBulkScope] = useState('certified');
  const [bulkIssueInput, setBulkIssueInput] = useState(() => toDateInputValue(null, new Date()));
  const [bulkExpiryInput, setBulkExpiryInput] = useState(() => getDefaultExpiryDateInput());
  const [isBulkRunning, setIsBulkRunning] = useState(false);
  const [bulkProgress, setBulkProgress] = useState({ done: 0, total: 0, succeeded: 0, failed: 0 });
  const [bulkErrors, setBulkErrors] = useState([]);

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
    const issueIso = toDateInputValue(currentStore.lastAuditDate, today);

    setCertificateNo(buildDefaultCertNo(currentStore));
    setDateOfIssueInput(issueIso);
    setDateOfExpiryInput(getDefaultExpiryDateInput(issueIso));
    setCompanyName(buildDefaultCompanyName(currentStore, franchisees));
    setStoreAddress(buildDefaultStoreAddress(currentStore));
    setStoreIdNo(String(currentStore.branchCode || currentStore.id || ''));

    loadStoreCertificates(currentStore.branchCode || currentStore.id);
  }, [currentStore, franchisees, loadStoreCertificates]);

  if (!currentStore) return null;

  const isCertified = currentStore.status === 'Passed' || currentStore.halalCertified;
  const previewQrUrl = latestIssued?.pdfUrl || buildCertificateVerifyUrl('PREVIEW');

  const populateSingleModalForStore = useCallback(
    (storeObj) => {
      if (!storeObj) return;
      const today = new Date();
      const issueIso = toDateInputValue(storeObj.lastAuditDate, today);

      setModalStoreId(String(storeObj.id));
      setModalCertNo(buildDefaultCertNo(storeObj));
      setModalIssueInput(issueIso);
      setModalExpiryInput(getDefaultExpiryDateInput(issueIso));
      setModalCompanyName(buildDefaultCompanyName(storeObj, franchisees));
      setModalStoreAddress(buildDefaultStoreAddress(storeObj));
      setModalStoreIdNo(String(storeObj.branchCode || storeObj.id || ''));
    },
    [franchisees]
  );

  const openSingleGenerateModal = () => {
    setModalFranchisee('');
    setModalStoreSearch('');
    setModalStoreId('');
    setModalCertNo('');
    setModalIssueInput('');
    setModalExpiryInput('');
    setModalCompanyName('');
    setModalStoreAddress('');
    setModalStoreIdNo('');
    setShowSingleModal(true);
  };

  // Unique franchisees sorted alphabetically with store counts for the modal picker
  const franchiseOptions = React.useMemo(() => {
    const map = new Map();
    stores.forEach((s) => {
      const name = String(s.franchisee || s.franchiseeName || 'Independent').trim();
      map.set(name, (map.get(name) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [stores]);

  const modalFranchiseStores = React.useMemo(() => {
    if (!modalFranchisee) return [];
    const q = modalStoreSearch.trim().toLowerCase();
    return stores.filter((s) => {
      const sFran = String(s.franchisee || s.franchiseeName || 'Independent').trim();
      if (sFran !== modalFranchisee) return false;
      if (!q) return true;
      return (
        s.name?.toLowerCase().includes(q) ||
        String(s.branchCode || '').toLowerCase().includes(q) ||
        s.postcode?.toLowerCase().includes(q) ||
        s.address?.toLowerCase().includes(q)
      );
    });
  }, [stores, modalFranchisee, modalStoreSearch]);

  const handleConfirmSingleGenerate = async () => {
    const formattedIssue = formatCertificateDate(modalIssueInput);
    const formattedExpiry = formatCertificateDate(modalExpiryInput);
    if (
      !modalCertNo.trim() ||
      !formattedIssue ||
      !formattedExpiry ||
      !modalCompanyName.trim() ||
      !modalStoreAddress.trim() ||
      !modalStoreIdNo.trim()
    ) {
      toast.error('Please select a store and fill in all 6 certificate fields.');
      return;
    }

    const chosenStore = stores.find((s) => String(s.id) === String(modalStoreId));

    setIsGenerating(true);
    try {
      const res = await api.generateCertificate({
        certificateNo: modalCertNo.trim(),
        dateOfIssue: formattedIssue,
        dateOfExpiry: formattedExpiry,
        companyName: modalCompanyName.trim(),
        storeAddress: modalStoreAddress.trim(),
        storeIdNo: modalStoreIdNo.trim(),
        issuedBy: currentUser?.name || currentUser?.username || 'HFA Admin'
      });

      if (res?.success && res?.data) {
        if (chosenStore && String(chosenStore.id) !== String(selectedStoreId)) {
          setSelectedStoreId(String(chosenStore.id));
        }
        setCertificateNo(modalCertNo.trim());
        setDateOfIssueInput(modalIssueInput);
        setDateOfExpiryInput(modalExpiryInput);
        setCompanyName(modalCompanyName.trim());
        setStoreAddress(modalStoreAddress.trim());
        setStoreIdNo(modalStoreIdNo.trim());
        setLatestIssued(res.data);
        setIssuedHistory((prev) => [res.data, ...prev.filter((c) => c.uniqueToken !== res.data.uniqueToken)]);
        setShowSingleModal(false);
        toast.success(`Certificate generated for ${chosenStore?.name || modalStoreIdNo}!`);
      } else {
        toast.error(res?.error || 'Failed to generate certificate PDF.');
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to generate certificate PDF.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleBulkGenerate = async () => {
    const targetStores = bulkScope === 'certified' ? certifiedStores : stores;
    if (targetStores.length === 0) {
      toast.error('No stores available in the selected group.');
      return;
    }

    const formattedIssue = formatCertificateDate(bulkIssueInput);
    const formattedExpiry = formatCertificateDate(bulkExpiryInput);
    if (!formattedIssue || !formattedExpiry) {
      toast.error('Please select both Date Of Issue and Date Of Expiry.');
      return;
    }

    setIsBulkRunning(true);
    setBulkErrors([]);
    setBulkProgress({ done: 0, total: targetStores.length, succeeded: 0, failed: 0 });

    const BATCH_SIZE = 5;
    let done = 0;
    let succeeded = 0;
    let failed = 0;
    const allErrors = [];
    const issuedBy = currentUser?.name || currentUser?.username || 'HFA Admin';

    try {
      for (let i = 0; i < targetStores.length; i += BATCH_SIZE) {
        const batch = targetStores.slice(i, i + BATCH_SIZE).map((st) => ({
          certificateNo: buildDefaultCertNo(st),
          dateOfIssue: formattedIssue,
          dateOfExpiry: formattedExpiry,
          companyName: buildDefaultCompanyName(st, franchisees),
          storeAddress: buildDefaultStoreAddress(st) || st.name || 'United Kingdom',
          storeIdNo: String(st.branchCode || st.id || ''),
          issuedBy
        }));

        try {
          const res = await api.generateBulkCertificates({ items: batch, issuedBy });
          if (res?.success && res?.data) {
            succeeded += res.data.generatedCount || 0;
            failed += res.data.failedCount || 0;
            if (Array.isArray(res.data.failed) && res.data.failed.length > 0) {
              allErrors.push(...res.data.failed);
            }
          } else {
            failed += batch.length;
            allErrors.push({ storeIdNo: 'Batch', error: res?.error || 'Batch request failed' });
          }
        } catch (batchErr) {
          failed += batch.length;
          allErrors.push({ storeIdNo: 'Batch', error: batchErr?.message || 'Network error' });
        }

        done += batch.length;
        setBulkProgress({ done, total: targetStores.length, succeeded, failed });
        setBulkErrors([...allErrors]);
      }

      if (succeeded > 0) {
        toast.success(`Generated ${succeeded} certificate${succeeded === 1 ? '' : 's'} successfully!`);
        loadStoreCertificates(currentStore.branchCode || currentStore.id);
      }
      if (failed > 0) {
        toast.error(`${failed} store${failed === 1 ? '' : 's'} failed to generate.`);
      }
    } finally {
      setIsBulkRunning(false);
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
              {certifiedStores.length} certified KFC stores &bull; Official HFA Halal Certificate generator
            </span>
          </div>
        </div>

        <div className="dash-controls" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={openSingleGenerateModal}
            disabled={isGenerating || isBulkRunning}
            className="btn btn-primary btn-sm"
            style={{ height: 36, padding: '0 16px', backgroundColor: '#1b7a43', borderColor: '#1b7a43' }}
          >
            {isGenerating ? <Loader2 size={15} className="animate-spin" /> : <CloudUpload size={15} />}
            <span>{isGenerating ? 'Generating...' : 'Generate Certificate'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setBulkProgress({ done: 0, total: 0, succeeded: 0, failed: 0 });
              setBulkErrors([]);
              setShowBulkModal(true);
            }}
            disabled={isGenerating || isBulkRunning}
            className="btn btn-secondary btn-sm"
            style={{ height: 36, padding: '0 14px', borderColor: '#1b7a43', color: '#1b7a43', fontWeight: 700 }}
          >
            <Layers size={15} />
            <span>Generate All Certificates</span>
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
                <span>Editable Certificate Details — {currentStore.name}</span>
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
                <FileCheck2 size={11} />
                Official HFA Certificate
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
                  <span>Issued Certificates for Store #{currentStore.branchCode}</span>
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
                          <FileCheck2 size={12} />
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

      {/* Single Store Generate Certificate Modal */}
      {showSingleModal && (
        <div
          className="modal-backdrop no-print"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.58)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            zIndex: 1000
          }}
          onClick={() => {
            if (!isGenerating) setShowSingleModal(false);
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '16px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 25px 60px rgba(15, 23, 42, 0.28)',
              maxWidth: 560,
              width: '100%',
              maxHeight: '92vh',
              overflowY: 'auto',
              padding: '24px',
              color: '#0f172a'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid #f1f5f9' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <CloudUpload size={18} color="#1b7a43" />
                <h2 style={{ margin: 0, fontSize: 16.5, fontWeight: 700, color: '#0f172a' }}>
                  Generate Certificate for Store
                </h2>
              </div>
              {!isGenerating && (
                <button
                  type="button"
                  onClick={() => setShowSingleModal(false)}
                  style={{ background: '#f1f5f9', border: 'none', borderRadius: 8, cursor: 'pointer', color: '#475569', padding: 6, display: 'flex' }}
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
              {/* Step 1: Select Franchisee */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: '#1e293b' }}>
                  1. Select Franchisee
                </label>
                <select
                  value={modalFranchisee}
                  disabled={isGenerating}
                  onChange={(e) => {
                    const nextFran = e.target.value;
                    setModalFranchisee(nextFran);
                    setModalStoreSearch('');
                    setModalStoreId('');
                    setModalCertNo('');
                    setModalIssueInput('');
                    setModalExpiryInput('');
                    setModalCompanyName('');
                    setModalStoreAddress('');
                    setModalStoreIdNo('');
                  }}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: 9,
                    border: '1px solid #1b7a43',
                    backgroundColor: '#ffffff',
                    fontSize: 13,
                    fontWeight: 600,
                    color: '#0f172a',
                    boxSizing: 'border-box'
                  }}
                >
                  <option value="">-- Choose a Franchisee ({franchiseOptions.length}) --</option>
                  {franchiseOptions.map((f) => (
                    <option key={f.name} value={f.name}>
                      {f.name} ({f.count} {f.count === 1 ? 'store' : 'stores'})
                    </option>
                  ))}
                </select>
              </div>

              {/* Step 2: Select Store under chosen Franchisee */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: '#1e293b' }}>
                  2. Select KFC Store
                </label>
                {modalFranchisee && (
                  <div style={{ position: 'relative' }}>
                    <Search size={14} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                    <input
                      type="text"
                      placeholder={`Filter stores under ${modalFranchisee}...`}
                      value={modalStoreSearch}
                      onChange={(e) => setModalStoreSearch(e.target.value)}
                      disabled={isGenerating}
                      style={{
                        width: '100%',
                        padding: '8px 12px 8px 32px',
                        borderRadius: 9,
                        border: '1px solid #cbd5e1',
                        backgroundColor: '#f8fafc',
                        fontSize: 12.5,
                        color: '#0f172a',
                        boxSizing: 'border-box'
                      }}
                    />
                  </div>
                )}
                <select
                  value={modalStoreId}
                  disabled={isGenerating || !modalFranchisee}
                  onChange={(e) => {
                    const chosen = stores.find((s) => String(s.id) === String(e.target.value));
                    if (chosen) {
                      populateSingleModalForStore(chosen);
                    } else {
                      setModalStoreId('');
                    }
                  }}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: 9,
                    border: modalFranchisee ? '1px solid #1b7a43' : '1px solid #cbd5e1',
                    backgroundColor: modalFranchisee ? '#ffffff' : '#f1f5f9',
                    fontSize: 13,
                    fontWeight: 600,
                    color: modalFranchisee ? '#0f172a' : '#64748b',
                    boxSizing: 'border-box',
                    cursor: modalFranchisee ? 'pointer' : 'not-allowed'
                  }}
                >
                  <option value="">
                    {!modalFranchisee
                      ? 'Select a franchisee first...'
                      : `-- Choose a Store (${modalFranchiseStores.length} available) --`}
                  </option>
                  {modalFranchiseStores.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      #{s.branchCode} — {s.name}{s.postcode ? ` (${s.postcode})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* 6 Editable Fields (shown once a store is selected) */}
              {modalStoreId && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, paddingTop: 4, borderTop: '1px solid #f1f5f9' }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: '#334155', gridColumn: '1 / -1' }}>
                    Certificate No
                    <input
                      type="text"
                      disabled={isGenerating}
                      value={modalCertNo}
                      onChange={(e) => setModalCertNo(e.target.value)}
                      style={{ width: '100%', padding: '8px 11px', borderRadius: 9, border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontSize: 12.5, color: '#0f172a', boxSizing: 'border-box' }}
                    />
                  </label>

                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: '#334155' }}>
                    Date Of Issue
                    <input
                      type="date"
                      disabled={isGenerating}
                      value={modalIssueInput}
                      onChange={(e) => setModalIssueInput(e.target.value)}
                      style={{ width: '100%', padding: '8px 11px', borderRadius: 9, border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontSize: 12.5, color: '#0f172a', boxSizing: 'border-box' }}
                    />
                  </label>

                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: '#334155' }}>
                    Date Of Expiry
                    <input
                      type="date"
                      disabled={isGenerating}
                      value={modalExpiryInput}
                      onChange={(e) => setModalExpiryInput(e.target.value)}
                      style={{ width: '100%', padding: '8px 11px', borderRadius: 9, border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontSize: 12.5, color: '#0f172a', boxSizing: 'border-box' }}
                    />
                  </label>

                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: '#334155', gridColumn: '1 / -1' }}>
                    Company Name
                    <input
                      type="text"
                      disabled={isGenerating}
                      value={modalCompanyName}
                      onChange={(e) => setModalCompanyName(e.target.value)}
                      style={{ width: '100%', padding: '8px 11px', borderRadius: 9, border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontSize: 12.5, color: '#0f172a', boxSizing: 'border-box' }}
                    />
                  </label>

                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: '#334155', gridColumn: '1 / -1' }}>
                    Store Address
                    <input
                      type="text"
                      disabled={isGenerating}
                      value={modalStoreAddress}
                      onChange={(e) => setModalStoreAddress(e.target.value)}
                      style={{ width: '100%', padding: '8px 11px', borderRadius: 9, border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontSize: 12.5, color: '#0f172a', boxSizing: 'border-box' }}
                    />
                  </label>

                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: '#334155' }}>
                    Store ID No
                    <input
                      type="text"
                      disabled={isGenerating}
                      value={modalStoreIdNo}
                      onChange={(e) => setModalStoreIdNo(e.target.value)}
                      style={{ width: '100%', padding: '8px 11px', borderRadius: 9, border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontSize: 12.5, color: '#0f172a', boxSizing: 'border-box' }}
                    />
                  </label>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8, paddingTop: 12, borderTop: '1px solid #f1f5f9' }}>
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => setShowSingleModal(false)}
                  className="btn btn-secondary btn-sm"
                  style={{ height: 38, padding: '0 16px' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isGenerating || !modalStoreId}
                  onClick={handleConfirmSingleGenerate}
                  className="btn btn-primary btn-sm"
                  style={{
                    height: 38,
                    padding: '0 18px',
                    backgroundColor: '#1b7a43',
                    borderColor: '#1b7a43',
                    opacity: !modalStoreId ? 0.55 : 1,
                    cursor: !modalStoreId ? 'not-allowed' : 'pointer'
                  }}
                >
                  {isGenerating ? <Loader2 size={15} className="animate-spin" /> : <CloudUpload size={15} />}
                  <span>{isGenerating ? 'Generating...' : 'Generate Certificate'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Generate Certificates Modal */}
      {showBulkModal && (
        <div
          className="modal-backdrop no-print"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.58)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            zIndex: 1000
          }}
          onClick={() => {
            if (!isBulkRunning) setShowBulkModal(false);
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '16px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 25px 60px rgba(15, 23, 42, 0.28)',
              maxWidth: 490,
              width: '100%',
              padding: '24px',
              color: '#0f172a'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, paddingBottom: 12, borderBottom: '1px solid #f1f5f9' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Layers size={18} color="#1b7a43" />
                <h2 style={{ margin: 0, fontSize: 16.5, fontWeight: 700, color: '#0f172a' }}>
                  Generate All Certificates
                </h2>
              </div>
              {!isBulkRunning && (
                <button
                  type="button"
                  onClick={() => setShowBulkModal(false)}
                  style={{ background: '#f1f5f9', border: 'none', borderRadius: 8, cursor: 'pointer', color: '#475569', padding: 6, display: 'flex' }}
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            <p style={{ fontSize: 13, color: '#475569', margin: '0 0 16px 0', lineHeight: 1.55 }}>
              Generate official HFA Halal Certificates with unique QR codes for every store in the selected group at once.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#1e293b', marginBottom: 6 }}>
                  Stores to Include
                </div>
                <div className="segmented-tabs" style={{ width: '100%' }}>
                  <button
                    type="button"
                    disabled={isBulkRunning}
                    onClick={() => setBulkScope('certified')}
                    className={`segmented-tab ${bulkScope === 'certified' ? 'active' : ''}`}
                    style={{ flex: 1, justifyContent: 'center', fontSize: 12.5 }}
                  >
                    Certified Stores ({certifiedStores.length})
                  </button>
                  <button
                    type="button"
                    disabled={isBulkRunning}
                    onClick={() => setBulkScope('all')}
                    className={`segmented-tab ${bulkScope === 'all' ? 'active' : ''}`}
                    style={{ flex: 1, justifyContent: 'center', fontSize: 12.5 }}
                  >
                    All Stores ({stores.length})
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12, fontWeight: 600, color: '#334155' }}>
                  Date Of Issue
                  <input
                    type="date"
                    disabled={isBulkRunning}
                    value={bulkIssueInput}
                    onChange={(e) => setBulkIssueInput(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '9px 11px',
                      borderRadius: 9,
                      border: '1px solid #cbd5e1',
                      backgroundColor: '#ffffff',
                      fontSize: 13,
                      color: '#0f172a',
                      boxSizing: 'border-box'
                    }}
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12, fontWeight: 600, color: '#334155' }}>
                  Date Of Expiry
                  <input
                    type="date"
                    disabled={isBulkRunning}
                    value={bulkExpiryInput}
                    onChange={(e) => setBulkExpiryInput(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '9px 11px',
                      borderRadius: 9,
                      border: '1px solid #cbd5e1',
                      backgroundColor: '#ffffff',
                      fontSize: 13,
                      color: '#0f172a',
                      boxSizing: 'border-box'
                    }}
                  />
                </label>
              </div>

              {bulkProgress.total > 0 && (
                <div
                  style={{
                    padding: '12px',
                    borderRadius: 10,
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 600, color: '#0f172a', marginBottom: 6 }}>
                    <span>
                      {isBulkRunning
                        ? `Generating ${bulkProgress.done} of ${bulkProgress.total}...`
                        : `Completed ${bulkProgress.done} of ${bulkProgress.total}`}
                    </span>
                    <span style={{ color: '#1b7a43' }}>
                      {Math.round((bulkProgress.done / bulkProgress.total) * 100)}%
                    </span>
                  </div>
                  <div style={{ width: '100%', height: 8, background: '#e2e8f0', borderRadius: 999, overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${Math.round((bulkProgress.done / bulkProgress.total) * 100)}%`,
                        height: '100%',
                        background: '#1b7a43',
                        transition: 'width 0.25s ease'
                      }}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 14, fontSize: 11.5, marginTop: 8 }}>
                    <span style={{ color: '#15803d', fontWeight: 600 }}>
                      Succeeded: {bulkProgress.succeeded}
                    </span>
                    {bulkProgress.failed > 0 && (
                      <span style={{ color: '#dc2626', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <AlertCircle size={12} />
                        Failed: {bulkProgress.failed}
                      </span>
                    )}
                  </div>
                  {bulkErrors.length > 0 && (
                    <div style={{ marginTop: 8, maxHeight: 90, overflowY: 'auto', fontSize: 11, color: '#b91c1c' }}>
                      {bulkErrors.slice(0, 5).map((e, i) => (
                        <div key={i}>
                          Store {e.storeIdNo}: {e.error}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
                <button
                  type="button"
                  disabled={isBulkRunning}
                  onClick={() => setShowBulkModal(false)}
                  className="btn btn-secondary btn-sm"
                  style={{ height: 36, padding: '0 14px' }}
                >
                  {bulkProgress.total > 0 && !isBulkRunning ? 'Done' : 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={isBulkRunning}
                  onClick={handleBulkGenerate}
                  className="btn btn-primary btn-sm"
                  style={{ height: 36, padding: '0 16px', backgroundColor: '#1b7a43', borderColor: '#1b7a43' }}
                >
                  {isBulkRunning ? <Loader2 size={15} className="animate-spin" /> : <Layers size={15} />}
                  <span>
                    {isBulkRunning
                      ? 'Generating...'
                      : `Generate ${(bulkScope === 'certified' ? certifiedStores : stores).length} Certificates`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
