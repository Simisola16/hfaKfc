import React, { useState, useEffect, useMemo } from 'react';
import QRCode from 'qrcode';
import toast from 'react-hot-toast';
import {
  Printer,
  RefreshCw,
  QrCode,
  ShieldCheck,
  Copy,
  Check,
  Lock,
  ExternalLink,
  Loader2,
  CloudUpload
} from 'lucide-react';
import api from '../lib/api';

/**
 * Generates a deterministic, URL-safe unique filename key for a store certificate
 * so the QR code embedded inside the PDF points directly to its AWS S3 PDF URL.
 */
export function buildCertificatePdfKey({ certificateNo, storeIdNo, uniqueToken }) {
  const safeCert = String(certificateNo || 'CERT')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toUpperCase();
  const safeStore = String(storeIdNo || 'STORE')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '');
  const token = String(uniqueToken || '').trim();
  return `certificates/${safeCert}-${safeStore}${token ? `-${token}` : ''}.pdf`;
}

export function buildCertificateVerifyUrl(uniqueToken) {
  const rawApi = (import.meta.env.VITE_API_URL || 'https://hfakfc-backend.onrender.com/api').trim().replace(/\/+$/, '');
  const apiBase = /\/api$/i.test(rawApi) ? rawApi : `${rawApi}/api`;
  const token = String(uniqueToken || 'PREVIEW').trim().toUpperCase();
  return `${apiBase}/certificates/verify/${token}`;
}

export function toDateInputValue(raw, fallbackDate = new Date()) {
  if (raw) {
    const str = String(raw).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const parsed = new Date(str);
    if (!Number.isNaN(parsed.getTime())) {
      const y = parsed.getFullYear();
      const m = String(parsed.getMonth() + 1).padStart(2, '0');
      const d = String(parsed.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }
  const y = fallbackDate.getFullYear();
  const m = String(fallbackDate.getMonth() + 1).padStart(2, '0');
  const d = String(fallbackDate.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDefaultExpiryDateInput(issueRaw = null) {
  const issueIso = toDateInputValue(issueRaw, new Date());
  const issueYear = Number(issueIso.slice(0, 4)) || new Date().getFullYear();
  return `${issueYear + 1}-02-15`;
}

export function formatCertificateDate(raw) {
  if (!raw) return '';
  const str = String(raw).trim();
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const dateObj = isoMatch
    ? new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]))
    : new Date(str);
  if (Number.isNaN(dateObj.getTime())) return str;
  return dateObj.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
}

export function generateUniqueCertToken() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().split('-')[0].toUpperCase();
  }
  return Math.random().toString(36).slice(2, 10).toUpperCase();
}

/**
 * Official HFA Halal Certificate — A4 Portrait Document Renderer
 * Only the 6 authorized fields + auto-generated unique QR code are dynamic.
 */
