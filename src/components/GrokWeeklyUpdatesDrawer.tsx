import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Bot,
  RefreshCw,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ArrowRight,
  Link2,
  Copy,
  Check,
  FileText,
  Wrench,
  Sparkles,
  ExternalLink
} from 'lucide-react';
import { getGrokWeeklyUpdates, GrokWeeklyUpdate } from '../services/dataService';

interface GrokWeeklyUpdatesDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  theme: 'dark' | 'white';
  initialOwnerFilter?: string;
}

export default function GrokWeeklyUpdatesDrawer({
  isOpen,
  onClose,
  theme,
  initialOwnerFilter = 'all'
}: GrokWeeklyUpdatesDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tableMissing, setTableMissing] = useState(false);
  const [availableWeeks, setAvailableWeeks] = useState<string[]>([]);
  const [selectedWeek, setSelectedWeek] = useState<string>('latest');
  const [selectedOwner, setSelectedOwner] = useState<string>(initialOwnerFilter);
  const [searchTerm, setSearchTerm] = useState('');
  const [updates, setUpdates] = useState<GrokWeeklyUpdate[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedBacklinks, setExpandedBacklinks] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setSelectedOwner(initialOwnerFilter || 'all');
  }, [initialOwnerFilter]);

  const fetchUpdates = async (weekOverride?: string) => {
    setLoading(true);
    setError(null);
    try {
      const targetWeek = weekOverride ?? selectedWeek;
      const apiWeek = targetWeek === 'latest' || targetWeek === 'all' ? undefined : targetWeek;
      const res = await getGrokWeeklyUpdates(apiWeek);
      if (!res.success) {
        setError(res.error || 'Failed to load weekly bot updates');
        return;
      }
      setTableMissing(!!res.tableMissing);
      setAvailableWeeks(res.availableWeeks || []);
      const latestWeek = res.availableWeeks?.[0];
      if (targetWeek === 'latest' && latestWeek) {
        setSelectedWeek(latestWeek);
        setUpdates((res.updates || []).filter(u => u.week_start_date === latestWeek));
      } else {
        setUpdates(res.updates || []);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load updates');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchUpdates();
    }
  }, [isOpen]);

  const handleWeekChange = (newWeek: string) => {
    setSelectedWeek(newWeek);
    fetchUpdates(newWeek);
  };

  const ownerOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of updates) {
      if (u.project_owner_code && u.project_owner_code !== '-') {
        map.set(u.project_owner_code, u.project_owner_name || u.project_owner_code);
      }
    }
    return Array.from(map.entries()).map(([code, name]) => ({ code, name }));
  }, [updates]);

  const filteredUpdates = useMemo(() => {
    return updates.filter(u => {
      if (selectedOwner !== 'all') {
        const target = selectedOwner.toLowerCase();
        const codeMatch = (u.project_owner_code || '').toLowerCase() === target;
        const nameMatch = (u.project_owner_name || '').toLowerCase() === target;
        if (!codeMatch && !nameMatch) return false;
      }
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        return (
          (u.client_name || '').toLowerCase().includes(q) ||
          (u.short_code || '').toLowerCase().includes(q) ||
          (u.summary || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [updates, selectedOwner, searchTerm]);

  const totals = useMemo(() => {
    return filteredUpdates.reduce(
      (acc, u) => ({
        clients: acc.clients + 1,
        backlinks: acc.backlinks + (u.backlinks_built || 0),
        blogs: acc.blogs + (u.blogs_published || 0),
        pages: acc.pages + (u.pages_optimized || 0),
        blockers: acc.blockers + (u.blockers?.length || 0)
      }),
      { clients: 0, backlinks: 0, blogs: 0, pages: 0, blockers: 0 }
    );
  }, [filteredUpdates]);

  const formatClientForCopy = (u: GrokWeeklyUpdate) => {
    const lines: string[] = [
      `${u.client_name} (${u.short_code}) — Week of ${u.week_start_date}`,
      u.summary ? `Summary: ${u.summary}` : '',
      `Deliverables: Backlinks: ${u.backlinks_built || 0} | Blogs: ${u.blogs_published || 0} | Pages Optimized: ${u.pages_optimized || 0} | Tech Fixes: ${u.tech_fixes || 0}`
    ].filter(Boolean);

    if (u.completed_tasks?.length) {
      lines.push('Completed:\n' + u.completed_tasks.map(t => `  - ${t}`).join('\n'));
    }
    if (u.in_progress?.length) {
      lines.push('In Progress:\n' + u.in_progress.map(t => `  - ${t}`).join('\n'));
    }
    if (u.blockers?.length) {
      lines.push('Blockers:\n' + u.blockers.map(t => `  - ${t}`).join('\n'));
    }
    if (u.next_actions?.length) {
      lines.push('Next Actions:\n' + u.next_actions.map(t => `  - ${t}`).join('\n'));
    }
    return lines.join('\n');
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  if (!isOpen) return null;

  const isLight = theme === 'white';

  return (
    <div className="fixed inset-0 z-[100] flex justify-end bg-black/60 backdrop-blur-sm">
      <div
        className={`w-full max-w-4xl h-full flex flex-col shadow-2xl border-l overflow-hidden ${
          isLight
            ? 'bg-white border-zinc-200 text-zinc-900'
            : 'bg-[#071821] border-[#133341] text-zinc-100'
        }`}
      >
        {/* Header */}
        <div
          className={`px-6 py-4 border-b flex items-center justify-between gap-4 ${
            isLight ? 'border-zinc-200 bg-zinc-50' : 'border-[#133341] bg-[#0a222d]'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-500/15 border border-violet-500/30 flex items-center justify-center text-violet-400">
              <Bot size={20} />
            </div>
            <div>
              <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
                Grok Bot Weekly Updates
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-400 border border-violet-500/30">
                  Weekly Sync
                </span>
              </h2>
              <p className={`text-xs ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                Auto-fills Weekly Data deliverables &amp; summaries (manual edits always supported)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {filteredUpdates.length > 0 && (
              <button
                onClick={() =>
                  handleCopy(
                    'all',
                    filteredUpdates.map(formatClientForCopy).join('\n\n---\n\n')
                  )
                }
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                  isLight
                    ? 'bg-white border-zinc-300 hover:bg-zinc-100 text-zinc-700'
                    : 'bg-[#0d2b38] border-[#1c4456] hover:bg-[#133a4a] text-zinc-200'
                }`}
              >
                {copiedId === 'all' ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                {copiedId === 'all' ? 'Copied All!' : 'Copy All'}
              </button>
            )}
            <button
              onClick={() => fetchUpdates()}
              disabled={loading}
              className={`p-2 rounded-lg border transition-colors ${
                isLight
                  ? 'bg-white border-zinc-300 hover:bg-zinc-100 text-zinc-600'
                  : 'bg-[#0d2b38] border-[#1c4456] hover:bg-[#133a4a] text-zinc-300'
              }`}
              title="Refresh updates"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              onClick={onClose}
              className={`p-2 rounded-lg transition-colors ${
                isLight ? 'hover:bg-zinc-200 text-zinc-600' : 'hover:bg-white/10 text-zinc-400'
              }`}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Filters & Totals Bar */}
        <div
          className={`px-6 py-3 border-b space-y-3 ${
            isLight ? 'border-zinc-200 bg-white' : 'border-[#133341] bg-[#081d27]'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedWeek}
              onChange={(e) => handleWeekChange(e.target.value)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border outline-none ${
                isLight
                  ? 'bg-zinc-50 border-zinc-300 text-zinc-800'
                  : 'bg-[#0d2b38] border-[#1c4456] text-zinc-100'
              }`}
            >
              <option value="all">All Weeks</option>
              {availableWeeks.map(w => (
                <option key={w} value={w}>
                  Week of {w}
                </option>
              ))}
            </select>

            <select
              value={selectedOwner}
              onChange={(e) => setSelectedOwner(e.target.value)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border outline-none ${
                isLight
                  ? 'bg-zinc-50 border-zinc-300 text-zinc-800'
                  : 'bg-[#0d2b38] border-[#1c4456] text-zinc-100'
              }`}
            >
              <option value="all">All PMs</option>
              {ownerOptions.map(o => (
                <option key={o.code} value={o.code}>
                  {o.name} ({o.code})
                </option>
              ))}
            </select>

            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search client or summary..."
              className={`flex-1 min-w-[180px] px-3 py-1.5 rounded-lg text-xs border outline-none ${
                isLight
                  ? 'bg-zinc-50 border-zinc-300 text-zinc-800 placeholder:text-zinc-400'
                  : 'bg-[#0d2b38] border-[#1c4456] text-zinc-100 placeholder:text-zinc-500'
              }`}
            />
          </div>

          <div className="grid grid-cols-5 gap-2">
            {[
              { label: 'Clients', value: totals.clients, color: 'text-sky-400' },
              { label: 'Backlinks', value: totals.backlinks, color: 'text-violet-400' },
              { label: 'Blogs', value: totals.blogs, color: 'text-emerald-400' },
              { label: 'Pages Opt.', value: totals.pages, color: 'text-cyan-400' },
              { label: 'Blockers', value: totals.blockers, color: totals.blockers > 0 ? 'text-amber-400' : 'text-zinc-400' }
            ].map(stat => (
              <div
                key={stat.label}
                className={`rounded-lg px-3 py-2 border text-center ${
                  isLight ? 'bg-zinc-50 border-zinc-200' : 'bg-[#0c2530] border-[#163847]'
                }`}
              >
                <div className={`text-base font-bold font-mono ${stat.color}`}>{stat.value}</div>
                <div className={`text-[10px] uppercase tracking-wider ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                  {stat.label}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Content List */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {error && (
            <div className="p-4 rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 text-xs">
              {error}
            </div>
          )}

          {tableMissing && (
            <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400 text-xs space-y-1">
              <div className="font-bold">Setup Required: Run SQL Migration</div>
              <p>
                Run <code className="font-mono">setup_grok_weekly_updates.sql</code> in Supabase SQL Editor to enable structured weekly bot updates storage.
              </p>
            </div>
          )}

          {loading ? (
            <div className="py-16 text-center text-sm text-zinc-400 flex flex-col items-center gap-2">
              <RefreshCw size={22} className="animate-spin text-violet-400" />
              <span>Loading Grok Bot weekly updates...</span>
            </div>
          ) : filteredUpdates.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <Bot size={36} className="mx-auto text-zinc-500 opacity-50" />
              <div className="text-sm font-semibold text-zinc-400">No weekly bot updates yet for this filter</div>
              <p className="text-xs text-zinc-500 max-w-md mx-auto">
                Grok Bot posts weekly client updates (scheduled before Thursday 10:00 AM) to{' '}
                <code className="font-mono text-violet-400">/api/grok/weekly-update</code>.
              </p>
            </div>
          ) : (
            filteredUpdates.map(u => {
              const showBacklinks = !!expandedBacklinks[u.id];
              return (
                <div
                  key={u.id}
                  className={`rounded-xl border p-4 space-y-3 ${
                    isLight
                      ? 'bg-white border-zinc-200 shadow-sm'
                      : 'bg-[#0b232e] border-[#173b4b]'
                  }`}
                >
                  {/* Card Header */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm">{u.client_name}</span>
                        <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400 border border-sky-500/30">
                          {u.short_code}
                        </span>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-zinc-500/15 text-zinc-400">
                          PM: {u.project_owner_name} ({u.project_owner_code})
                        </span>
                        <span className="text-[10px] text-zinc-500 font-mono">
                          Week: {u.week_start_date}
                        </span>
                      </div>
                    </div>

                    <button
                      onClick={() => handleCopy(u.id, formatClientForCopy(u))}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 border transition-colors ${
                        isLight
                          ? 'bg-zinc-50 border-zinc-200 hover:bg-zinc-100 text-zinc-600'
                          : 'bg-[#0f2f3d] border-[#1c475a] hover:bg-[#153e50] text-zinc-300'
                      }`}
                    >
                      {copiedId === u.id ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                      {copiedId === u.id ? 'Copied' : 'Copy'}
                    </button>
                  </div>

                  {/* Deliverable Badges */}
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-500/15 text-violet-400 border border-violet-500/30 font-mono font-semibold">
                      <Link2 size={12} /> Backlinks: {u.backlinks_built || 0}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-mono font-semibold">
                      <FileText size={12} /> Blogs: {u.blogs_published || 0}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 font-mono font-semibold">
                      <Sparkles size={12} /> Pages Opt: {u.pages_optimized || 0}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/30 font-mono font-semibold">
                      <Wrench size={12} /> Tech Fixes: {u.tech_fixes || 0}
                    </span>

                    {u.backlinks_details && u.backlinks_details.length > 0 && (
                      <button
                        onClick={() =>
                          setExpandedBacklinks(prev => ({ ...prev, [u.id]: !prev[u.id] }))
                        }
                        className="text-[11px] text-violet-400 hover:underline ml-auto font-medium"
                      >
                        {showBacklinks ? 'Hide Backlink Links' : `View ${u.backlinks_details.length} Backlink(s)`}
                      </button>
                    )}
                  </div>

                  {/* Backlinks Detail List */}
                  {showBacklinks && u.backlinks_details && u.backlinks_details.length > 0 && (
                    <div
                      className={`rounded-lg p-2.5 border space-y-1.5 text-xs ${
                        isLight ? 'bg-violet-50/60 border-violet-200' : 'bg-violet-950/25 border-violet-500/20'
                      }`}
                    >
                      {u.backlinks_details.map((b, idx) => (
                        <div key={idx} className="flex items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-2 min-w-0">
                            {b.type && (
                              <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 font-semibold shrink-0">
                                {b.type}
                              </span>
                            )}
                            {b.url ? (
                              <a
                                href={b.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-sky-400 hover:underline truncate flex items-center gap-1"
                              >
                                <span className="truncate">{b.url}</span>
                                <ExternalLink size={10} className="shrink-0" />
                              </a>
                            ) : (
                              <span className="text-zinc-400">{b.anchor || 'Backlink'}</span>
                            )}
                          </div>
                          {b.dr !== undefined && b.dr !== '' && (
                            <span className="font-mono font-bold text-emerald-400 shrink-0">DR {b.dr}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Summary */}
                  {u.summary && (
                    <p className={`text-xs leading-relaxed ${isLight ? 'text-zinc-700' : 'text-zinc-300'}`}>
                      {u.summary}
                    </p>
                  )}

                  {/* Task Columns */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    {u.completed_tasks && u.completed_tasks.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[11px] font-bold text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 size={12} /> Completed ({u.completed_tasks.length})
                        </div>
                        <ul className="space-y-1 pl-4 list-disc text-xs text-zinc-400">
                          {u.completed_tasks.map((t, i) => (
                            <li key={i} className={isLight ? 'text-zinc-700' : 'text-zinc-300'}>{t}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {u.in_progress && u.in_progress.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[11px] font-bold text-sky-400 flex items-center gap-1">
                          <Clock size={12} /> In Progress ({u.in_progress.length})
                        </div>
                        <ul className="space-y-1 pl-4 list-disc text-xs text-zinc-400">
                          {u.in_progress.map((t, i) => (
                            <li key={i} className={isLight ? 'text-zinc-700' : 'text-zinc-300'}>{t}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {u.blockers && u.blockers.length > 0 && (
                      <div className="space-y-1 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25">
                        <div className="text-[11px] font-bold text-amber-400 flex items-center gap-1">
                          <AlertTriangle size={12} /> Blockers ({u.blockers.length})
                        </div>
                        <ul className="space-y-1 pl-4 list-disc text-xs">
                          {u.blockers.map((t, i) => (
                            <li key={i} className={isLight ? 'text-amber-900' : 'text-amber-200'}>{t}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {u.next_actions && u.next_actions.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[11px] font-bold text-violet-400 flex items-center gap-1">
                          <ArrowRight size={12} /> Next Actions ({u.next_actions.length})
                        </div>
                        <ul className="space-y-1 pl-4 list-disc text-xs text-zinc-400">
                          {u.next_actions.map((t, i) => (
                            <li key={i} className={isLight ? 'text-zinc-700' : 'text-zinc-300'}>{t}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
