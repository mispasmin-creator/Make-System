import { formatDisplayDateTime } from '../utils/dateUtils';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Eye } from 'lucide-react';
import { getCachedTechnicalTickets, subscribeTechnicalTickets, listTechnicalTickets, submitTechnicalTicket } from '../services/technicalHelpService';
import { Modal } from '../components/Modal';
import { Pagination } from '../components/Pagination';
import { TechnicalTicketDetailsModal } from '../components/TechnicalTicketDetailsModal';
import { CsvExportButton } from '../components/CsvExportButton';
import { scopeTechnicalTickets } from '../utils/technicalTicketAccess.mjs';

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('en-US', { timeZone: 'Asia/Kolkata', hour12: false });
}

function isTicketResolved(t) {
  if (!t) return false;
  if (t.actualDate) return true;
  const s = String(t.status || '').trim().toLowerCase();
  return s === 'resolved' || s === 'complete' || s === 'completed';
}

export function TechnicalTicketsPage({ currentUser, refreshKey, canSubmit = false }) {
  const [cachedTickets, setTickets] = useState(getCachedTechnicalTickets);
  const tickets = useMemo(() => scopeTechnicalTickets(currentUser, cachedTickets), [currentUser, cachedTickets]);
  const [activeTab, setActiveTab] = useState('pending'); // 'pending' | 'complete' | 'all'
  const [q, setQ] = useState('');
  const [requesterFilter, setRequesterFilter] = useState('');
  const [developerFilter, setDeveloperFilter] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(() => getCachedTechnicalTickets().length === 0);
  const [submitting, setSubmitting] = useState({});
  const pending = useRef(new Set());
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [viewingTicket, setViewingTicket] = useState(null);
  const visibleDetails = tickets.find(t => t.ticketNo === viewingTicket?.ticketNo);
  const [resolvedRemark, setResolvedRemark] = useState('');
  const [remarkError, setRemarkError] = useState('');

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeTechnicalTickets(data => { if (active) setTickets(data); });
    async function refresh() {
      if (pending.current.size) return;
      try {
        const data = await listTechnicalTickets();
        if (active) { setTickets(data); setError(''); }
      } catch (err) {
        if (active) {
          setTickets(prev => {
            if (!prev || prev.length === 0) {
              setError(err.message || 'Unable to sync tickets.');
            }
            return prev;
          });
        }
      }
      finally { if (active) setLoading(false); }
    }
    refresh();
    return () => {
      active = false; unsubscribe();
    };
  }, [refreshKey]);

  function submit(ticket) {
    if (!canSubmit) return;
    setSelectedTicket(ticket); setResolvedRemark(''); setRemarkError('');
  }

  async function confirmSubmit(e) {
    e.preventDefault();
    if (!canSubmit) return;
    const ticket = selectedTicket;
    if (!ticket) return;
    if (!resolvedRemark.trim()) { setRemarkError('Please enter a resolved remark.'); return; }
    if (pending.current.has(ticket.ticketNo) || ticket.actualDate) return;
    pending.current.add(ticket.ticketNo);
    setSubmitting(prev => ({ ...prev, [ticket.ticketNo]: true }));
    setError(''); setMessage('');
    try {
      const updated = await submitTechnicalTicket(ticket.ticketNo, resolvedRemark.trim());
      setTickets(prev => prev.map(t => t.ticketNo === ticket.ticketNo ? { ...t, ...updated } : t));
      setMessage(`${ticket.ticketNo} submitted. Actual timestamp saved.`);
      setSelectedTicket(null);
    } catch (err) { setRemarkError(err.message || 'Unable to submit ticket.'); }
    finally {
      pending.current.delete(ticket.ticketNo);
      setSubmitting(prev => ({ ...prev, [ticket.ticketNo]: false }));
    }
  }

  const pendingTickets = useMemo(() => tickets.filter(t => !isTicketResolved(t)), [tickets]);
  const completedTickets = useMemo(() => tickets.filter(t => isTicketResolved(t)), [tickets]);

  const currentTabTickets = useMemo(() => {
    if (activeTab === 'pending') return pendingTickets;
    if (activeTab === 'complete') return completedTickets;
    return tickets;
  }, [activeTab, pendingTickets, completedTickets, tickets]);

  const rows = useMemo(() => {
    if (!q.trim() && !requesterFilter && !developerFilter) return currentTabTickets;
    const query = q.toLowerCase();
    return currentTabTickets.filter(t => (!query || JSON.stringify(t).toLowerCase().includes(query)) && (!requesterFilter || t.requester === requesterFilter) && (!developerFilter || t.assignedTo === developerFilter));
  }, [currentTabTickets, q, requesterFilter, developerFilter]);
  const requesters = [...new Set(tickets.map(t => t.requester).filter(Boolean))].sort();
  const developers = [...new Set(tickets.map(t => t.assignedTo).filter(Boolean))].sort();
  const paginatedRows = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-800">All Technical Tickets</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {pendingTickets.length} pending · {completedTickets.length} complete
            </p>
          </div>

          {/* Tab Switcher Pills */}
          <div className="flex items-center bg-slate-100/80 p-1.5 rounded-xl border border-slate-200/70 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab('pending')}
              className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${
                activeTab === 'pending'
                  ? 'bg-white text-indigo-700 shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pending ({pendingTickets.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('complete')}
              className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${
                activeTab === 'complete'
                  ? 'bg-white text-indigo-700 shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Complete ({completedTickets.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${
                activeTab === 'all'
                  ? 'bg-white text-indigo-700 shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All ({tickets.length})
            </button>
          </div>
        </div>

        <label className="block w-full sm:w-64">
          <span className="mb-1.5 block text-xs font-semibold text-indigo-800">Search tickets</span>
          <div className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-600" />
            <input
              aria-label="Search tickets"
              value={q}
              onChange={e => { setQ(e.target.value); setCurrentPage(1); }}
              className="w-full rounded-xl border border-indigo-300 bg-white py-2.5 pl-10 pr-3 text-sm text-slate-800 shadow-[0_4px_12px_rgba(25,81,220,0.14),0_1px_3px_rgba(25,81,220,0.10)] transition-[border-color,box-shadow] hover:border-indigo-400 hover:shadow-[0_6px_16px_rgba(25,81,220,0.20)] focus:border-indigo-600 focus:outline-none focus:ring-4 focus:ring-indigo-100"
            />
          </div>
        </label>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <CsvExportButton rows={rows} filename={`technical_tickets_${activeTab}`} />
          {currentUser?.role === 'Admin' && <select aria-label="Filter by Requester" value={requesterFilter} onChange={e => { setRequesterFilter(e.target.value); setCurrentPage(1); }} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
            <option value="">All Requesters</option>{requesters.map(v => <option key={v}>{v}</option>)}
          </select>}
          <select aria-label="Filter by Assigned Developer" value={developerFilter} onChange={e => { setDeveloperFilter(e.target.value); setCurrentPage(1); }} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
            <option value="">All Developers</option>{developers.map(v => <option key={v}>{v}</option>)}
          </select>
        </div>
      </div>

      {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}

      {/* MOBILE SLIM HORIZONTAL ROWS (md:hidden) */}
      <div className="md:hidden divide-y divide-slate-100 bg-white rounded-2xl border border-slate-200/70 overflow-hidden mb-4 shadow-xs">
        {paginatedRows.map(t => {
          const resolved = isTicketResolved(t);
          return (
            <div
              key={t.ticketNo}
              onClick={() => setViewingTicket(t)}
              className="px-3 py-2.5 hover:bg-slate-50/80 active:bg-slate-100/70 flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
            >
              {/* Left: Ticket No & Info */}
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span className="font-mono font-bold text-xs text-indigo-700 bg-indigo-50 border border-indigo-100 px-2 py-0.5 rounded-lg shrink-0">
                  {t.ticketNo}
                </span>

                <div className="min-w-0 flex-1">
                  {/* Line 1: Problem / Subject + Status Badge */}
                  <div className="flex items-center gap-1.5">
                    <h4 className="text-xs font-bold text-slate-800 truncate leading-snug">
                      {t.problem || t.application || 'Ticket Request'}
                    </h4>
                    <span
                      className={`px-1.5 py-0.2 rounded text-[9px] font-bold shrink-0 ${
                        resolved
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {t.status || (resolved ? 'Resolved' : 'Pending')}
                    </span>
                  </div>

                  {activeTab === 'pending' && <p className="mt-1 text-[11px] text-slate-600"><span className="font-semibold">Planned Date:</span> {formatDisplayDateTime(t.plannedDate)}</p>}
                  {/* Line 2: Requester • Company • Assigned To */}
                  <div className="text-[11px] text-slate-500 truncate mt-0.5 flex items-center gap-1.5">
                    <span className="font-medium text-slate-700 truncate">{t.requester || '—'}</span>
                    <span>•</span>
                    <span className="truncate">{t.company}</span>
                    <span>•</span>
                    <span className="text-indigo-600 truncate font-medium">{t.assignedTo || 'Unassigned'}</span>
                  </div>
                </div>
              </div>

              {/* Right: Action or Details Button */}
              <div className="shrink-0 flex items-center">
                {!resolved && canSubmit ? (
                  <button
                    type="button"
                    aria-label={`Submit ${t.ticketNo}`}
                    disabled={Boolean(t.actualDate) || submitting[t.ticketNo]}
                    onClick={(e) => {
                      e.stopPropagation();
                      submit(t);
                    }}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-xs active:scale-95 disabled:opacity-50 transition-all whitespace-nowrap cursor-pointer"
                  >
                    {t.actualDate ? 'Done' : submitting[t.ticketNo] ? 'Saving...' : 'Resolve'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setViewingTicket(t);
                    }}
                    className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 active:scale-95 transition-all whitespace-nowrap cursor-pointer inline-flex items-center gap-1"
                  >
                    <Eye className="w-3 h-3 text-indigo-600" />
                    <span>Details</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {!rows.length && (
          <div className="p-8 text-center text-slate-400">
            {loading
              ? 'Loading tickets...'
              : q
                ? `No tickets match "${q}".`
                : activeTab === 'pending'
                  ? 'No pending technical tickets.'
                  : activeTab === 'complete'
                    ? 'No completed technical tickets.'
                    : 'No technical tickets found.'}
          </div>
        )}
      </div>

      {/* DESKTOP DATA TABLE (hidden on mobile) */}
      <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-100 bg-white">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              {['Ticket', 'Requester', 'Company', 'Category', 'Application', 'Problem', 'What Has To Be Changed', 'Assigned To', 'Status', 'Created', ...(activeTab === 'pending' ? ['Planned Date'] : []), 'Actual', 'Action'].map(h => (
                <th key={h} className="whitespace-nowrap p-3">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paginatedRows.map(t => (
              <tr key={t.ticketNo} className="border-t border-slate-100 hover:bg-slate-50/50 transition-colors">
                <td className="whitespace-nowrap p-3 font-semibold">
                  <button
                    type="button"
                    onClick={() => setViewingTicket(t)}
                    className="font-bold text-indigo-700 hover:text-indigo-900 hover:underline cursor-pointer flex items-center gap-1"
                    title="Click to view details"
                  >
                    <span>{t.ticketNo}</span>
                  </button>
                </td>
                <td className="p-3">{t.requester}</td>
                <td className="p-3">{t.company}</td>
                <td className="p-3">{t.category || '—'}</td>
                <td className="p-3">{t.application}</td>
                <td className="max-w-xs p-3">{t.problem}</td>
                <td className="max-w-xs whitespace-pre-wrap p-3">{t.correction || '—'}</td>
                <td className="p-3">{t.assignedTo || '—'}</td>
                <td className="p-3">
                  <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    isTicketResolved(t)
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}>
                    {t.status || (isTicketResolved(t) ? 'Resolved' : 'Pending')}
                  </span>
                </td>
                <td className="whitespace-nowrap p-3">{formatDate(t.createdAt)}</td>
                {activeTab === 'pending' && <td className="whitespace-nowrap p-3">{formatDisplayDateTime(t.plannedDate)}</td>}
                <td className="whitespace-nowrap p-3">{formatDate(t.actualDate)}</td>
                <td className="p-3 whitespace-nowrap">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setViewingTicket(t)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-2.5 py-1.5 font-semibold text-xs transition-colors cursor-pointer"
                      title="View details"
                    >
                      <Eye className="h-3.5 w-3.5 text-indigo-600" />
                      <span>Details</span>
                    </button>
                    {canSubmit && (
                      <button
                        type="button"
                        aria-label={`Submit ${t.ticketNo}`}
                        disabled={Boolean(t.actualDate) || submitting[t.ticketNo]}
                        onClick={() => submit(t)}
                        className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700 disabled:cursor-default disabled:bg-slate-100 disabled:text-slate-500 cursor-pointer"
                      >
                        {t.actualDate ? 'Submitted' : submitting[t.ticketNo] ? 'Saving...' : 'Submit'}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={activeTab === 'pending' ? 13 : 12} className="p-8 text-center text-slate-400">
                  {loading
                    ? 'Loading tickets...'
                    : q
                      ? `No tickets match "${q}".`
                      : activeTab === 'pending'
                        ? 'No pending technical tickets.'
                        : activeTab === 'complete'
                          ? 'No completed technical tickets.'
                          : 'No technical tickets found.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Pagination currentPage={Math.min(currentPage, Math.max(1, Math.ceil(rows.length / pageSize)))} pageSize={pageSize} totalItems={rows.length} onPageChange={setCurrentPage} onPageSizeChange={size => { setPageSize(size); setCurrentPage(1); }} />

      <Modal
        isOpen={Boolean(selectedTicket)}
        title={`Submit ${selectedTicket?.ticketNo || 'Ticket'}`}
        onClose={() => { if (!pending.current.has(selectedTicket?.ticketNo)) setSelectedTicket(null); }}
      >
        <form onSubmit={confirmSubmit} className="space-y-4">
          <label className="block text-xs font-semibold text-slate-700">
            Resolved Remark <span className="text-red-500">*</span>
            <textarea
              autoFocus
              required
              rows={4}
              value={resolvedRemark}
              disabled={Boolean(submitting[selectedTicket?.ticketNo])}
              onChange={e => { setResolvedRemark(e.target.value); setRemarkError(''); }}
              placeholder="Describe how the issue was resolved..."
              className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </label>
          {remarkError && <p role="alert" className="text-xs text-red-600">{remarkError}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={Boolean(submitting[selectedTicket?.ticketNo])}
              onClick={() => setSelectedTicket(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={Boolean(submitting[selectedTicket?.ticketNo])}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
            >
              {submitting[selectedTicket?.ticketNo] ? 'Saving...' : 'Submit'}
            </button>
          </div>
        </form>
      </Modal>

      <TechnicalTicketDetailsModal
        isOpen={Boolean(visibleDetails)}
        ticket={visibleDetails}
        canSubmit={canSubmit}
        onResolveClick={t => submit(t)}
        onClose={() => setViewingTicket(null)}
      />
    </div>
  );
}
