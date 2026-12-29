import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useKfc } from '../context/KfcContext';
import Pagination from '../components/Pagination';
import {
  buildAuditorActivitySessions,
  getCoordCacheKey,
  isCoordOnlyLabel,
  resolveMissingRealLocations,
} from '../lib/auditorActivity';
import {
  Activity, Search, SlidersHorizontal, Download, ArrowUpDown, RefreshCw,
  MapPin, Play, Flag, Clock, CheckCircle2, Radio, UserCheck, Store,
  Calendar, Layers, X, ExternalLink, Monitor, Globe, Eye
} from 'lucide-react';

const SEARCH_BY_OPTIONS = [
  { value: 'all', label: 'All Fields', placeholder: 'Search auditor, store, branch code, location, activity...' },
  { value: 'auditor', label: 'Auditor', placeholder: 'Search by auditor name...' },
  { value: 'storeName', label: 'Store Name', placeholder: 'Search by KFC store name...' },
  { value: 'branchCode', label: 'Branch Code', placeholder: 'Search by branch code (e.g. 8706)...' },
  { value: 'location', label: 'GPS Location', placeholder: 'Search by street, area, city, or postcode...' },
  { value: 'activity', label: 'Activity', placeholder: 'Search by activity status...' },
  { value: 'device', label: 'Device / IP', placeholder: 'Search by device or IP address...' },
];

function parseDateMs(str) {
  if (!str) return null;
  const s = String(str).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])).getTime();
  const months = {
    jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
    jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
  };
  const dmy = s.match(/^(\d{1,2})[-/\s]([A-Za-z]{3,})[-/\s](\d{4})$/);
  if (dmy) {
    const m = months[dmy[2].slice(0, 3).toLowerCase()];
    if (m !== undefined) return new Date(Number(dmy[3]), m, Number(dmy[1])).getTime();
  }
  const parsed = Date.parse(s);
  return Number.isNaN(parsed) ? null : parsed;
}