export function HfaCertificateDocument({
  certificateNo = 'KFC-1ST/BU/300125/QR8713',
  dateOfIssue = '30 January 2025',
  dateOfExpiry = '15 February 2026',
  companyName = '1st Rate Investment Ltd t/a Kentucky Fried Chicken',
  storeAddress = 'North Valley Road, Valley Business Park, Colne BB8 9DR',
  storeIdNo = '8713',
  qrUrl = '',
  className = ''
}) {
  const [qrDataUrl, setQrDataUrl] = useState('');

  useEffect(() => {
    let active = true;
    const targetUrl = qrUrl || buildCertificateVerifyUrl('PREVIEW');

    QRCode.toDataURL(targetUrl, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 240,
      color: {
        dark: '#111111',
        light: '#ffffff'
      }
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [qrUrl, certificateNo, storeIdNo]);

  // Exact official PDF page is 595 x 842 pt; render at 1.25x scale (743.75 x 1052.5 px)
  const scale = 1.25;
  const pageW = 595 * scale;
  const pageH = 842 * scale;

  return (
    <div
      className={`hfa-cert-sheet ${className}`}
      style={{
        width: `${pageW}px`,
        height: `${pageH}px`,
        backgroundColor: '#ffffff',
        position: 'relative',
        fontFamily: 'Arial, Helvetica, sans-serif',
        color: '#111111',
        boxShadow: '0 20px 50px rgba(15, 23, 42, 0.16)',
        overflow: 'hidden',
        userSelect: 'text'
      }}
    >
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 0;
          }
          body * {
            visibility: hidden;
          }
          .hfa-cert-sheet,
          .hfa-cert-sheet * {
            visibility: visible;
          }
          .hfa-cert-sheet {
            position: fixed !important;
            left: 0 !important;
            top: 0 !important;
            width: 210mm !important;
            height: 297mm !important;
            margin: 0 !important;
            box-shadow: none !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>

      {/* Official 300-DPI HFA Certificate Background Template */}
      <img
        src="/hfa-cert-template.jpg"
        alt="Official HFA Halal Certificate Template"
        style={{
          position: 'absolute',
          left: `${(33.14 / 595) * 100}%`,
          top: `${(28.5 / 842) * 100}%`,
          width: `${(533.11 / 595) * 100}%`,
          height: `${(770.7 / 842) * 100}%`,
          objectFit: 'fill',
          pointerEvents: 'none',
          userSelect: 'none'
        }}
      />

      {/* Editable Certificate No */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: `${(224.2 / 842) * 100}%`,
          textAlign: 'center',
          fontFamily: '"Times New Roman", Times, Georgia, serif',
          fontSize: `${10.6 * scale}px`,
          lineHeight: 1.2
        }}
      >
        <span style={{ color: '#1b7a43' }}>Certificate No: </span>
        <span style={{ color: '#111111' }}>{certificateNo}</span>
      </div>

      {/* Editable Date Of Issue & Date Of Expiry */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: `${(244.5 / 842) * 100}%`,
          textAlign: 'center',
          fontFamily: '"Times New Roman", Times, Georgia, serif',
          fontSize: `${10.6 * scale}px`,
          lineHeight: 1.2
        }}
      >
        <span style={{ color: '#1b7a43' }}>Date Of Issue: </span>
        <span style={{ color: '#111111' }}>{dateOfIssue}</span>
        <span style={{ display: 'inline-block', width: `${22 * scale}px` }} />
        <span style={{ color: '#1b7a43' }}>Date Of Expiry: </span>
        <span style={{ color: '#111111' }}>{dateOfExpiry}</span>
      </div>

      {/* Editable Store Details Table (exact official placement) */}
      <div
        style={{
          position: 'absolute',
          left: `${(62.69 / 595) * 100}%`,
          width: `${((532.3 - 62.69) / 595) * 100}%`,
          top: `${(373.0 / 842) * 100}%`,
          fontFamily: 'Arial, Helvetica, sans-serif',
          fontSize: `${9.6 * scale}px`,
          lineHeight: 1.28,
          color: '#111111'
        }}
      >
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <tbody>
            <tr style={{ borderBottom: '1px solid #2c332d' }}>
              <td style={{ width: `${76.3 * scale}px`, padding: '1.5px 4px 2px 0', whiteSpace: 'nowrap', verticalAlign: 'top' }}>
                Company Name:
              </td>
              <td style={{ padding: '1.5px 0 2px 0', verticalAlign: 'top' }}>{companyName}</td>
            </tr>
            <tr style={{ borderBottom: '1px solid #2c332d' }}>
              <td style={{ width: `${76.3 * scale}px`, padding: '2px 4px 2px 0', whiteSpace: 'nowrap', verticalAlign: 'top' }}>
                Store Address:
              </td>
              <td style={{ padding: '2px 0 2px 0', verticalAlign: 'top' }}>{storeAddress}</td>
            </tr>
            <tr style={{ borderBottom: '1px solid #2c332d' }}>
              <td style={{ width: `${76.3 * scale}px`, padding: '2px 4px 2px 0', whiteSpace: 'nowrap', verticalAlign: 'top' }}>
                Store ID No:
              </td>
              <td style={{ padding: '2px 0 2px 0', verticalAlign: 'top' }}>{storeIdNo}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Auto-Generated Unique QR Code (exact official placement) */}
      <div
        style={{
          position: 'absolute',
          left: `${(49.5 / 595) * 100}%`,
          top: `${(721.7 / 842) * 100}%`,
          width: `${(48.4 / 595) * 100}%`,
          height: `${(48.4 / 842) * 100}%`,
          backgroundColor: '#ffffff',
          padding: '1.5px',
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }}
        title={qrUrl || 'Unique Certificate Verification QR Code'}
      >
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt={`QR Code for ${certificateNo}`}
            style={{ width: '100%', height: '100%', display: 'block', imageRendering: 'pixelated' }}
          />
        ) : (
          <QrCode size={32} color="#1b7a43" />
        )}
      </div>
    </div>
  );
}

