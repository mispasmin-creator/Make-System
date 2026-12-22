import { useEffect, useRef, useState } from 'react';
import { BadgeCheck, ClipboardCheck, Plus, Eye, CheckCircle } from 'lucide-react';
import { repairService, getCachedRepairIssues, subscribeRepairIssues, getRepairMode, enableRepairDemo, canRepairAction } from '../services/repairService';
import { Pagination } from '../components/Pagination';
import { Modal } from '../components/Modal';
import { ImageAttachmentCell } from '../components/ImageAttachmentCell';
import { RepairIssueDetailsModal } from '../components/RepairIssueDetailsModal';
import { CsvExportButton } from '../components/CsvExportButton';
import { formatDisplayDateTime } from '../utils/dateUtils';
import { scopeRepairIssues } from '../utils/recordAccess.mjs';

const button = 'inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-700 px-4 py-2.5 text-xs font-semibold text-white shadow-xs shadow-indigo-300/40 hover:from-indigo-500 hover:to-indigo-600 transition-all cursor-pointer disabled:opacity-50';
const control = 'mt-2 w-full rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400 transition-all';

function RecordsTable({ title, records, stage, onAction, onViewDetails, canAct }) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const current = Math.min(page, Math.max(1, Math.ceil(records.length / pageSize)));
  const history = title === 'History';
  const headings = ['Sr No.', 'Name of Requester', 'Company', 'Things Not Working', 'Location Of Problem', 'Image'];
  if (stage === 'repair' || history) headings.push('Problem', 'Where Have To Solve', 'Assigned Developer');
  if (history) headings.push(...(stage === 'repair' ? ['Problem Resolve Remark', 'Resolved At'] : ['Approval At']));
  if (!history) headings.push('Planned Date');
  headings.push('Action');

  const pagedRecords = records.slice((current - 1) * pageSize, current * pageSize);

  return (
    <section className="flex flex-1 min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200/70 bg-white shadow-[0_6px_24px_-4px_rgba(15,23,42,0.05),0_2px_8px_-1px_rgba(15,23,42,0.02)]">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 sm:px-5 sm:py-4">
        <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
          <span>{title}</span>
          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-600 border border-indigo-100">
            {records.length}
          </span>
        </h2>
      </div>

      {/* MOBILE SLIM HORIZONTAL ROWS (md:hidden) */}
      <div className="md:hidden flex-1 overflow-y-auto divide-y divide-slate-100 bg-white">
        {records.length === 0 ? (
          <div className="p-8 text-center text-slate-400">
            No {title.toLowerCase()} records.
          </div>
        ) : (
          records.map((issue) => {
            const isCompleted = Boolean(issue[stage]?.actual);

            return (
              <div
                key={issue.id}
                onClick={() => onViewDetails(issue)}
                className="px-3 py-2.5 hover:bg-slate-50/80 active:bg-slate-100/70 flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
              >
                {/* Left: Serial Badge & Text info */}
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="font-mono font-bold text-xs text-indigo-700 bg-indigo-50 border border-indigo-100 px-2 py-0.5 rounded-lg shrink-0">
                    {issue.serial}
                  </span>

                  <div className="min-w-0 flex-1">
                    {/* Line 1: Title & Status */}
                    <div className="flex items-center gap-1.5">
                      <h4 className="text-xs font-bold text-slate-800 truncate leading-snug">
                        {issue.description || 'No description'}
                      </h4>
                      <span
                        className={`px-1.5 py-0.2 rounded text-[9px] font-bold shrink-0 ${
                          isCompleted
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {isCompleted ? 'Done' : 'Pending'}
                      </span>
                    </div>

                    {!history && <p className="mt-1 text-[11px] text-slate-600"><span className="font-semibold">Planned Date:</span> {formatDisplayDateTime(issue[stage]?.planned)}</p>}
                    {/* Line 2: Requester • Company • Location */}
                    <div className="text-[11px] text-slate-500 truncate mt-0.5 flex items-center gap-1.5">
                      <span className="font-medium text-slate-700 truncate">{issue.requester || '—'}</span>
                      <span>•</span>
                      <span className="truncate">{issue.company || '—'}</span>
                      {issue.location && (
                        <>
                          <span>•</span>
                          <span className="text-slate-400 truncate">{issue.location}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right: Action Button */}
                <div className="shrink-0 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onViewDetails(issue);
                    }}
                    className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 active:scale-95 transition-all whitespace-nowrap cursor-pointer inline-flex items-center gap-1"
                  >
                    <Eye className="w-3 h-3 text-indigo-600" />
                    <span>Details</span>
                  </button>
                  {!isCompleted && canAct && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAction(issue);
                      }}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-xs active:scale-95 transition-all whitespace-nowrap cursor-pointer"
                    >
                      {stage === 'approval' ? 'Approve' : 'Resolve'}
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* DESKTOP DATA TABLE (hidden on mobile) */}
      <div className="hidden md:block flex-1 overflow-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 border-b border-slate-200/70 bg-slate-50 shadow-xs">
            <tr>
              {headings.map(h => (
                <th key={h} className="whitespace-nowrap px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="text-slate-600 [&>tr]:transition-colors [&>tr:hover]:bg-slate-50/80">
            {pagedRecords.map(issue => (
              <tr key={issue.id} className="border-t border-slate-100">
                <td className="whitespace-nowrap px-5 py-4 font-semibold text-indigo-700">{issue.serial}</td>
                <td className="px-5 py-4">{issue.requester}</td>
                <td className="px-5 py-4">{issue.company}</td>
                <td className="min-w-56 whitespace-pre-wrap px-5 py-4">{issue.description}</td>
                <td className="px-5 py-4">{issue.location || '—'}</td>
                <td className="px-5 py-4"><ImageAttachmentCell attachments={issue.attachments} showAsTd={false} /></td>
                {(stage === 'repair' || history) && (
                  <>
                    <td className="px-5 py-4">{issue.assessment?.repairRequired || '—'}</td>
                    <td className="whitespace-pre-wrap px-5 py-4">{issue.assessment?.whereToSolve || '—'}</td>
                    <td className="px-5 py-4">{issue.assessment?.assignedDeveloper || '—'}</td>
                  </>
                )}
                {!history && <td className="whitespace-nowrap px-5 py-4">{formatDisplayDateTime(issue[stage]?.planned)}</td>}
                {history && (
                  <>
                    {stage === 'repair' && <td className="whitespace-pre-wrap px-5 py-4">{issue.repair?.remarks || '—'}</td>}
                    <td className="whitespace-nowrap px-5 py-4">{formatDisplayDateTime(issue[stage]?.actual)}</td>
                  </>
                )}
                <td className="whitespace-nowrap px-5 py-4">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onViewDetails(issue)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100"
                      title="View details"
                    >
                      <Eye className="h-3.5 w-3.5 text-indigo-600" />
                      <span>Details</span>
                    </button>
                    {!history && canAct && (
                      <button type="button" onClick={() => onAction(issue)} className={`${button} whitespace-nowrap`}>
                        {stage === 'approval' ? 'Approve' : 'Resolve Problem'}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!records.length && (
              <tr>
                <td colSpan={headings.length} className="p-8 text-center text-slate-400">
                  No {title.toLowerCase()} records.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Pagination currentPage={current} pageSize={pageSize} totalItems={records.length} onPageChange={setPage} onPageSizeChange={size => { setPageSize(size); setPage(1); }} />
    </section>
  );
}

export function RepairRecordsPage({ onNavigate, currentUser, stage = 'approval', developerOptions = [] }) {
  const [cachedIssues, setIssues] = useState(getCachedRepairIssues);
  const issues = scopeRepairIssues(currentUser, cachedIssues);
  const [mode, setMode] = useState(getRepairMode);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState(null);
  const [detailsIssue, setDetailsIssue] = useState(null);
  const visibleDetails = issues.find(issue => issue.id === detailsIssue?.id);
  const [detailsRemark, setDetailsRemark] = useState('');
  const [detailsError, setDetailsError] = useState('');
  const [form, setForm] = useState({ repairRequired: 'Yes', whereToSolve: '', assignedDeveloper: '', remarks: '' });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState('pending');
  const [requesterFilter, setRequesterFilter] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [developerFilter, setDeveloperFilter] = useState('');
  const busy = useRef(false);
  const approval = stage === 'approval';
  const title = approval ? 'Approval For Repair' : 'Resolve Problem';
  const canAct = canRepairAction(currentUser, approval ? 'assessment' : 'repair');

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeRepairIssues(data => { if (active) setIssues(data); });
    async function refresh() {
      if (busy.current || getRepairMode() === 'unconfigured') return;
      try { await repairService.listIssues(); if (active) setError(''); }
      catch (err) { if (active) setError(err.message); }
    }
    refresh();
    return () => { active = false; unsubscribe(); };
  }, [mode]);

  function open(issue) {
    setSelected(issue); setForm({ repairRequired: 'Yes', whereToSolve: '', assignedDeveloper: '', remarks: '' }); setFormError('');
  }

  function viewDetails(issue) {
    setDetailsIssue(issue); setDetailsRemark(''); setDetailsError('');
  }

  async function submitFromDetails(issue) {
    if (approval) {
      setDetailsIssue(null);
      open(issue);
      return;
    }
    if (!detailsRemark.trim()) { setDetailsError('Problem Resolve Remark is required.'); return; }
    if (busy.current) return;
    busy.current = true; setSaving(true); setDetailsError('');
    try {
      await repairService.completeRepair(issue.id, { remarks: detailsRemark.trim() }, currentUser, issue.version);
      setMessage('Submitted successfully');
      setDetailsIssue(null);
      setDetailsRemark('');
    } catch (err) { setDetailsError(err.message); }
    finally { busy.current = false; setSaving(false); }
  }

  async function submit(e) {
    e.preventDefault(); if (busy.current || !selected) return;
    if (approval && form.repairRequired === 'Yes' && !form.assignedDeveloper) { setFormError('Please assign a developer.'); return; }
    if (approval ? !form.whereToSolve.trim() : !form.remarks.trim()) { setFormError(approval ? 'Where Have To Solve is required.' : 'Problem Resolve Remark is required.'); return; }
    busy.current = true; setSaving(true); setFormError('');
    try {
      if (approval) await repairService.submitAssessment(selected.id, form, currentUser, selected.version);
      else await repairService.completeRepair(selected.id, form, currentUser, selected.version);
      setMessage('Submitted successfully');
      setSelected(null);
    } catch (err) { setFormError(err.message); }
    finally { busy.current = false; setSaving(false); }
  }

  const eligible = approval ? issues : issues.filter(issue => issue.approval?.actual && issue.assessment?.repairRequired === 'Yes');
  const pending = eligible.filter(issue => !issue[stage]?.actual);
  const history = eligible.filter(issue => Boolean(issue[stage]?.actual));
  const availableRequesters = [...new Set(eligible.map(issue => issue.requester).filter(Boolean))].sort();
  const availableCompanies = [...new Set(eligible.map(issue => issue.company).filter(Boolean))].sort();
  const availableDevelopers = [...new Set([...developerOptions, ...eligible.map(issue => issue.assessment?.assignedDeveloper)].filter(Boolean))].sort();
  const matchesFilters = issue => (!requesterFilter || issue.requester === requesterFilter) && (!companyFilter || issue.company === companyFilter) && (!developerFilter || issue.assessment?.assignedDeveloper === developerFilter);
  const filteredPending = pending.filter(matchesFilters);
  const filteredHistory = history.filter(matchesFilters);

  return (
    <div className="h-full flex flex-col space-y-3 sm:space-y-4 overflow-hidden bg-[#f6f8fb] p-3 sm:p-5 font-sans">
      {/* Header */}
      <div className="flex shrink-0 flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/70 bg-white p-3.5 sm:p-4 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.04)]">
        <div className="flex items-center gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr from-indigo-600 to-indigo-500 text-white shadow-sm shadow-indigo-300/40">
            {approval ? <ClipboardCheck className="h-5 w-5" /> : <BadgeCheck className="h-5 w-5" />}
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold leading-tight tracking-tight text-slate-800">{title}</h1>
            <p className="mt-0.5 text-xs text-slate-500">System Repair FMS</p>
          </div>
        </div>
        <button type="button" onClick={() => onNavigate('repair-new')} className={`${button} justify-center w-full sm:w-auto`}>
          <Plus className="h-4 w-4" />
          <span>New Issue Request</span>
        </button>
      </div>

      {mode === 'unconfigured' ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
          <p className="mb-3 text-sm text-amber-900">Repair backend configuration pending. Sheet link aur mapping dene ke baad live saving connect hogi.</p>
          <button type="button" onClick={() => { enableRepairDemo(); setMode(getRepairMode()); }} className={button}>
            Open development demo
          </button>
        </div>
      ) : (
        <>
          {mode === 'demo' && (
            <p className="rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900">Development demo — browser-only data, not connected to Google Sheets.</p>
          )}
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          {message && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}

          {/* Tab Selector */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/70 bg-white p-2 shadow-xs sm:flex-nowrap sm:p-3">
            <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <div className="inline-flex shrink-0 gap-1 rounded-xl border border-slate-200/70 bg-slate-100/80 p-1">
                {[['pending', 'Pending', pending.length], ['history', 'History', history.length]].map(([key, label, count]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={activeTab === key}
                    onClick={() => setActiveTab(key)}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                      activeTab === key
                        ? 'bg-white text-indigo-700 shadow-xs font-bold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label} ({count})
                  </button>
                ))}
              </div>
              <select aria-label="Filter by Requester" value={requesterFilter} onChange={e => setRequesterFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"><option value="">All Requesters</option>{availableRequesters.map(v => <option key={v}>{v}</option>)}</select>
              <select aria-label="Filter by Company" value={companyFilter} onChange={e => setCompanyFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"><option value="">All Companies</option>{availableCompanies.map(v => <option key={v}>{v}</option>)}</select>
              {!approval && <select aria-label="Filter by Assigned Developer" value={developerFilter} onChange={e => setDeveloperFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"><option value="">All Developers</option>{availableDevelopers.map(v => <option key={v}>{v}</option>)}</select>}
              <CsvExportButton rows={activeTab === 'pending' ? filteredPending : filteredHistory} filename={`${approval ? 'approval_for_repair' : 'resolve_problem'}_${activeTab}`} />
            </div>
            <span className="hidden shrink-0 text-xs text-slate-400 sm:block">{issues.length} total requests</span>
          </div>

          <RecordsTable
            key={activeTab}
            title={activeTab === 'pending' ? 'Pending' : 'History'}
            records={activeTab === 'pending' ? filteredPending : filteredHistory}
            stage={stage}
            canAct={canAct}
            onAction={open}
            onViewDetails={viewDetails}
          />
        </>
      )}

      {/* Action / Details Modal */}
      <Modal
        isOpen={Boolean(selected)}
        title={`${approval ? 'Approval For Repair' : 'Resolve Problem'} — ${selected?.serial || ''}`}
        onClose={() => { if (!busy.current) setSelected(null); }}
      >
        {selected && (
          selected[stage]?.actual ? (
            /* Read-only Details View for History records */
            <div className="space-y-3 text-xs">
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-1.5">
                <p className="font-bold text-slate-800 text-sm">{selected.requester} · {selected.company}</p>
                <p className="text-slate-700 whitespace-pre-wrap">{selected.description}</p>
                <p className="text-slate-500">Location: {selected.location || '—'}</p>
              </div>

              <div className="p-3.5 bg-emerald-50/80 rounded-xl border border-emerald-200/80 space-y-1.5 text-emerald-950">
                <p className="font-bold text-emerald-900 flex items-center gap-1.5">
                  <CheckCircle className="w-4 h-4 text-emerald-600" />
                  <span>{approval ? 'Approved Record' : 'Resolved Record'}</span>
                </p>
                <p className="text-[11px] text-emerald-800">
                  Completed At: {formatDisplayDateTime(selected[stage]?.actual)}
                </p>
                {selected.assessment?.assignedDeveloper && (
                  <p><strong>Assigned Developer:</strong> {selected.assessment.assignedDeveloper}</p>
                )}
                {selected.assessment?.whereToSolve && (
                  <p><strong>Where To Solve:</strong> {selected.assessment.whereToSolve}</p>
                )}
                {selected.repair?.remarks && (
                  <p><strong>Resolution Remarks:</strong> {selected.repair.remarks}</p>
                )}
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          ) : (
            /* Action form for Pending records */
            <form onSubmit={submit} className="space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3 text-xs space-y-1">
                <p className="font-bold text-slate-800">{selected.requester} · {selected.company}</p>
                <p className="text-slate-700 whitespace-pre-wrap">{selected.description}</p>
                <p className="text-slate-500">Location: {selected.location || '—'}</p>
              </div>
              <fieldset disabled={saving} className="space-y-4">
                {approval ? (
                  <>
                    <label className="block text-xs font-semibold text-slate-700">
                      Repair Required *
                      <select
                        value={form.repairRequired}
                        onChange={e => setForm({ ...form, repairRequired: e.target.value })}
                        className={control}
                      >
                        <option>Yes</option>
                        <option>No</option>
                      </select>
                    </label>
                    {form.repairRequired === 'Yes' && (
                      <label className="block text-xs font-semibold text-slate-700">
                        Assign Developer *
                        <select
                          required
                          value={form.assignedDeveloper}
                          onChange={e => setForm({ ...form, assignedDeveloper: e.target.value })}
                          className={control}
                        >
                          <option value="">Select developer</option>
                          {availableDevelopers.map(d => <option key={d} value={d}>{d}</option>)}
                        </select>
                      </label>
                    )}
                    <label className="block text-xs font-semibold text-slate-700">
                      Where Have To Solve *
                      <textarea
                        required
                        rows={3}
                        value={form.whereToSolve}
                        onChange={e => setForm({ ...form, whereToSolve: e.target.value })}
                        className={control}
                        placeholder="Specify location / file / system area"
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <div className="p-2.5 bg-indigo-50/60 rounded-xl border border-indigo-100 text-xs space-y-1">
                      <p className="text-slate-700"><strong className="text-indigo-900">Where Have To Solve:</strong> {selected.assessment?.whereToSolve || '—'}</p>
                      <p className="text-slate-700"><strong className="text-indigo-900">Assigned Developer:</strong> {selected.assessment?.assignedDeveloper || '—'}</p>
                    </div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Problem Resolve Remark *
                      <textarea
                        required
                        rows={4}
                        value={form.remarks}
                        onChange={e => setForm({ ...form, remarks: e.target.value })}
                        className={control}
                        placeholder="Enter resolution notes and steps taken"
                      />
                    </label>
                  </>
                )}
                {formError && <p role="alert" className="text-xs text-red-600 font-semibold">{formError}</p>}
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button type="submit" className={button}>
                    {saving ? 'Saving...' : approval ? 'Submit Approval' : 'Submit Resolution'}
                  </button>
                </div>
              </fieldset>
            </form>
          )
        )}
      </Modal>
      <RepairIssueDetailsModal
        issue={visibleDetails}
        onClose={() => { if (!busy.current) setDetailsIssue(null); }}
        onSubmit={detailsIssue && !detailsIssue[stage]?.actual && canAct ? submitFromDetails : undefined}
        submitLabel="Submit"
        showRemark={!approval && Boolean(detailsIssue) && !detailsIssue?.[stage]?.actual && canAct}
        remark={detailsRemark}
        onRemarkChange={value => { setDetailsRemark(value); setDetailsError(''); }}
        remarkError={detailsError}
        submitting={saving}
      />
    </div>
  );
}
