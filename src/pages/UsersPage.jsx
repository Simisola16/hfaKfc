import React, { useState } from 'react';
import { useKfc } from '../context/KfcContext';
import {
  Users, Plus, UserCheck, Key, UserX,
  Search, ShieldCheck, ClipboardCheck, X, Eye, EyeOff
} from 'lucide-react';
import toast from 'react-hot-toast';
import ActionMenu from '../components/ActionMenu';

const EMPTY_FORM = {
  username: '',
  fullName: '',
  role: 'Auditor',
  email: '',
  department: 'Field Audit',
  password: '',
  confirmPassword: ''
};

export default function UsersPage() {
  const { users, addUser, toggleUserActive, resetUserPassword } = useKfc();

  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [isAddUserOpen, setIsAddUserOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Direct Reset Password Modal state
  const [resetTargetUser, setResetTargetUser] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const [form, setForm] = useState(EMPTY_FORM);

  const activeCount = users.filter(u => u.active).length;
  const fieldAndOpsCount = users.filter(u =>
    u.role?.toLowerCase().includes('auditor') || u.role?.toLowerCase().includes('operations')
  ).length;
  const roles = Array.from(new Set(users.map(u => u.role))).filter(Boolean);

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    if (!form.password || form.password.length < 6) {
      toast.error('Password must be at least 6 characters.');
      return;
    }
    if (form.password !== form.confirmPassword) {
      toast.error('Passwords do not match.');
      return;
    }
    const created = await addUser({
      username: form.username.trim(),
      fullName: form.fullName.trim(),
      role: form.role,
      email: form.email.trim(),
      department: form.department.trim(),
      password: form.password
    });
    if (created) {
      setForm(EMPTY_FORM);
      setShowPassword(false);
      setIsAddUserOpen(false);
    }
  };

  const handleOpenResetModal = (user) => {
    setResetTargetUser(user);
    setNewPassword('');
    setConfirmNewPassword('');
    setShowResetPassword(false);
  };

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    if (!resetTargetUser) return;
    if (!newPassword || newPassword.length < 6) {
      toast.error('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      toast.error('Passwords do not match.');
      return;
    }
    setIsResetting(true);
    try {
      const ok = await resetUserPassword(resetTargetUser.id, newPassword);
      if (ok) {
        setResetTargetUser(null);
        setNewPassword('');
        setConfirmNewPassword('');
      }
    } finally {
      setIsResetting(false);
    }
  };

  const filtered = users.filter(u => {
    const q = searchTerm.toLowerCase();
    const matchesSearch =
      !q ||
      u.username?.toLowerCase().includes(q) ||
      u.fullName?.toLowerCase().includes(q) ||
      u.role?.toLowerCase().includes(q) ||
      u.department?.toLowerCase().includes(q);
    const matchesRole = roleFilter === 'ALL' || u.role === roleFilter;
    return matchesSearch && matchesRole;
  });

  return (
    <div className="page-shell">
      {/* Executive Header */}
      <div className="dash-header">
        <div>
          <h1 className="dash-title">Manage Users</h1>
          <div className="dash-subtitle">
            <span>Manage HFA staff and auditor accounts</span>
          </div>
        </div>

        <div className="dash-controls">
          <button type="button" onClick={() => setIsAddUserOpen(true)} className="btn btn-primary btn-sm" style={{ height: 36, padding: '0 14px' }}>
            <Plus size={15} />
            <span>New User</span>
          </button>
        </div>
      </div>

      {/* 3 Precision KPI Cards */}
      <div className="dash-kpi-grid-3">
        <div className="dash-kpi-card">
          <div className="dash-kpi-top">
            <span className="dash-kpi-label">Total Staff Accounts</span>
            <div className="dash-kpi-icon" style={{ background: '#eff6ff', color: '#2563eb' }}>
              <Users size={18} />
            </div>
          </div>
          <div>
            <div className="dash-kpi-value">{users.length}</div>
            <div className="dash-kpi-track">
              <div className="dash-kpi-fill" style={{ width: '100%', background: '#2563eb' }} />
            </div>
          </div>
          <div className="dash-kpi-foot">
            <span>Provisioned portal operators</span>
          </div>
        </div>

        <div className="dash-kpi-card">
          <div className="dash-kpi-top">
            <span className="dash-kpi-label">Connected / Active</span>
            <div className="dash-kpi-icon" style={{ background: '#ecfdf5', color: '#059669' }}>
              <ShieldCheck size={18} />
            </div>
          </div>
          <div>
            <div className="dash-kpi-value" style={{ color: '#059669' }}>{activeCount}</div>
            <div className="dash-kpi-track">
              <div className="dash-kpi-fill" style={{ width: `${users.length ? Math.round((activeCount / users.length) * 100) : 0}%`, background: '#059669' }} />
            </div>
          </div>
          <div className="dash-kpi-foot">
            <span>Authorized to sign in &amp; approve</span>
          </div>
        </div>

        <div className="dash-kpi-card">
          <div className="dash-kpi-top">
            <span className="dash-kpi-label">Field Auditors &amp; Ops</span>
            <div className="dash-kpi-icon" style={{ background: '#f1f5f9', color: '#334155' }}>
              <ClipboardCheck size={18} />
            </div>
          </div>
          <div>
            <div className="dash-kpi-value">{fieldAndOpsCount}</div>
            <div className="dash-kpi-track">
              <div className="dash-kpi-fill" style={{ width: `${users.length ? Math.round((fieldAndOpsCount / users.length) * 100) : 0}%`, background: '#334155' }} />
            </div>
          </div>
          <div className="dash-kpi-foot">
            <span>Inspection &amp; certification staff</span>
          </div>
        </div>
      </div>

      {/* Unified Users Table Surface */}
      <div className="page-surface">
        <div className="surface-toolbar">
          <div className="search-input-wrapper" style={{ flex: '1 1 280px', maxWidth: 420 }}>
            <Search className="search-icon" size={15} />
            <input
              type="text"
              className="search-input"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Search full name, username, role, department..."
            />
          </div>

          <select
            className="filter-select"
            value={roleFilter}
            onChange={e => setRoleFilter(e.target.value)}
          >
            <option value="ALL">All Portal Roles</option>
            {roles.map(r => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Staff Member</th>
                <th>Username &amp; Email</th>
                <th>Portal Role</th>
                <th>Department</th>
                <th>Access Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="empty-state">
                    No staff accounts match your search filter.
                  </td>
                </tr>
              ) : (
                filtered.map((u, idx) => (
                  <tr key={`usr-row-${u.id}-${idx}`}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div style={{
                          width: 34,
                          height: 34,
                          borderRadius: '9px',
                          background: '#ecfdf5',
                          border: '1px solid #a7f3d0',
                          color: '#047857',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 800,
                          fontSize: '12.5px',
                          flexShrink: 0
                        }}>
                          {(u.fullName || u.username || 'U').charAt(0).toUpperCase()}
                        </div>
                        <div style={{ fontWeight: 700, color: '#0f172a' }}>{u.fullName}</div>
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 700, color: '#1e293b' }}>@{u.username}</div>
                      <div style={{ fontSize: '11.5px', color: '#64748b' }}>{u.email}</div>
                    </td>
                    <td>
                      <span className="badge badge-neutral" style={{ fontWeight: 600 }}>
                        {u.role}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontSize: '12.5px', fontWeight: 500, color: '#475569' }}>
                        {u.department || 'Compliance & Audit'}
                      </div>
                    </td>
                    <td>
                      {u.active ? (
                        <span className="badge badge-pass"><span className="badge-dot" /> Connected</span>
                      ) : (
                        <span className="badge badge-fail"><span className="badge-dot" /> Disconnected</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <ActionMenu
                        items={[
                          {
                            label: u.active ? 'Disconnect Account' : 'Connect Account',
                            icon: u.active ? UserX : UserCheck,
                            danger: Boolean(u.active),
                            color: '#059669',
                            onClick: () => toggleUserActive(u.id)
                          },
                          {
                            label: 'Reset Password',
                            icon: Key,
                            color: '#2563eb',
                            onClick: () => handleOpenResetModal(u)
                          }
                        ]}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add User Modal */}
      {isAddUserOpen && (
        <div className="modal-backdrop" onClick={() => setIsAddUserOpen(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Users size={19} color="#059669" />
                <h3 className="card-title">Create New Portal User</h3>
              </div>
              <button type="button" onClick={() => setIsAddUserOpen(false)} className="btn btn-ghost btn-sm">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAddSubmit}>
              <div className="modal-body">
                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">Username *</label>
                    <input
                      type="text"
                      required
                      className="form-input"
                      value={form.username}
                      onChange={e => setForm({ ...form, username: e.target.value })}
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Full Name *</label>
                    <input
                      type="text"
                      required
                      className="form-input"
                      value={form.fullName}
                      onChange={e => setForm({ ...form, fullName: e.target.value })}
                    />
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">Role *</label>
                    <select
                      className="form-select"
                      value={form.role}
                      onChange={e => setForm({ ...form, role: e.target.value })}
                    >
                      <option value="IT Manager">IT Manager</option>
                      <option value="Auditor">Field Auditor</option>
                      <option value="SuperAdmin">SuperAdmin</option>
                      <option value="Franchisee">Franchisee Representative</option>
                      <option value="Store Manager">Store Manager</option>
                    </select>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Department *</label>
                    <input
                      type="text"
                      required
                      className="form-input"
                      value={form.department}
                      onChange={e => setForm({ ...form, department: e.target.value })}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Corporate Email Address *</label>
                  <input
                    type="email"
                    required
                    className="form-input"
                    placeholder="e.g. name@halalfoodauthority.com"
                    value={form.email}
                    onChange={e => setForm({ ...form, email: e.target.value })}
                  />
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">Password *</label>
                    <div style={{ position: 'relative' }}>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        className="form-input"
                        style={{ paddingRight: 38 }}
                        placeholder="Min. 6 characters"
                        value={form.password}
                        onChange={e => setForm({ ...form, password: e.target.value })}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(p => !p)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        style={{
                          position: 'absolute',
                          right: 10,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          background: 'none',
                          border: 'none',
                          color: '#64748b',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center'
                        }}
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Confirm Password *</label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      className="form-input"
                      placeholder="Re-enter password"
                      value={form.confirmPassword}
                      onChange={e => setForm({ ...form, confirmPassword: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" onClick={() => setIsAddUserOpen(false)} className="btn btn-outline">
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save User Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Direct Reset Password Modal */}
      {resetTargetUser && (
        <div className="modal-backdrop" onClick={() => setResetTargetUser(null)}>
          <div
            className="modal-content"
            style={{ maxWidth: 440 }}
            onClick={e => e.stopPropagation()}
          >
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Key size={18} color="#2563eb" />
                <div>
                  <h3 className="card-title">Reset User Password</h3>
                  <div style={{ fontSize: '0.75rem', color: 'var(--slate-500)' }}>
                    {resetTargetUser.fullName} (@{resetTargetUser.username})
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetTargetUser(null)}
                className="btn btn-ghost btn-sm"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleResetSubmit}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">New Password *</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showResetPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      className="form-input"
                      style={{ paddingRight: 38 }}
                      placeholder="Enter new password (min. 6 chars)"
                      value={newPassword}
                      onChange={e => setNewPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetPassword(p => !p)}
                      aria-label={showResetPassword ? 'Hide password' : 'Show password'}
                      style={{
                        position: 'absolute',
                        right: 10,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        color: '#64748b',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center'
                      }}
                    >
                      {showResetPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Confirm New Password *</label>
                  <input
                    type={showResetPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    className="form-input"
                    placeholder="Re-enter new password"
                    value={confirmNewPassword}
                    onChange={e => setConfirmNewPassword(e.target.value)}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  disabled={isResetting}
                  onClick={() => setResetTargetUser(null)}
                  className="btn btn-outline"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isResetting}
                  className="btn btn-primary"
                >
                  {isResetting ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
