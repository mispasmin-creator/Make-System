import { useState, useMemo } from 'react';
import { Handshake, Check, Eye } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { Pagination } from '../components/Pagination';
import { ImageAttachmentCell } from '../components/ImageAttachmentCell';
import { formatDisplayDate, formatDisplayDateTime } from '../utils/dateUtils';
import { IntroduceActionModal } from '../components/IntroduceActionModal';
import { STAGES } from '../constants/stages';
import { CsvExportButton } from '../components/CsvExportButton';

export function IntroduceSystemPage({
  requests = [],
  onCompleteIntroduction,
  onViewDetails,
  canApprove = true
}) {
  const [activeTab, setActiveTab] = useState('pending'); // 'pending' | 'completed'
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [requesterFilter, setRequesterFilter] = useState('');
  const [developerFilter, setDeveloperFilter] = useState('');

  const pendingRequests = useMemo(() => {
    return requests.filter(r => r.currentStage === STAGES.INTRODUCE);
  }, [requests]);

  const completedRequests = useMemo(() => {
    return requests.filter(r => r.systemIntroduction?.isCompleted);
  }, [requests]);

  const activeList = activeTab === 'pending' ? pendingRequests : completedRequests;
  const requesters = [...new Set(requests.map(r => r.requester || r.createdBy).filter(Boolean))].sort();
  const developers = [...new Set(requests.map(r => r.assignedDeveloper).filter(Boolean))].sort();
  const filteredActiveList = useMemo(() => activeList.filter(r => (!requesterFilter || (r.requester || r.createdBy) === requesterFilter) && (!developerFilter || r.assignedDeveloper === developerFilter)), [activeList, requesterFilter, developerFilter]);

  const paginatedList = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredActiveList.slice(start, start + pageSize);
  }, [filteredActiveList, currentPage, pageSize]);

  return (
    <div className="h-full flex flex-col bg-[#f6f8fb] space-y-3 sm:space-y-4 p-3 sm:p-5 overflow-hidden font-sans">
      {/* Sticky Page Header */}
      <div className="bg-white rounded-2xl border border-slate-200/70 p-3.5 sm:p-4 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.04),0_2px_6px_-1px_rgba(15,23,42,0.02)] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-indigo-500 text-white flex items-center justify-center shadow-sm shadow-indigo-300/40 shrink-0">
            <Handshake className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-800 leading-tight tracking-tight">Introduce System</h1>
            <p className="text-xs text-slate-500">
              • <strong>{pendingRequests.length}</strong> pending
            </p>
          </div>
        </div>

        {/* Tab Switcher Pills */}
        <div className="flex items-center bg-slate-100/80 p-1.5 rounded-xl border border-slate-200/70 text-xs font-semibold">
          <button
            type="button"
            className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${activeTab === 'pending'
                ? 'bg-white text-indigo-700 shadow-xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
              }`}
            onClick={() => {
              setActiveTab('pending');
              setCurrentPage(1);
            }}
          >
            Pending ({pendingRequests.length})
          </button>
          <button
            type="button"
            className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${activeTab === 'completed'
                ? 'bg-white text-indigo-700 shadow-xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
              }`}
            onClick={() => {
              setActiveTab('completed');
              setCurrentPage(1);
            }}
          >
            Completed ({completedRequests.length})
          </button>
        </div>
        <CsvExportButton rows={filteredActiveList} filename={`introduce_system_${activeTab}`} />
      </div>

      <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200/70 bg-white p-3">
        <select aria-label="Filter by Requester" value={requesterFilter} onChange={e => { setRequesterFilter(e.target.value); setCurrentPage(1); }} className="rounded-xl border border-slate-200 px-3 py-2 text-xs"><option value="">All Requesters</option>{requesters.map(v => <option key={v}>{v}</option>)}</select>
        <select aria-label="Filter by Assigned Developer" value={developerFilter} onChange={e => { setDeveloperFilter(e.target.value); setCurrentPage(1); }} className="rounded-xl border border-slate-200 px-3 py-2 text-xs"><option value="">All Developers</option>{developers.map(v => <option key={v}>{v}</option>)}</select>
      </div>

      {/* Main Table Card */}
      <div className="bg-white rounded-2xl border border-slate-200/70 shadow-[0_6px_24px_-4px_rgba(15,23,42,0.05),0_2px_8px_-1px_rgba(15,23,42,0.02)] overflow-hidden flex flex-col flex-1 min-h-0">
        
        {/* MOBILE SLIM HORIZONTAL ROWS (md:hidden) */}
        <div className="md:hidden flex-1 overflow-y-auto divide-y divide-slate-100 bg-white">
          {filteredActiveList.length === 0 ? (
            <div className="p-8 text-center text-slate-400">
              <Handshake className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="font-semibold text-slate-700 text-sm">
                {activeTab === 'pending' ? 'No requests pending introduction' : 'No completed introductions yet'}
              </p>
            </div>
          ) : (
            paginatedList.map((req) => (
              <div
                key={req.id}
                onClick={() => onViewDetails(req)}
                className="px-3 py-2.5 hover:bg-slate-50/80 active:bg-slate-100/70 flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
              >
                {/* Left: Request No & Info */}
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="font-mono font-bold text-xs text-indigo-700 bg-indigo-50 border border-indigo-100 px-2 py-0.5 rounded-lg shrink-0">
                    {req.requestNo}
                  </span>

                  <div className="min-w-0 flex-1">
                    {/* Line 1: System Name + Status Tag */}
                    <div className="flex items-center gap-1.5">
                      <h4 className="text-xs font-bold text-slate-800 truncate leading-snug">
                        {req.systemName || req.systemRequirements || 'System Request'}
                      </h4>
                      <span
                        className={`px-1.5 py-0.2 rounded text-[9px] font-bold shrink-0 ${
                          activeTab === 'completed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {activeTab === 'completed' ? 'Done' : 'Pending'}
                      </span>
                    </div>

                    {activeTab === 'pending' && <p className="mt-1 text-[11px] text-slate-600"><span className="font-semibold">Planned Date:</span> {formatDisplayDateTime(req.plannedIntroduceDate)}</p>}
                    {/* Line 2: Requester • Company • Date */}
                    <div className="text-[11px] text-slate-500 truncate mt-0.5 flex items-center gap-1.5">
                      <span className="font-medium text-slate-700 truncate">{req.requester || req.createdBy || '—'}</span>
                      <span>•</span>
                      <span className="truncate">{req.companyName}</span>
                      <span>•</span>
                      <span className="text-slate-400 truncate">{formatDisplayDate(req.developmentCompletedAt || req.createdAt)}</span>
                    </div>
                  </div>
                </div>

                {/* Right: Action or Details Button */}
                <div className="shrink-0 flex items-center">
                  {activeTab === 'pending' && canApprove ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedRequest(req);
                        setIsModalOpen(true);
                      }}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-xs active:scale-95 transition-all whitespace-nowrap cursor-pointer"
                    >
                      Introduce
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onViewDetails(req);
                      }}
                      className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 active:scale-95 transition-all whitespace-nowrap cursor-pointer inline-flex items-center gap-1"
                    >
                      <Eye className="w-3 h-3 text-indigo-600" />
                      <span>Details</span>
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* DESKTOP DATA TABLE (hidden on mobile) */}
        <div className="hidden md:block overflow-x-auto overflow-y-auto flex-1">
          <table className={`w-full table-fixed border-collapse text-left text-xs ${activeTab === 'pending' ? 'min-w-[1710px]' : 'min-w-[2100px]'}`}>
            <colgroup>
              <col style={{ width: activeTab === 'pending' ? 190 : 110 }} />
              <col style={{ width: 135 }} />
              {activeTab === 'pending' && <col style={{ width: 210 }} />}
              <col style={{ width: 150 }} />
              <col style={{ width: 120 }} />
              <col />
              <col style={{ width: 300 }} />
              <col style={{ width: 160 }} />
              {activeTab === 'pending' ? (
                <col style={{ width: 220 }} />
              ) : (
                <>
                  <col style={{ width: 200 }} />
                  <col style={{ width: 140 }} />
                  <col style={{ width: 240 }} />
                  <col style={{ width: 210 }} />
                </>
              )}
            </colgroup>
            <thead className="sticky top-0 bg-slate-50/90 z-20 shadow-xs border-b border-slate-200/70">
              <tr>
                {/* Sticky Left Action Column */}
                <th className="sticky left-0 bg-slate-50/95 z-30 border-r border-slate-200/70 px-3 py-3 text-center font-semibold text-slate-600 uppercase tracking-wider text-[11px] whitespace-nowrap">
                  Action
                </th>
                <th className="px-3.5 py-3 font-semibold text-slate-600 uppercase tracking-wider text-[11px] whitespace-nowrap">
                  Request No.
                </th>
                {activeTab === 'pending' && <th className="px-3.5 py-3 font-semibold text-slate-600 uppercase tracking-wider text-[11px] whitespace-nowrap">Planned Date</th>}
                <th className="px-3.5 py-3 font-semibold text-slate-600 uppercase tracking-wider text-[11px] whitespace-nowrap">
                  Requester
                </th>
                <th className="px-3.5 py-3 font-semibold text-slate-600 uppercase tracking-wider text-[11px] whitespace-nowrap">
                  Company
                </th>
                <th className="px-3.5 py-3 font-semibold text-slate-600 uppercase tracking-wider text-[11px] whitespace-nowrap">
                  System Name
                </th>
                <th className="px-3.5 py-3 font-semibold text-slate-600 uppercase tracking-wider text-[11px] whitespace-nowrap">
                  Business Purpose &amp; Justification
                </th>
                <th className="px-3.5 py-3 font-semibold text-slate-600 uppercase tracking-wider text-[11px] whitespace-nowrap text-center">
                  Copy of Workflow
                </th>
                {activeTab === 'pending' ? (
                  <>
                    <th className="px-3.5 py-3 font-semibold text-slate-600 uppercase tracking-wider text-[11px] whitespace-nowrap">
                      Development Completed At
                    </th>
                  </>
                ) : (
                  <>
                    <th className="px-3.5 py-3 font-semibold text-slate-600 uppercase tracking-wider text-[11px] whitespace-nowrap">
                      Assigned Developer
                    </th>
                    <th className="px-3.5 py-3 font-semibold text-slate-600 uppercase tracking-wider text-[11px] whitespace-nowrap">
                      Target Date
                    </th>
                    <th className="px-3.5 py-3 font-semibold text-slate-600 uppercase tracking-wider text-[11px] whitespace-nowrap">
                      Introduction Remarks
                    </th>
                    <th className="px-3.5 py-3 font-semibold text-slate-600 uppercase tracking-wider text-[11px] whitespace-nowrap">
                      Introduced By & Time
                    </th>
                  </>
                )}
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 text-xs text-slate-600">
              {paginatedList.length === 0 ? (
                <tr>
                  <td colSpan={activeTab === 'pending' ? 9 : 11} className="py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center gap-2">
                      <Handshake className="w-8 h-8 text-slate-300" />
                      <span className="font-semibold text-slate-700">
                        {activeTab === 'pending' ? 'No requests pending introduction' : 'No completed introductions yet'}
                      </span>
                      <span className="text-[11px]">
                        {activeTab === 'pending'
                          ? 'Systems completed in Create System will automatically queue here.'
                          : 'Completed introductions will be archived here.'}
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedList.map((req) => (
                  <tr key={req.id} className="group hover:bg-indigo-50/20 transition-colors [&>td]:align-middle">
                    {/* Sticky Action Column */}
                    <td className="sticky left-0 bg-white group-hover:bg-slate-50/90 z-10 border-r border-slate-100 px-3 py-2 text-center shadow-xs whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {activeTab === 'pending' && canApprove && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedRequest(req);
                              setIsModalOpen(true);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs shadow-indigo-300/40 hover:shadow-sm hover:-translate-y-0.5 transition-all cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            <span>Introduce</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onViewDetails(req)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-xl bg-white border border-slate-200/80 text-slate-600 hover:bg-slate-50 hover:text-slate-900 shadow-2xs hover:-translate-y-0.5 transition-all cursor-pointer"
                        >
                          <Eye className="w-3 h-3 text-slate-400" />
                          <span>Details</span>
                        </button>
                      </div>
                    </td>

                    <td className="px-3.5 py-2.5 font-mono font-bold text-indigo-600 whitespace-nowrap">
                      {req.requestNo}
                    </td>
                    {activeTab === 'pending' && <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-700">{formatDisplayDateTime(req.plannedIntroduceDate)}</td>}

                    <td className="px-3.5 py-2.5 font-medium text-slate-700 whitespace-nowrap">
                      {req.requester || req.createdBy || '—'}
                    </td>

                    <td className="px-3.5 py-2.5 font-semibold text-slate-800 whitespace-nowrap">
                      {req.companyName}
                    </td>

                    <td className="px-3.5 py-2.5 max-w-xs truncate font-medium text-slate-800" title={req.systemName || req.systemRequirements}>
                      {req.systemName || req.systemRequirements}
                    </td>

                    <td className="px-3.5 py-2.5 whitespace-pre-wrap break-words leading-relaxed text-slate-700" title={req.businessPurpose || ''}>
                      {req.businessPurpose || '—'}
                    </td>

                    <ImageAttachmentCell
                      attachments={req.attachments}
                      onViewDetails={() => onViewDetails(req)}
                    />

                    {activeTab === 'pending' ? (
                      <>
                        <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-500">
                          {formatDisplayDateTime(req.developmentCompletedAt || req.createdAt)}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-700">
                          {req.assignedDeveloper}
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                          <div className="flex flex-col gap-0.5">
                            <span className="font-medium text-slate-700">{formatDisplayDate(req.targetCompletionDate)}</span>
                            <StatusBadge type="due" targetDate={req.targetCompletionDate} />
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 max-w-xs truncate text-slate-700" title={req.systemIntroduction?.remarks}>
                          {req.systemIntroduction?.remarks}
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-500">
                          <div>{req.systemIntroduction?.completedBy}</div>
                          <span className="text-[10px] text-slate-400">{formatDisplayDateTime(req.systemIntroduction?.completedAt)}</span>
                        </td>
                      </>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={currentPage}
          pageSize={pageSize}
          totalItems={filteredActiveList.length}
          onPageChange={setCurrentPage}
          onPageSizeChange={(newSize) => {
            setPageSize(newSize);
            setCurrentPage(1);
          }}
        />
      </div>

      {selectedRequest && (
        <IntroduceActionModal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setSelectedRequest(null);
          }}
          request={selectedRequest}
          onSubmit={onCompleteIntroduction}
        />
      )}
    </div>
  );
}