function parseClockMinutes(timeStr) {
  const s = String(timeStr || '').trim();
  const m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]) + Number(m[3] || 0) / 60;
}

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function SessionMapModal({ session, focusPoint = 'both', onClose }) {
  const mapRef = useRef(null);
  const instanceRef = useRef(null);

  const hasStart = Number.isFinite(session?.startLat) && Number.isFinite(session?.startLng);
  const hasEnd = Number.isFinite(session?.endLat) && Number.isFinite(session?.endLng);

  useEffect(() => {
    if (!session || !mapRef.current || (!hasStart && !hasEnd)) return undefined;

    const initialCenter =
      focusPoint === 'end' && hasEnd
        ? [session.endLat, session.endLng]
        : hasStart
        ? [session.startLat, session.startLng]
        : [session.endLat, session.endLng];

    const map = L.map(mapRef.current, {
      center: initialCenter,
      zoom: 15,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors • HFA Portal',
      maxZoom: 19,
    }).addTo(map);

    const makeIcon = (label, bg) =>
      L.divIcon({
        html: `<div style="width:28px;height:28px;border-radius:50%;background:${bg};color:#fff;border:2.5px solid #fff;box-shadow:0 3px 10px rgba(15,23,42,0.38);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;font-family:var(--font-sans);">${label}</div>`,
        className: 'auditor-modal-pin',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        popupAnchor: [0, -14],
      });

    const samePoint =
      hasStart &&
      hasEnd &&
      Math.abs(session.startLat - session.endLat) < 0.00005 &&
      Math.abs(session.startLng - session.endLng) < 0.00005;

    if (samePoint) {
      const m = L.marker([session.startLat, session.startLng], {
        icon: makeIcon('S/E', '#0f766e'),
      }).addTo(map);
      m.bindPopup(`
        <div style="font-family:var(--font-sans);min-width:200px;">
          <div style="font-size:10px;font-weight:800;color:#0f766e;text-transform:uppercase;">Start &amp; End Location</div>
          <div style="font-size:12.5px;font-weight:700;color:#0f172a;margin-top:2px;">${escapeHtml(session.auditor)} • ${escapeHtml(session.storeName)}</div>
          <div style="font-size:11px;color:#059669;margin-top:4px;">Start: ${escapeHtml(session.startTime || '—')}</div>
          <div style="font-size:11px;color:#2563eb;">End: ${escapeHtml(session.endTime || 'In Progress')}</div>
          <div style="font-size:11px;color:#475569;margin-top:4px;">${escapeHtml(session.startLocationLabel)}</div>
        </div>
      `).openPopup();
    } else {
      let startMarker = null;
      let endMarker = null;

      if (hasStart) {
        startMarker = L.marker([session.startLat, session.startLng], {
          icon: makeIcon('S', '#059669'),
        }).addTo(map);
        startMarker.bindPopup(`
          <div style="font-family:var(--font-sans);min-width:200px;">
            <div style="font-size:10px;font-weight:800;color:#059669;text-transform:uppercase;">Start Location (${escapeHtml(session.startSourceTag)})</div>
            <div style="font-size:12px;font-weight:700;color:#0f172a;margin-top:2px;">Start Time: ${escapeHtml(session.startTime || '—')}</div>
            <div style="font-size:11px;color:#475569;margin-top:3px;">${escapeHtml(session.startLocationLabel)}</div>
          </div>
        `);
      }

      if (hasEnd) {
        endMarker = L.marker([session.endLat, session.endLng], {
          icon: makeIcon('E', '#2563eb'),
        }).addTo(map);
        endMarker.bindPopup(`
          <div style="font-family:var(--font-sans);min-width:200px;">
            <div style="font-size:10px;font-weight:800;color:#2563eb;text-transform:uppercase;">End Location (${escapeHtml(session.endSourceTag || 'Recorded')})</div>
            <div style="font-size:12px;font-weight:700;color:#0f172a;margin-top:2px;">End Time: ${escapeHtml(session.endTime || '—')}</div>
            <div style="font-size:11px;color:#475569;margin-top:3px;">${escapeHtml(session.endLocationLabel)}</div>
          </div>
        `);
      }

      if (hasStart && hasEnd) {
        L.polyline(
          [[session.startLat, session.startLng], [session.endLat, session.endLng]],
          { color: '#2563eb', weight: 2.5, dashArray: '6, 6', opacity: 0.8 }
        ).addTo(map);

        if (focusPoint === 'both') {
          const bounds = L.latLngBounds(
            [session.startLat, session.startLng],
            [session.endLat, session.endLng]
          );
          map.fitBounds(bounds, { padding: [48, 48], maxZoom: 16 });
        }
      }

      if (focusPoint === 'end' && endMarker) endMarker.openPopup();
      else if (startMarker) startMarker.openPopup();
      else if (endMarker) endMarker.openPopup();
    }

    instanceRef.current = map;
    const t = setTimeout(() => map.invalidateSize(), 120);

    return () => {
      clearTimeout(t);
      map.remove();
      instanceRef.current = null;
    };
  }, [session, focusPoint, hasStart, hasEnd]);

  if (!session) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-content"
        style={{ maxWidth: 760, maxHeight: '92vh', overflowY: 'auto' }}
        onClick={e => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: '#ecfdf5',
              border: '1px solid #a7f3d0',
              color: '#059669',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}>
              <Activity size={18} />
            </div>
            <div>
              <h3 className="card-title" style={{ margin: 0 }}>
                {session.auditor} — {session.storeName}
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--slate-500)', margin: '2px 0 0' }}>
                {session.branchCode ? `${session.branchCode} • ` : ''}
                {session.date || 'No date'}
                {session.session ? ` • ${session.session}` : ''}
                {session.durationLabel ? ` • Duration ${session.durationLabel}` : ''}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="btn btn-ghost btn-sm">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Start & End Location Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
            <div style={{
              padding: '12px 14px',
              borderRadius: 12,
              background: '#f0fdf4',
              border: '1px solid #bbf7d0',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ fontSize: '12px', fontWeight: 800, color: '#047857', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Play size={11} fill="#059669" color="#059669" />
                  <span>Start Time: {session.startTime || 'Not recorded'}</span>
                </span>
                <span className="badge badge-pass" style={{ fontSize: '10px', padding: '2px 7px' }}>
                  {session.startSourceTag}
                </span>
              </div>
              <div style={{ fontSize: '12.5px', fontWeight: 600, color: '#0f172a', lineHeight: 1.4 }}>
                {session.startLocationLabel}
              </div>
              {hasStart && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 2 }}>
                  <code className="code-chip tabular-nums" style={{ fontSize: '11px' }}>
                    {session.startLat.toFixed(6)}, {session.startLng.toFixed(6)}
                  </code>
                  <a
                    href={`https://www.google.com/maps?q=${session.startLat},${session.startLng}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontSize: '11.5px', fontWeight: 700, color: '#047857', display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none' }}
                  >
                    <span>Google Maps</span>
                    <ExternalLink size={11} />
                  </a>
                </div>
              )}
            </div>

            <div style={{
              padding: '12px 14px',
              borderRadius: 12,
              background: session.endTime ? '#eff6ff' : '#f8fafc',
              border: session.endTime ? '1px solid #bfdbfe' : '1px dashed #cbd5e1',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ fontSize: '12px', fontWeight: 800, color: session.endTime ? '#1d4ed8' : '#64748b', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Flag size={11} color={session.endTime ? '#2563eb' : '#94a3b8'} />
                  <span>End Time: {session.endTime || 'In Progress'}</span>
                </span>
                {session.endSourceTag && (
                  <span className="badge badge-blue" style={{ fontSize: '10px', padding: '2px 7px' }}>
                    {session.endSourceTag}
                  </span>
                )}
              </div>
              <div style={{ fontSize: '12.5px', fontWeight: 600, color: '#0f172a', lineHeight: 1.4 }}>
                {session.endLocationLabel}
              </div>
              {hasEnd && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 2 }}>
                  <code className="code-chip tabular-nums" style={{ fontSize: '11px' }}>
                    {session.endLat.toFixed(6)}, {session.endLng.toFixed(6)}
                  </code>
                  <a
                    href={`https://www.google.com/maps?q=${session.endLat},${session.endLng}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontSize: '11.5px', fontWeight: 700, color: '#1d4ed8', display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none' }}
                  >
                    <span>Google Maps</span>
                    <ExternalLink size={11} />
                  </a>
                </div>
              )}
            </div>
          </div>

          {/* Interactive GPS Map */}
          {hasStart || hasEnd ? (
            <div style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid #e2e8f0' }}>
              <div ref={mapRef} style={{ width: '100%', height: 320 }} />
            </div>
          ) : (
            <div style={{
              padding: '28px 16px',
              borderRadius: 12,
              border: '1px dashed #cbd5e1',
              background: '#f8fafc',
              textAlign: 'center',
              color: '#64748b',
              fontSize: '13px',
            }}>
              No real GPS coordinates were captured for this activity session.
            </div>
          )}

          {/* Metadata Strip */}
          <div style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px 18px',
            padding: '10px 12px',
            borderRadius: 10,
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            fontSize: '12px',
            color: '#475569',
          }}>
            <span><strong>Activity:</strong> {session.activity}</span>
            {session.distanceLabel && (
              <span className="tabular-nums">
                <strong>Start → End Distance:</strong>{' '}
                <span style={{ fontWeight: 700, color: session.distanceMeters > 250 ? '#d97706' : '#059669' }}>
                  {session.distanceLabel}
                </span>
              </span>
            )}
            {session.device && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Monitor size={12} color="#64748b" /> {session.device}
              </span>
            )}
            {session.ipAddress && (
              <span className="tabular-nums" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Globe size={12} color="#64748b" /> IP: {session.ipAddress}
              </span>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" onClick={onClose} className="btn btn-outline">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AuditorActivityPage() {
  const navigate = useNavigate();
  const { gpsLogs, audits, stores, users, syncFromBackend } = useKfc();

  const [searchBy, setSearchBy] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedAuditor, setSelectedAuditor] = useState('ALL');
  const [selectedStore, setSelectedStore] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [selectedSession, setSelectedSession] = useState('ALL');
  const [beginningDate, setBeginningDate] = useState('');
  const [endingDate, setEndingDate] = useState('');
  const [sortBy, setSortBy] = useState('recent');
  const [showFilters, setShowFilters] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const [inspectedSession, setInspectedSession] = useState(null);
  const [inspectFocus, setInspectFocus] = useState('both');
  const [resolvedGeoLabels, setResolvedGeoLabels] = useState({});

  const rawSessions = useMemo(
    () => buildAuditorActivitySessions(gpsLogs, audits),
    [gpsLogs, audits]
  );

  const allSessions = useMemo(
    () =>
      rawSessions.map(sess => {
        const startKey = getCoordCacheKey(sess.startLat, sess.startLng);
        const endKey = getCoordCacheKey(sess.endLat, sess.endLng);
        return {
          ...sess,
          startLocationLabel:
            isCoordOnlyLabel(sess.startLocationLabel) && resolvedGeoLabels[startKey]
              ? resolvedGeoLabels[startKey]
              : sess.startLocationLabel,
          endLocationLabel:
            isCoordOnlyLabel(sess.endLocationLabel) && resolvedGeoLabels[endKey]
              ? resolvedGeoLabels[endKey]
              : sess.endLocationLabel,
        };
      }),
    [rawSessions, resolvedGeoLabels]
  );

  // Filter Dropdown Options
  const auditorOptions = useMemo(() => {
    const names = new Set();
    allSessions.forEach(s => { if (s.auditor) names.add(s.auditor); });
    users.forEach(u => { if (u.username) names.add(u.username); });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [allSessions, users]);

  const storeOptions = useMemo(() => {
    const map = new Map();
    allSessions.forEach(s => {
      if (s.storeName && !map.has(s.storeName)) {
        map.set(s.storeName, { name: s.storeName, branchCode: s.branchCode || '' });
      }
    });
    stores.forEach(s => {
      if (s.name && !map.has(s.name)) {
        map.set(s.name, { name: s.name, branchCode: s.branchCode || '' });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [allSessions, stores]);

  const sessionOptions = useMemo(() => {
    const set = new Set();
    allSessions.forEach(s => { if (s.session) set.add(s.session); });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [allSessions]);

  // KPI Metrics
  const completedCount = useMemo(() => allSessions.filter(s => Boolean(s.endTime)).length, [allSessions]);
  const inProgressCount = useMemo(() => allSessions.filter(s => !s.endTime).length, [allSessions]);
  const withGpsCount = useMemo(
    () => allSessions.filter(s => Number.isFinite(s.startLat) || Number.isFinite(s.endLat)).length,
    [allSessions]
  );
  const gpsPct = allSessions.length > 0 ? Math.round((withGpsCount / allSessions.length) * 100) : 0;

  // Filtered & Sorted Sessions
  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const startMs = beginningDate ? parseDateMs(beginningDate) : null;
    const endMs = endingDate ? parseDateMs(endingDate) : null;

    const list = allSessions.filter(s => {
      if (selectedAuditor !== 'ALL' && s.auditor !== selectedAuditor) return false;
      if (selectedStore !== 'ALL' && s.storeName !== selectedStore) return false;
      if (selectedSession !== 'ALL' && s.session !== selectedSession) return false;

      const hasAnyGps = Number.isFinite(s.startLat) || Number.isFinite(s.endLat);
      if (selectedStatus === 'Completed' && !s.endTime) return false;
      if (selectedStatus === 'In Progress' && s.endTime) return false;
      if (selectedStatus === 'With GPS' && !hasAnyGps) return false;
      if (selectedStatus === 'No GPS' && hasAnyGps) return false;

      if (startMs !== null || endMs !== null) {
        const dMs = parseDateMs(s.date);
        if (dMs === null) return false;
        if (startMs !== null && dMs < startMs) return false;
        if (endMs !== null && dMs > endMs) return false;
      }

      if (q) {
        if (searchBy === 'auditor') return String(s.auditor || '').toLowerCase().includes(q);
        if (searchBy === 'storeName') return String(s.storeName || '').toLowerCase().includes(q);
        if (searchBy === 'branchCode') return String(s.branchCode || '').toLowerCase().includes(q);
        if (searchBy === 'location') {
          return (
            String(s.startLocationLabel || '').toLowerCase().includes(q) ||
            String(s.endLocationLabel || '').toLowerCase().includes(q)
          );
        }
        if (searchBy === 'activity') return String(s.activity || '').toLowerCase().includes(q);
        if (searchBy === 'device') {
          return (
            String(s.device || '').toLowerCase().includes(q) ||
            String(s.ipAddress || '').toLowerCase().includes(q)
          );
        }
        return (
          String(s.auditor || '').toLowerCase().includes(q) ||
          String(s.storeName || '').toLowerCase().includes(q) ||
          String(s.branchCode || '').toLowerCase().includes(q) ||
          String(s.startLocationLabel || '').toLowerCase().includes(q) ||
          String(s.endLocationLabel || '').toLowerCase().includes(q) ||
          String(s.activity || '').toLowerCase().includes(q) ||
          String(s.session || '').toLowerCase().includes(q) ||
          String(s.device || '').toLowerCase().includes(q) ||
          String(s.ipAddress || '').toLowerCase().includes(q)
        );
      }

      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'recent') {
        return (b.sortTimestamp || 0) - (a.sortTimestamp || 0);
      }
      if (sortBy === 'oldest') {
        return (a.sortTimestamp || 0) - (b.sortTimestamp || 0);
      }
      if (sortBy === 'auditor-asc') {
        return String(a.auditor || '').localeCompare(String(b.auditor || ''));
      }
      if (sortBy === 'store-asc') {
        return String(a.storeName || '').localeCompare(String(b.storeName || ''));
      }
      if (sortBy === 'duration-desc') {
        const durA = (parseClockMinutes(a.endTime) ?? 0) - (parseClockMinutes(a.startTime) ?? 0);
        const durB = (parseClockMinutes(b.endTime) ?? 0) - (parseClockMinutes(b.startTime) ?? 0);
        return durB - durA;
      }
      return 0;
    });
  }, [
    allSessions, searchTerm, searchBy, selectedAuditor, selectedStore,
    selectedStatus, selectedSession, beginningDate, endingDate, sortBy,
  ]);

  const paginated = useMemo(
    () => filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [filtered, currentPage, pageSize]
  );

  // Resolve real street/area addresses for the currently visible page rows that only have raw GPS coords
  useEffect(() => {
    let cancelled = false;
    resolveMissingRealLocations(paginated, paginated.length).then(found => {
      if (!cancelled && Object.keys(found).length > 0) {
        setResolvedGeoLabels(prev => ({ ...prev, ...found }));
      }
    });
    return () => { cancelled = true; };
  }, [paginated]);

  const activeFilterChips = useMemo(() => {
    const chips = [];
    if (searchTerm.trim()) {
      const lbl = SEARCH_BY_OPTIONS.find(o => o.value === searchBy)?.label || 'Search';
      chips.push({ key: 'search', label: `${lbl}: "${searchTerm.trim()}"`, clear: () => setSearchTerm('') });
    }
    if (selectedAuditor !== 'ALL') {
      chips.push({ key: 'auditor', label: `Auditor: ${selectedAuditor}`, clear: () => setSelectedAuditor('ALL') });
    }
    if (selectedStore !== 'ALL') {
      chips.push({ key: 'store', label: `Store: ${selectedStore}`, clear: () => setSelectedStore('ALL') });
    }
    if (selectedStatus !== 'ALL') {
      chips.push({ key: 'status', label: `Status: ${selectedStatus}`, clear: () => setSelectedStatus('ALL') });
    }
    if (selectedSession !== 'ALL') {
      chips.push({ key: 'session', label: `Session: ${selectedSession}`, clear: () => setSelectedSession('ALL') });
    }
    if (beginningDate) {
      chips.push({ key: 'start', label: `From: ${beginningDate}`, clear: () => setBeginningDate('') });
    }
    if (endingDate) {
      chips.push({ key: 'end', label: `To: ${endingDate}`, clear: () => setEndingDate('') });
    }
    return chips;
  }, [searchTerm, searchBy, selectedAuditor, selectedStore, selectedStatus, selectedSession, beginningDate, endingDate]);

  const resetAllFilters = () => {
    setSearchBy('all');
    setSearchTerm('');
    setSelectedAuditor('ALL');
    setSelectedStore('ALL');
    setSelectedStatus('ALL');
    setSelectedSession('ALL');
    setBeginningDate('');
    setEndingDate('');
    setSortBy('recent');
    setCurrentPage(1);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await syncFromBackend();
    setRefreshing(false);
  };

  const handleExportCsv = () => {
    const headers = [
      'Auditor', 'Branch Code', 'Store Name', 'Date', 'Session', 'Activity',
      'Start Time', 'Start Location', 'Start Lat', 'Start Lng', 'Start GPS Source',
      'End Time', 'End Location', 'End Lat', 'End Lng', 'End GPS Source',
      'Duration', 'Start to End Distance', 'Device', 'IP Address'
    ];
    const csvCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = filtered.map(s => [
      csvCell(s.auditor),
      csvCell(s.branchCode),
      csvCell(s.storeName),
      csvCell(s.date),
      csvCell(s.session),
      csvCell(s.activity),
      csvCell(s.startTime || ''),
      csvCell(s.startLocationLabel),
      s.startLat ?? '',
      s.startLng ?? '',
      csvCell(s.startSourceTag),
      csvCell(s.endTime || 'In Progress'),
      csvCell(s.endLocationLabel),
      s.endLat ?? '',
      s.endLng ?? '',
      csvCell(s.endSourceTag || ''),
      csvCell(s.durationLabel || ''),
      csvCell(s.distanceLabel || ''),
      csvCell(s.device || ''),
      csvCell(s.ipAddress || ''),
    ]);
    const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `HFA_KFC_Auditor_Activity_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const activeSearchMeta = SEARCH_BY_OPTIONS.find(o => o.value === searchBy) || SEARCH_BY_OPTIONS[0];

  const openSessionModal = (session, focus = 'both') => {
    setInspectFocus(focus);
    setInspectedSession(session);
  };

  return (
    <div className="page-shell">
      {/* Executive Header */}
      <div className="dash-header">
        <div>
          <h1 className="dash-title">Auditor Activity</h1>
          <div className="dash-subtitle">
            <span>Track auditor start and end times, real GPS locations, and field visit logs</span>
          </div>
        </div>

        <div className="dash-controls">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="btn btn-outline btn-sm"
            style={{ height: 36 }}
          >
            <RefreshCw size={14} style={{ animation: refreshing ? 'spin 1s linear infinite' : 'none' }} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="btn btn-outline btn-sm"
            style={{ height: 36 }}
          >
            <Download size={14} />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/map')}
            className="btn btn-primary btn-sm"
            style={{ height: 36, padding: '0 14px' }}
          >
            <MapPin size={14} />
            <span>Open UK Map</span>
          </button>
        </div>
      </div>

      {/* 4 Precision KPI Cards */}
      <div className="dash-kpi-grid">
        <div
          className={`dash-kpi-card ${selectedStatus === 'ALL' ? 'is-selected' : ''}`}
          onClick={() => { setSelectedStatus('ALL'); setCurrentPage(1); }}
        >
          <div className="dash-kpi-top">
            <span className="dash-kpi-label">Total Sessions</span>
            <div className="dash-kpi-icon" style={{ background: '#eff6ff', color: '#2563eb' }}>
              <Activity size={18} />
            </div>
          </div>
          <div>
            <div className="dash-kpi-value">{allSessions.length}</div>
            <div className="dash-kpi-track">
              <div className="dash-kpi-fill" style={{ width: '100%', background: '#2563eb' }} />
            </div>
          </div>
          <div className="dash-kpi-foot">
            <span>All recorded auditor field logs</span>
          </div>
        </div>

        <div
          className={`dash-kpi-card ${selectedStatus === 'Completed' ? 'is-selected' : ''}`}
          onClick={() => { setSelectedStatus('Completed'); setCurrentPage(1); }}
        >
          <div className="dash-kpi-top">
            <span className="dash-kpi-label">Completed Visits</span>
            <div className="dash-kpi-icon" style={{ background: '#ecfdf5', color: '#059669' }}>
              <CheckCircle2 size={18} />
            </div>
          </div>
          <div>
            <div className="dash-kpi-value" style={{ color: '#059669' }}>{completedCount}</div>
            <div className="dash-kpi-track">
              <div
                className="dash-kpi-fill"
                style={{
                  width: `${allSessions.length ? Math.round((completedCount / allSessions.length) * 100) : 0}%`,
                  background: '#059669',
                }}
              />
            </div>
          </div>
          <div className="dash-kpi-foot">
            <span>Start &amp; end time recorded</span>
          </div>
        </div>

        <div
          className={`dash-kpi-card ${selectedStatus === 'In Progress' ? 'is-selected' : ''}`}
          onClick={() => { setSelectedStatus('In Progress'); setCurrentPage(1); }}
        >
          <div className="dash-kpi-top">
            <span className="dash-kpi-label">In Progress / Open</span>
            <div className="dash-kpi-icon" style={{ background: '#fffbeb', color: '#d97706' }}>
              <Clock size={18} />
            </div>
          </div>
          <div>
            <div className="dash-kpi-value" style={{ color: '#d97706' }}>{inProgressCount}</div>
            <div className="dash-kpi-track">
              <div
                className="dash-kpi-fill"
                style={{
                  width: `${allSessions.length ? Math.round((inProgressCount / allSessions.length) * 100) : 0}%`,
                  background: '#f59e0b',
                }}
              />
            </div>
          </div>
          <div className="dash-kpi-foot">
            <span>Awaiting completion time-out</span>
          </div>
        </div>

        <div
          className={`dash-kpi-card ${selectedStatus === 'With GPS' ? 'is-selected' : ''}`}
          onClick={() => { setSelectedStatus('With GPS'); setCurrentPage(1); }}
        >
          <div className="dash-kpi-top">
            <span className="dash-kpi-label">GPS Captured</span>
            <div className="dash-kpi-icon" style={{ background: '#ecfdf5', color: '#059669' }}>
              <Radio size={18} />
            </div>
          </div>
          <div>
            <div className="dash-kpi-value-row">
              <span className="dash-kpi-value" style={{ color: '#059669' }}>{withGpsCount}</span>
              <span className="dash-kpi-denom">({gpsPct}%)</span>
            </div>
            <div className="dash-kpi-track">
              <div className="dash-kpi-fill" style={{ width: `${gpsPct}%`, background: '#059669' }} />
            </div>
          </div>
          <div className="dash-kpi-foot">
            <span>Sessions with verified coordinates</span>
          </div>
        </div>
      </div>

      {/* Unified Search + Filter Matrix + Activity Table */}
      <div className="page-surface">
        <div className="surface-toolbar" style={{ gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 360px', flexWrap: 'wrap', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              <span style={{ fontSize: '12px', fontWeight: 700, color: '#475569', whiteSpace: 'nowrap' }}>
                Search by
              </span>
              <select
                className="filter-select"
                value={searchBy}
                onChange={e => { setSearchBy(e.target.value); setCurrentPage(1); }}
                aria-label="Search by field"
                style={{ height: 38, fontWeight: 600 }}
              >
                {SEARCH_BY_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>

            <div className="search-input-wrapper" style={{ flex: '1 1 220px', minWidth: 0 }}>
              <Search className="search-icon" size={15} />
              <input
                type="text"
                className="search-input"
                value={searchTerm}
                onChange={e => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                placeholder={activeSearchMeta.placeholder}
                style={{ paddingRight: searchTerm ? 32 : 14 }}
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => { setSearchTerm(''); setCurrentPage(1); }}
                  aria-label="Clear search"
                  style={{
                    position: 'absolute',
                    right: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    border: 'none',
                    background: 'none',
                    color: '#94a3b8',
                    cursor: 'pointer',
                    display: 'flex',
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <ArrowUpDown size={14} color="#64748b" />
              <select
                className="filter-select"
                value={sortBy}
                onChange={e => { setSortBy(e.target.value); setCurrentPage(1); }}
                aria-label="Sort activity sessions"
                style={{ height: 38 }}
              >
                <option value="recent">Latest Activity First</option>
                <option value="oldest">Oldest Date First</option>
                <option value="auditor-asc">Auditor (A–Z)</option>
                <option value="store-asc">Store Name (A–Z)</option>
                <option value="duration-desc">Longest Duration</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setShowFilters(prev => !prev)}
              className={`btn btn-sm ${showFilters ? 'btn-primary' : 'btn-outline'}`}
              style={{ height: 38, padding: '0 13px' }}
            >
              <SlidersHorizontal size={14} />
              <span>Filters</span>
              {activeFilterChips.length > 0 && (
                <span
                  className="tabular-nums"
                  style={{
                    padding: '1px 6px',
                    borderRadius: 999,
                    fontSize: '11px',
                    fontWeight: 700,
                    background: showFilters ? 'rgba(255,255,255,0.22)' : '#ecfdf5',
                    color: showFilters ? '#ffffff' : '#047857',
                  }}
                >
                  {activeFilterChips.length}
                </span>
              )}
            </button>

            {activeFilterChips.length > 0 && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="btn btn-ghost btn-sm"
                style={{ height: 38 }}
              >
                <X size={14} />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Filters */}
        {showFilters && (
          <div style={{
            padding: '14px 18px 16px',
            borderBottom: '1px solid #e2e8f0',
            background: '#f8fafc',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}>
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: 12,
              alignItems: 'end',
            }}>
              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '11.5px', fontWeight: 700, color: '#334155', marginBottom: 5 }}>
                  <UserCheck size={13} color="#059669" />
                  <span>Auditor</span>
                </label>
                <select
                  className="filter-select"
                  value={selectedAuditor}
                  onChange={e => { setSelectedAuditor(e.target.value); setCurrentPage(1); }}
                  style={{ width: '100%' }}
                >
                  <option value="ALL">All Auditors ({auditorOptions.length})</option>
                  {auditorOptions.map(a => (
                    <option key={a} value={a}>{a}</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '11.5px', fontWeight: 700, color: '#334155', marginBottom: 5 }}>
                  <Store size={13} color="#059669" />
                  <span>Store</span>
                </label>
                <select
                  className="filter-select"
                  value={selectedStore}
                  onChange={e => { setSelectedStore(e.target.value); setCurrentPage(1); }}
                  style={{ width: '100%' }}
                >
                  <option value="ALL">All Stores ({storeOptions.length})</option>
                  {storeOptions.map(s => (
                    <option key={s.name} value={s.name}>
                      {s.branchCode ? `${s.branchCode} • ${s.name}` : s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '11.5px', fontWeight: 700, color: '#334155', marginBottom: 5 }}>
                  <CheckCircle2 size={13} color="#059669" />
                  <span>Visit / GPS Status</span>
                </label>
                <select
                  className="filter-select"
                  value={selectedStatus}
                  onChange={e => { setSelectedStatus(e.target.value); setCurrentPage(1); }}
                  style={{ width: '100%' }}
                >
                  <option value="ALL">All Sessions ({allSessions.length})</option>
                  <option value="Completed">Completed ({completedCount})</option>
                  <option value="In Progress">In Progress ({inProgressCount})</option>
                  <option value="With GPS">GPS Captured ({withGpsCount})</option>
                  <option value="No GPS">No GPS ({allSessions.length - withGpsCount})</option>
                </select>
              </div>
            </div>

            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: 12,
              alignItems: 'end',
            }}>
              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '11.5px', fontWeight: 700, color: '#334155', marginBottom: 5 }}>
                  <Layers size={13} color="#059669" />
                  <span>Session Round</span>
                </label>
                <select
                  className="filter-select"
                  value={selectedSession}
                  onChange={e => { setSelectedSession(e.target.value); setCurrentPage(1); }}
                  style={{ width: '100%' }}
                >
                  <option value="ALL">All Sessions</option>
                  {sessionOptions.map(s => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '11.5px', fontWeight: 700, color: '#334155', marginBottom: 5 }}>
                  <Calendar size={13} color="#059669" />
                  <span>Date Range (Beginning Date — Ending Date)</span>
                </label>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    type="date"
                    className="form-input"
                    value={beginningDate}
                    onChange={e => {
                      const val = e.target.value;
                      setBeginningDate(val);
                      if (endingDate && val && endingDate < val) setEndingDate(val);
                      setCurrentPage(1);
                    }}
                    title="Beginning Date"
                    style={{ flex: '1 1 130px', height: 38, padding: '6px 10px' }}
                  />
                  <input
                    type="date"
                    className="form-input"
                    value={endingDate}
                    min={beginningDate || undefined}
                    onChange={e => { setEndingDate(e.target.value); setCurrentPage(1); }}
                    title="Ending Date"
                    style={{ flex: '1 1 130px', height: 38, padding: '6px 10px' }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Active Filter Chips */}
        {activeFilterChips.length > 0 && (
          <div style={{
            padding: '10px 18px',
            borderBottom: '1px solid #f1f5f9',
            background: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span className="tabular-nums" style={{ fontSize: '12px', fontWeight: 700, color: '#475569', marginRight: 4 }}>
                {filtered.length} session{filtered.length === 1 ? '' : 's'}:
              </span>
              {activeFilterChips.map(chip => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => { chip.clear(); setCurrentPage(1); }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '3px 9px',
                    borderRadius: 999,
                    border: '1px solid #a7f3d0',
                    background: '#ecfdf5',
                    color: '#047857',
                    fontSize: '11.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <span>{chip.label}</span>
                  <X size={11} />
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={resetAllFilters}
              style={{
                border: 'none',
                background: 'none',
                color: '#059669',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                padding: 0,
              }}
            >
              Clear all
            </button>
          </div>
        )}

        {/* Activity Table */}
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Auditor</th>
                <th>Store &amp; Date</th>
                <th>Start Time &amp; Real Location</th>
                <th>End Time &amp; Real Location</th>
                <th>Duration / Drift</th>
                <th style={{ textAlign: 'right' }}>Map</th>
              </tr>
            </thead>
            <tbody>
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={6} className="empty-state">
                    No auditor activity sessions match your search or filters.
                  </td>
                </tr>
              ) : (
                paginated.map((sess, idx) => {
                  const hasStart = Number.isFinite(sess.startLat) && Number.isFinite(sess.startLng);
                  const hasEnd = Number.isFinite(sess.endLat) && Number.isFinite(sess.endLng);
                  return (
                    <tr key={`act-row-${sess.id}-${idx}`}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                          <span style={{
                            width: 30,
                            height: 30,
                            borderRadius: 8,
                            background: '#ecfdf5',
                            color: '#059669',
                            fontSize: '12px',
                            fontWeight: 800,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}>
                            {(sess.auditor || 'A').charAt(0).toUpperCase()}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 700, color: '#0f172a' }}>{sess.auditor}</div>
                            <div style={{ fontSize: '11px', color: '#64748b', maxWidth: 180, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {sess.activity}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          {sess.branchCode && <span className="code-chip">{sess.branchCode}</span>}
                          <span style={{ fontWeight: 700, color: '#0f172a' }}>{sess.storeName}</span>
                        </div>
                        <div className="tabular-nums" style={{ fontSize: '11.5px', color: '#64748b', marginTop: 3 }}>
                          {sess.date || '—'}{sess.session ? ` • ${sess.session}` : ''}
                        </div>
                      </td>

                      <td style={{ minWidth: 230 }}>
                        <div style={{
                          padding: '6px 9px',
                          borderRadius: 8,
                          background: '#f0fdf4',
                          border: '1px solid #dcfce7',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 3,
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                            <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#047857', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <Play size={10} fill="#059669" color="#059669" />
                              <span className="tabular-nums" style={{ color: '#0f172a' }}>{sess.startTime || 'Not recorded'}</span>
                            </span>
                            <span style={{ fontSize: '10px', fontWeight: 700, color: sess.startGpsSource === 'gps' ? '#047857' : '#64748b' }}>
                              {sess.startSourceTag}
                            </span>
                          </div>
                          <div style={{ fontSize: '11.5px', color: '#334155', lineHeight: 1.35 }}>
                            {sess.startLocationLabel}
                          </div>
                          {hasStart && (
                            <button
                              type="button"
                              onClick={() => openSessionModal(sess, 'start')}
                              className="dashv2-coord-btn"
                              style={{ alignSelf: 'flex-start', marginTop: 2 }}
                              title="View Start location on map"
                            >
                              <MapPin size={10} />
                              <span>{sess.startLat.toFixed(4)}, {sess.startLng.toFixed(4)}</span>
                            </button>
                          )}
                        </div>
                      </td>

                      <td style={{ minWidth: 230 }}>
                        <div style={{
                          padding: '6px 9px',
                          borderRadius: 8,
                          background: sess.endTime ? '#eff6ff' : '#f8fafc',
                          border: sess.endTime ? '1px solid #dbeafe' : '1px dashed #cbd5e1',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 3,
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                            <span style={{ fontSize: '11.5px', fontWeight: 700, color: sess.endTime ? '#1d4ed8' : '#64748b', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <Flag size={10} color={sess.endTime ? '#2563eb' : '#94a3b8'} />
                              <span className="tabular-nums" style={{ color: sess.endTime ? '#0f172a' : '#64748b' }}>
                                {sess.endTime || 'In Progress'}
                              </span>
                            </span>
                            {sess.endSourceTag && (
                              <span style={{ fontSize: '10px', fontWeight: 700, color: sess.endGpsSource === 'gps' ? '#1d4ed8' : '#64748b' }}>
                                {sess.endSourceTag}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '11.5px', color: '#334155', lineHeight: 1.35 }}>
                            {sess.endLocationLabel}
                          </div>
                          {hasEnd && (
                            <button
                              type="button"
                              onClick={() => openSessionModal(sess, 'end')}
                              className="dashv2-coord-btn"
                              style={{ alignSelf: 'flex-start', marginTop: 2, borderColor: '#bfdbfe', color: '#1d4ed8' }}
                              title="View End location on map"
                            >
                              <MapPin size={10} />
                              <span>{sess.endLat.toFixed(4)}, {sess.endLng.toFixed(4)}</span>
                            </button>
                          )}
                        </div>
                      </td>

                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                          {sess.durationLabel ? (
                            <span className="badge badge-neutral tabular-nums">{sess.durationLabel}</span>
                          ) : (
                            <span className={`badge ${sess.endTime ? 'badge-pass' : 'badge-warn'}`}>
                              <span className="badge-dot" /> {sess.endTime ? 'Completed' : 'In Progress'}
                            </span>
                          )}
                          {sess.distanceLabel && (
                            <span
                              className="tabular-nums"
                              style={{
                                fontSize: '11px',
                                fontWeight: 700,
                                color: sess.distanceMeters > 250 ? '#d97706' : '#059669',
                              }}
                            >
                              {sess.distanceLabel} drift
                            </span>
                          )}
                        </div>
                      </td>

                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          onClick={() => openSessionModal(sess, 'both')}
                          className="btn btn-outline btn-sm"
                          style={{ height: 32, padding: '0 10px', fontSize: '12px' }}
                        >
                          <Eye size={13} color="#059669" />
                          <span>View</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          totalItems={filtered.length}
          currentPage={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemName="sessions"
        />
      </div>

      {inspectedSession && (
        <SessionMapModal
          session={inspectedSession}
          focusPoint={inspectFocus}
          onClose={() => setInspectedSession(null)}
        />
      )}
    </div>
  );
}