/**
 * Interactive Certificate Generator Studio
 * Allows editing ONLY the 6 permitted fields while auto-generating a unique QR code URL.
 */
export default function CertGenerator({ initialValues = {} }) {
  const [certificateNo, setCertificateNo] = useState(
    initialValues.certificateNo || 'KFC-1ST/BU/300125/QR8713'
  );
  const [dateOfIssueInput, setDateOfIssueInput] = useState(() =>
    toDateInputValue(initialValues.dateOfIssue, new Date())
  );
  const [dateOfExpiryInput, setDateOfExpiryInput] = useState(() =>
    initialValues.dateOfExpiry
      ? toDateInputValue(initialValues.dateOfExpiry)
      : getDefaultExpiryDateInput(initialValues.dateOfIssue)
  );
  const dateOfIssue = useMemo(() => formatCertificateDate(dateOfIssueInput), [dateOfIssueInput]);
  const dateOfExpiry = useMemo(() => formatCertificateDate(dateOfExpiryInput), [dateOfExpiryInput]);
  const [companyName, setCompanyName] = useState(
    initialValues.companyName || '1st Rate Investment Ltd t/a Kentucky Fried Chicken'
  );
  const [storeAddress, setStoreAddress] = useState(
    initialValues.storeAddress || 'North Valley Road, Valley Business Park, Colne BB8 9DR'
  );
  const [storeIdNo, setStoreIdNo] = useState(initialValues.storeIdNo || '8713');
  const [uniqueToken, setUniqueToken] = useState(() => generateUniqueCertToken());
  const [copied, setCopied] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedCert, setGeneratedCert] = useState(null);

  const qrUrl = useMemo(
    () => generatedCert?.pdfUrl || buildCertificateVerifyUrl(uniqueToken),
    [generatedCert, uniqueToken]
  );

  const handleGenerateProtectedPdf = async () => {
    if (!certificateNo.trim() || !dateOfIssue.trim() || !dateOfExpiry.trim() || !companyName.trim() || !storeAddress.trim() || !storeIdNo.trim()) {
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
        storeIdNo: storeIdNo.trim()
      });

      if (res?.success && res?.data) {
        setGeneratedCert(res.data);
        toast.success('Halal Certificate PDF generated and saved successfully!');
      } else {
        toast.error(res?.error || 'Failed to generate certificate PDF.');
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to generate certificate PDF.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopyUrl = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(qrUrl).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      });
    }
  };

  return (
    <div className="page-shell" style={{ padding: '20px', maxWidth: '1380px', margin: '0 auto' }}>
      <div
        className="no-print"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          marginBottom: '20px'
        }}
      >
        <div>
          <h1 className="dash-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldCheck size={22} color="#1b7a43" />
            <span>HFA Halal Certificate Designer</span>
          </h1>
          <p className="dash-subtitle">
            Only the 6 store &amp; certificate fields are editable. Unique QR code is auto-generated for AWS S3 PDF verification.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
          <button
            type="button"
            onClick={() => {
              setGeneratedCert(null);
              setUniqueToken(generateUniqueCertToken());
            }}
            className="btn btn-secondary btn-sm"
            style={{ height: 38, padding: '0 14px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <RefreshCw size={14} />
            <span>New QR Token</span>
          </button>
          <button
            type="button"
            onClick={handleGenerateProtectedPdf}
            disabled={isGenerating}
            className="btn btn-primary btn-sm"
            style={{
              height: 38,
              padding: '0 16px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              backgroundColor: '#1b7a43',
              borderColor: '#1b7a43'
            }}
          >
            {isGenerating ? <Loader2 size={15} className="animate-spin" /> : <CloudUpload size={15} />}
            <span>{isGenerating ? 'Generating PDF...' : 'Generate Certificate'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="btn btn-secondary btn-sm"
            style={{ height: 38, padding: '0 14px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Printer size={15} />
            <span>Print Preview</span>
          </button>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(300px, 370px) 1fr',
          gap: '24px',
          alignItems: 'start'
        }}
      >
        {/* Left: Strictly 6 Editable Fields + Auto QR Info */}
        <div
          className="page-surface no-print"
          style={{
            padding: '20px',
            borderRadius: '14px',
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px'
          }}
        >
          <div style={{ borderBottom: '1px solid #f1f5f9', paddingBottom: '10px' }}>
            <h2 style={{ fontSize: '15px', fontWeight: 700, color: '#0f172a', margin: 0 }}>
              Editable Certificate Fields
            </h2>
            <p style={{ fontSize: '12px', color: '#64748b', margin: '4px 0 0 0' }}>
              All other HFA clauses, signatures, and legal footer text are locked.
            </p>
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '12.5px', fontWeight: 600, color: '#334155' }}>
            Certificate No
            <input
              type="text"
              value={certificateNo}
              onChange={(e) => setCertificateNo(e.target.value)}
              className="form-input"
              placeholder="e.g. KFC-1ST/BU/300125/QR8713"
            />
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '12.5px', fontWeight: 600, color: '#334155' }}>
              Date Of Issue
              <input
                type="date"
                value={dateOfIssueInput}
                onChange={(e) => setDateOfIssueInput(e.target.value)}
                className="form-input"
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '12.5px', fontWeight: 600, color: '#334155' }}>
              Date Of Expiry
              <input
                type="date"
                value={dateOfExpiryInput}
                onChange={(e) => setDateOfExpiryInput(e.target.value)}
                className="form-input"
              />
            </label>
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '12.5px', fontWeight: 600, color: '#334155' }}>
            Company Name
            <input
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="form-input"
              placeholder="1st Rate Investment Ltd t/a Kentucky Fried Chicken"
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '12.5px', fontWeight: 600, color: '#334155' }}>
            Store Address
            <textarea
              rows={2}
              value={storeAddress}
              onChange={(e) => setStoreAddress(e.target.value)}
              className="form-input"
              placeholder="North Valley Road, Valley Business Park, Colne BB8 9DR"
              style={{ resize: 'vertical' }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '12.5px', fontWeight: 600, color: '#334155' }}>
            Store ID No
            <input
              type="text"
              value={storeIdNo}
              onChange={(e) => setStoreIdNo(e.target.value)}
              className="form-input"
              placeholder="8713"
            />
          </label>

          {/* Auto-generated Unique QR Target */}
          <div
            style={{
              marginTop: '6px',
              padding: '12px',
              borderRadius: '10px',
              backgroundColor: '#f0fdf4',
              border: '1px solid #bbf7d0'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
              <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#166534', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <QrCode size={13} />
                Auto-Generated Unique QR Target
              </span>
              <button
                type="button"
                onClick={handleCopyUrl}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: '#15803d',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3
                }}
              >
                {copied ? <Check size={12} /> : <Copy size={12} />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <div
              style={{
                fontSize: '11px',
                color: '#14532d',
                wordBreak: 'break-all',
                fontFamily: 'monospace',
                lineHeight: 1.45
              }}
            >
              {qrUrl}
            </div>
            {generatedCert?.pdfUrl && (
              <div
                style={{
                  marginTop: '10px',
                  paddingTop: '10px',
                  borderTop: '1px solid #bbf7d0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px'
                }}
              >
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    color: '#166534',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4
                  }}
                >
                  <ShieldCheck size={12} />
                  Certificate PDF Ready ({generatedCert.sizeKB} KB)
                </span>
                <a
                  href={generatedCert.pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    fontSize: '11.5px',
                    fontWeight: 700,
                    color: '#1b7a43',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    textDecoration: 'underline'
                  }}
                >
                  <span>Open PDF</span>
                  <ExternalLink size={12} />
                </a>
              </div>
            )}
          </div>
        </div>

        {/* Right: Live A4 Certificate Preview */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            overflowX: 'auto',
            paddingBottom: '20px'
          }}
        >
          <HfaCertificateDocument
            certificateNo={certificateNo}
            dateOfIssue={dateOfIssue}
            dateOfExpiry={dateOfExpiry}
            companyName={companyName}
            storeAddress={storeAddress}
            storeIdNo={storeIdNo}
            qrUrl={qrUrl}
          />
        </div>
      </div>
    </div>
  );
}
