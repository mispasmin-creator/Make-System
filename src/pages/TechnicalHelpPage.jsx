import { useEffect, useRef, useState } from 'react';
import { Building, Layers, FileSpreadsheet, UploadCloud, PlusCircle, X, Search, Eye } from 'lucide-react';
import { Modal } from '../components/Modal';
import { TechnicalTicketDetailsModal } from '../components/TechnicalTicketDetailsModal';
import { technicalHelpService, getCachedTechnicalTickets, subscribeTechnicalTickets, listTechnicalTickets } from '../services/technicalHelpService';
import { dataService } from '../services/dataService';
import { uploadAttachments } from '../utils/uploadAttachments.mjs';
import { loadLocalUsers } from '../services/authService';
import { GOOGLE_SHEETS_CONFIG } from '../config/integrationConfig';
import { Pagination } from '../components/Pagination';
import { CsvExportButton } from '../components/CsvExportButton';
import { scopeTechnicalTickets } from '../utils/technicalTicketAccess.mjs';

const formatDate = value => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('en-US', { timeZone: 'Asia/Kolkata', hour12: false });
};

export function TechnicalHelpPage({ currentUser, onCreated, companyOptions = [] }) {
  const [open, setOpen] = useState(false);
  const [tickets, setTickets] = useState(getCachedTechnicalTickets);
  const [q, setQ] = useState('');
  const [requesterFilter, setRequesterFilter] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [loading, setLoading] = useState(() => getCachedTechnicalTickets().length === 0);
  const [historyError, setHistoryError] = useState('');
  const [viewingTicket, setViewingTicket] = useState(null);
  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeTechnicalTickets(data => { if (active) setTickets(data); });
    listTechnicalTickets().then(data => { if (active) { setTickets(data); setHistoryError(''); } })
      .catch(err => { if (active) setHistoryError(err.message || 'Unable to load ticket history.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; unsubscribe(); };
  }, []);
  const companies = companyOptions;
  const empty = () => ({ submissionType: 'Self', onBehalfOf: '', customOnBehalf: '', category: 'Sheet/FMS', helpTicketNumber: '', company: '', application: '', sheetPage: '', url: '', problem: '', correction: '' });
  const [form, setForm] = useState(empty);
  const [attachments, setAttachments] = useState([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const update = e => setForm({ ...form, [e.target.name]: e.target.value });
  async function selectFiles(e) {
    const files = Array.from(e.target.files || []); e.target.value = '';
    try {
      for (const file of files) {
        if (!GOOGLE_SHEETS_CONFIG.attachments.allowedMimeTypes.includes(file.type)) throw new Error('Choose PNG, JPG, WEBP or PDF files.');
        if (file.size > GOOGLE_SHEETS_CONFIG.attachments.maxFileSizeBytes) throw new Error(`${file.name} exceeds 10 MB.`);
      }
      const selected = await Promise.all(files.map(async file => ({ id: crypto.randomUUID(), name: file.name, type: file.type, size: file.size, base64Data: await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error('Unable to read file.')); reader.readAsDataURL(file); }) })));
      setAttachments(prev => [...prev, ...selected]); setError('');
    } catch (err) { setError(err.message); }
  }
  async function submit(e) {
    e.preventDefault(); if (busy.current) return;
    const behalf = form.onBehalfOf === 'Other' ? form.customOnBehalf.trim() : form.onBehalfOf;
    if (form.submissionType === 'On Behalf' && !behalf) { setError('Please select or enter a name and role.'); return; }
    if (form.problem.trim().length < 10) { setError('Problem description must be at least 10 characters.'); return; }
    busy.current = true; setSaving(true); setError(''); setMessage('');
    try {
      const uploaded = await uploadAttachments(attachments,
        att => dataService.uploadAttachment(att),
        (att, result) => setAttachments(prev => prev.map(a => a.id === att.id ? result : a)));
      const data = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()]));
      delete data.customOnBehalf;
      const t = await technicalHelpService.createTechnicalTicket({ ...data, onBehalfOf: form.submissionType === 'On Behalf' ? behalf : '', requester: currentUser?.fullName, attachments: uploaded });
      setMessage(`Ticket ${t.ticketNo} raised successfully.`); setForm(empty()); setAttachments([]); setOpen(false); onCreated?.(t);
    } catch (err) { setError(err.message || 'Unable to submit ticket.'); }
    finally { busy.current = false; setSaving(false); }
  }
  const inputClass = 'mt-1.5 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-400';
const field = (name, label, _placeholder, required = true, textarea = false) => <label className="block text-xs font-semibold text-slate-800">{label} {required && <span className="text-red-500">*</span>}{textarea ? <textarea name={name} value={form[name]} onChange={update} required={required} rows={4} className={inputClass} /> : <input name={name} value={form[name]} onChange={update} required={required} type={name === 'url' ? 'url' : 'text'} className={inputClass} />}</label>;
  const closeForm = () => { if (!busy.current) { setOpen(false); setError(''); } };
  const visibleTickets = scopeTechnicalTickets(currentUser, tickets);
  const visibleDetails = visibleTickets.find(t => t.ticketNo === viewingTicket?.ticketNo);
  const resolved = visibleTickets.filter(t => t.actualDate || /^resolved$/i.test(String(t.status || '').trim()));
  const requesters = [...new Set(resolved.map(t => t.requester).filter(Boolean))].sort();
  const rows = resolved.filter(t => (!q || JSON.stringify(t).toLowerCase().includes(q.toLowerCase())) && (!requesterFilter || t.requester === requesterFilter));
  const paginatedRows = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  return <div className="flex-1 overflow-y-auto bg-[#f7f9fc] p-4 sm:p-6"><div className="w-full">{currentUser?.role === 'Admin' && <div className="mb-3 flex flex-wrap gap-2"><select aria-label="Filter by Requester" value={requesterFilter} onChange={e => { setRequesterFilter(e.target.value); setCurrentPage(1); }} className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs"><option value="">All Requesters</option>{requesters.map(v => <option key={v}>{v}</option>)}</select></div>}
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-bold text-slate-900">Raise Technical Help Ticket</h1><p className="mt-1 text-xs text-slate-500"></p></div><div className="flex flex-wrap items-center gap-2"><CsvExportButton rows={rows} filename="technical_help_resolved_history" /><button type="button" onClick={() => { setOpen(true); setMessage(''); setError(''); }} className="flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"><PlusCircle className="h-4 w-4" />Raise Ticket</button></div></div>
    {message && <p role="status" className="mb-4 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800">{message}</p>}
    <section className="rounded-lg border border-slate-200 bg-white shadow-xs"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4"><h2 className="text-sm font-bold text-slate-800">Resolved History <span className="ml-2 rounded-full bg-blue-50 px-2 py-1 text-xs text-blue-600">{rows.length}</span></h2><div className="relative w-full sm:w-64"><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input aria-label="Search history" placeholder="Search tickets..." value={q} onChange={e => setQ(e.target.value)} className="w-full rounded-md border border-slate-200 py-2 pl-9 pr-3 text-xs focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100" /></div></div>
      {historyError && <p role="alert" className="m-4 rounded-lg bg-red-50 p-3 text-xs text-red-700">{historyError}</p>}
        {/* MOBILE SLIM HORIZONTAL ROWS (md:hidden) */}
        <div className="md:hidden divide-y divide-slate-100 bg-white">
          {!rows.length ? (
            <div className="p-8 text-center text-slate-400">{loading ? 'Loading tickets...' : 'No resolved tickets yet.'}</div>
          ) : (
            paginatedRows.map(t => (
              <div
                key={t.ticketNo}
                onClick={() => setViewingTicket(t)}
                className="px-3 py-2.5 hover:bg-slate-50/80 active:bg-slate-100/70 flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="font-mono font-bold text-xs text-blue-700 bg-blue-50 border border-blue-100 px-2 py-0.5 rounded-lg shrink-0">
                    {t.ticketNo}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <h4 className="text-xs font-bold text-slate-800 truncate leading-snug">
                        {t.problem || t.application || 'Technical Ticket'}
                      </h4>
                      <span className="px-1.5 py-0.2 rounded text-[9px] font-bold shrink-0 bg-emerald-100 text-emerald-800">
                        {t.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5 flex items-center gap-1.5">
                      <span className="font-medium text-slate-700 truncate">{t.onBehalfOf ? `${t.onBehalfOf} (by ${t.requester})` : t.requester}</span>
                      <span>•</span>
                      <span className="truncate">{t.company}</span>
                      <span>•</span>
                      <span className="truncate">{t.application}</span>
                    </div>
                  </div>
                </div>

                <div className="shrink-0 flex items-center">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setViewingTicket(t);
                    }}
                    className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 active:scale-95 transition-all whitespace-nowrap cursor-pointer inline-flex items-center gap-1"
                  >
                    <Eye className="w-3 h-3 text-blue-600" />
                    <span>Details</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* DESKTOP DATA TABLE (hidden md:block) */}
        <div className="hidden md:block w-full overflow-x-auto"><table className="technical-help-table w-full min-w-[2050px] table-fixed text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr>{['Ticket', 'Requester', 'Company', 'Category', 'Application', 'Problem', 'What Has To Be Changed', 'Status', 'Created', 'Resolved', 'Action'].map(h => <th key={h} className="whitespace-nowrap p-3">{h}</th>)}</tr></thead><tbody>
         {rows.map(t => <tr key={t.ticketNo} className="border-t border-slate-100"><td className="whitespace-nowrap p-3 font-semibold text-blue-700"><button type="button" onClick={() => setViewingTicket(t)} className="font-bold text-blue-700 hover:text-blue-900 hover:underline cursor-pointer flex items-center gap-1" title="Click to view details"><span>{t.ticketNo}</span></button></td><td className="p-3">{t.onBehalfOf ? `${t.onBehalfOf} (by ${t.requester})` : t.requester}</td><td className="p-3">{t.company}</td><td className="p-3">{t.category || '—'}</td><td className="p-3">{t.application}</td><td className="max-w-xs whitespace-pre-wrap p-3">{t.problem}</td><td className="max-w-xs whitespace-pre-wrap p-3">{t.correction || '—'}</td><td className="p-3">{t.status}</td><td className="whitespace-nowrap p-3">{formatDate(t.createdAt)}</td><td className="whitespace-nowrap p-3">{formatDate(t.actualDate)}</td><td className="p-3 whitespace-nowrap"><button type="button" onClick={() => setViewingTicket(t)} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 border border-blue-200 transition-colors cursor-pointer" title="View details"><Eye className="h-3.5 w-3.5" /><span>Details</span></button></td></tr>)}
        {!rows.length && <tr><td colSpan={11} className="p-8 text-center text-slate-400">{loading ? 'Loading tickets...' : 'No resolved tickets yet.'}</td></tr>}
      </tbody></table></div><Pagination currentPage={Math.min(currentPage, Math.max(1, Math.ceil(rows.length / pageSize)))} totalItems={rows.length} pageSize={pageSize} onPageChange={setCurrentPage} onPageSizeChange={size => { setPageSize(size); setCurrentPage(1); }} /></section>
    <Modal isOpen={open} onClose={closeForm} title="Raise Technical Help Ticket" large closeOnBackdrop={false}>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">{error}</p>}
    <form onSubmit={submit}><fieldset disabled={saving} className="space-y-5 disabled:opacity-70">
      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs sm:p-6"><h2 className="mb-5 flex items-center gap-2 text-sm font-bold"><Building className="h-4 w-4 text-blue-500" />Requester & System Identification</h2><div className="grid gap-5 md:grid-cols-2">
        <fieldset><legend className="mb-2 text-xs font-semibold">Raising For <span className="text-red-500">*</span></legend><div className="flex flex-wrap gap-3 text-xs">{['Self', 'On Behalf'].map(type => <label key={type} className="flex items-center gap-1.5"><input type="radio" name="submissionType" value={type} checked={form.submissionType === type} onChange={update} className="accent-blue-600" />{type === 'Self' ? `By Self (${currentUser?.fullName || 'User'})` : type}</label>)}</div></fieldset>
        {form.submissionType === 'On Behalf' && <div><label className="block text-xs font-semibold">On Behalf Of (Name & Role) <span className="text-red-500">*</span><select name="onBehalfOf" value={form.onBehalfOf} onChange={update} required className={inputClass}><option value="">-- Select Person (Name & Role) --</option>{loadLocalUsers().filter(u => u.status === 'Active').map(u => <option key={u.id} value={`${u.fullName} (${u.department || u.role})`}>{u.fullName} ({u.department || u.role})</option>)}<option value="Other">Other (Type Name & Role)</option></select></label>{form.onBehalfOf === 'Other' && field('customOnBehalf', 'Name & Role', 'e.g. Ramesh Kumar (Store In-charge)')}</div>}
        <label className="block text-xs font-semibold">Company <span className="text-red-500">*</span><select name="company" value={form.company} onChange={update} required className={inputClass}><option value="">Select company</option>{companies.map(c => <option key={c}>{c}</option>)}</select></label>
        <label className="block text-xs font-semibold">Category <span className="text-red-500">*</span><select name="category" value={form.category} onChange={update} required className={inputClass}>{['Sheet/FMS', 'Google Forms', 'Website', 'React Application', 'Other'].map(c => <option key={c}>{c}</option>)}</select></label>
        {field('helpTicketNumber', 'External Help Ticket (Optional)', 'e.g. HD-9842', false)}
      </div></section>
      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs sm:p-6"><h2 className="mb-5 flex items-center gap-2 text-sm font-bold"><Layers className="h-4 w-4 text-blue-500" />Application & Target Details</h2><div className="grid gap-5 sm:grid-cols-2">{field('application', 'FMS / Application Name', 'e.g. Purchase Order FMS or Customer Portal')}{field('sheetPage', 'Sheet / Tab / Page Name', 'e.g. Vendor Inward Tab or /checkout page')}<div className="sm:col-span-2">{field('url', 'System / Page URL (Optional)', 'https://docs.google.com/spreadsheets/d/...', false)}</div></div></section>
      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs sm:p-6"><h2 className="mb-5 flex items-center gap-2 text-sm font-bold"><FileSpreadsheet className="h-4 w-4 text-blue-500" />Problem Description & Requested Correction</h2><div className="space-y-5">{field('problem', 'Problem Encountered', 'Explain the error message, incorrect calculation, macro failure, or form problem in detail...', true, true)}{field('correction', 'What Has To Be Changed', 'Specify the exact expected behavior, corrected formula, dropdown options to add, or column adjustments...', true, true)}<div><p className="mb-2 text-xs font-semibold">Screenshots / PDF Attachments</p><label className="relative flex min-h-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed border-slate-200 bg-slate-50 p-4 text-center focus-within:ring-2 focus-within:ring-blue-400"><UploadCloud className="mb-1 h-6 w-6 text-blue-500" /><span className="text-xs font-semibold">Click to upload Image or PDF</span><span className="text-[11px] text-slate-500">PNG, JPG, WEBP or PDF · Maximum 10 MB per file</span><input type="file" aria-label="Upload screenshots or PDFs" multiple accept="image/png,image/jpeg,image/webp,application/pdf" onChange={selectFiles} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" /></label></div>{attachments.map(file => <div key={file.id} className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2 text-xs"><span className="truncate">{file.name}</span><button type="button" aria-label={`Remove ${file.name}`} onClick={() => setAttachments(prev => prev.filter(a => a.id !== file.id))} className="ml-3 p-1 text-slate-500 hover:text-red-600"><X className="h-4 w-4" /></button></div>)}</div></section>
      <div className="flex justify-end gap-3 pb-2"><button type="button" onClick={closeForm} className="rounded-md border border-slate-200 bg-white px-4 py-2 text-xs font-semibold">Cancel</button><button type="submit" className="flex items-center gap-2 rounded-md bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700"><PlusCircle className="h-4 w-4" />{saving ? 'Submitting Ticket...' : 'Submit Ticket'}</button></div>
    </fieldset></form></Modal>
    <TechnicalTicketDetailsModal isOpen={Boolean(visibleDetails)} ticket={visibleDetails} onClose={() => setViewingTicket(null)} />
    </div></div>;
}
