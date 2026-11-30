import { useState, useEffect, useMemo } from 'react';
import React from 'react';
import { 
  Key, 
  TrendingUp, 
  TrendingDown, 
  Minus, 
  ArrowUpRight, 
  ArrowDownRight,
  Filter,
  Download,
  Plus,
  Trash2,
  Edit2,
  ExternalLink,
  XCircle,
  Search,
  ArrowUp,
  ArrowDown,
  Settings,
  Target,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { DateRange, DatePreset, getDatePresetRange, getPreviousPeriod, calculatePositionComparison, calculateMetricComparison } from '../lib/seoUtils';
import { getClients, Client, Keyword, KeywordHistory, getKeywords, getKeywordHistory, addKeyword, deleteKeyword, getInsights, updateKeyword } from '../services/dataService';
import DateRangeSelector from '../components/DateRangeSelector';
import ClientSelector from '../components/ClientSelector';
import Tooltip from '../components/Tooltip';
import NextActionModal from '../components/NextActionModal';
import { supabase } from '../lib/supabase';
import { useTheme } from '../contexts/ThemeContext';

export default function KeywordDashboard() {
  const { theme } = useTheme();
  const [clients, setClients] = useState<Client[]>([]);
  const [selectedClient, setSelectedClient] = useState<string>('');
  const [range, setRange] = useState<DateRange>(getDatePresetRange('rolling_7d'));
  const [preset, setPreset] = useState<DatePreset>('rolling_7d');
  const [keywords, setKeywords] = useState<Keyword[]>([]);
  const [history, setHistory] = useState<KeywordHistory[]>([]);
  const [prevHistory, setPrevHistory] = useState<KeywordHistory[]>([]);
  const [gscData, setGscData] = useState<any>(null);
  const [ahrefsMetrics, setAhrefsMetrics] = useState<Record<string, { volume: number; difficulty?: number; cpc?: number }>>({});
  const [syncingAhrefs, setSyncingAhrefs] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [bulkInput, setBulkInput] = useState('');
  const [clientSearch, setClientSearch] = useState('');
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>({ key: 'query', direction: 'asc' });
  const [addingActionFor, setAddingActionFor] = useState<Client | null>(null);
  const [isLiveSyncing, setIsLiveSyncing] = useState(false);
  const [editingKeyword, setEditingKeyword] = useState<Keyword | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [editQuery, setEditQuery] = useState('');
  const [editUrl, setEditUrl] = useState('');

  const handleEditSave = async () => {
    if (!selectedClient || !editingKeyword) return;
    try {
      await updateKeyword(selectedClient, editingKeyword.id, {
        query: editQuery,
        landing_page_url: editUrl
      });
      setEditingKeyword(null);
      fetchData();
    } catch (error) {
      console.error("Failed to update keyword:", error);
    }
  };

  useEffect(() => {
    getClients().then(data => {
      setClients(data);
      if (data.length > 0) setSelectedClient(data[0].id);
    });
  }, []);

  const filteredClients = useMemo(() => {
    if (!clientSearch) return clients;
    const search = clientSearch.toLowerCase();
    return clients.filter(c => 
      c.name.toLowerCase().includes(search) || 
      (c.short_code && c.short_code.toLowerCase().includes(search))
    );
  }, [clients, clientSearch]);

  const fetchData = async (forceLive = false) => {
    if (!selectedClient) return;

    setAhrefsMetrics({});
    const cacheKey = `gsc_insights_v2_${selectedClient}_${range.startDate}_${range.endDate}`;

    // 1. Check browser Session Storage cache first (if not a manual forced live refresh)
    if (!forceLive) {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          setLoading(true);
          const k = await getKeywords(selectedClient);
          setKeywords(k);
          setGscData(parsed);
          setHistory([]);
          setPrevHistory([]);
          // Still fetch stored Ahrefs KD and Search Volume metrics
          fetch(`/api/keywords/metrics?clientId=${selectedClient}`)
            .then(r => r.json())
            .then(d => {
              if (d.metrics) setAhrefsMetrics(d.metrics);
            })
            .catch(() => {})
            .finally(() => setLoading(false));
          return;
        } catch (e) {
          console.error("Failed to parse cached GSC insights:", e);
        }
      }
    }

    if (forceLive) setIsLiveSyncing(true);
    setLoading(true);
    setError(null);
    try {
      // 1. Fetch internal keywords and history first (guaranteed to succeed even if Google Search Console OAuth token is expired)
      const [k, h, ph] = await Promise.all([
        getKeywords(selectedClient),
        getKeywordHistory(selectedClient, range),
        getKeywordHistory(selectedClient, getPreviousPeriod(range))
      ]);
      setKeywords(k);
      setHistory(h);
      setPrevHistory(ph);

      // 2. Fetch GSC Insights separately so a Google OAuth token issue won't block keywords from displaying
      let gsc: any = null;
      try {
        gsc = await getInsights(selectedClient, range);
        setGscData(gsc);
        if (gsc) {
          sessionStorage.setItem(cacheKey, JSON.stringify(gsc));
        }
      } catch (gscErr: any) {
        console.warn("GSC Insights sync warning (Google token/API):", gscErr);
        // Show soft warning without breaking keywords table
        if (forceLive) {
          setError(gscErr.message || 'Search Console token expired. Please re-authenticate in Google Settings.');
        }
      }

      // 3. Fetch cached Ahrefs metrics for keywords
      fetch(`/api/keywords/metrics?clientId=${selectedClient}`)
        .then(r => r.json())
        .then(d => {
          if (d.metrics) setAhrefsMetrics(d.metrics);
        })
        .catch(() => {});

      if (forceLive && gsc) {
        setSuccessMsg('Satellite keyword metrics successfully synced from Search Console!');
        setTimeout(() => setSuccessMsg(null), 5000);
      }
    } catch (err: any) {
      console.error("Failed to fetch keyword intelligence:", err);
      setError(err.message || 'Failed to load keywords.');
    } finally {
      setLoading(false);
      setIsLiveSyncing(false);
    }
  };

  const handleAhrefsSync = async () => {
    if (!selectedClient || keywords.length === 0) return;
    setSyncingAhrefs(true);
    try {
      const res = await fetch('/api/keywords/ahrefs-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: selectedClient,
          queries: keywords.map(k => k.query)
        })
      });
      const data = await res.json();
      if (data.metrics) {
        setAhrefsMetrics(data.metrics);
        setSuccessMsg(`Successfully synced search volumes for ${data.count || keywords.length} keywords!`);
        setTimeout(() => setSuccessMsg(null), 5000);
      }
    } catch (e: any) {
      setError('Ahrefs volume sync failed: ' + e.message);
    } finally {
      setSyncingAhrefs(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [selectedClient, range]);

  const keywordMetrics = useMemo(() => {
    let result = keywords.map(kw => {
      const h = history.filter(item => item.keyword_id === kw.id);
      const ph = prevHistory.filter(item => item.keyword_id === kw.id);

      const avg = (items: KeywordHistory[], key: keyof KeywordHistory) => {
        if (items.length === 0) return null;
        return items.reduce((acc, curr) => acc + (Number(curr[key]) || 0), 0) / items.length;
      };

      const currPos = avg(h, 'position');
      const prevPos = avg(ph, 'position');

      // Match with Live GSC Data (handles both query string and keys[0] array)
      const cleanKw = kw.query.toLowerCase().trim();
      const gscMatch = gscData?.queries?.find((q: any) => {
        const qName = (q.keys?.[0] || q.query || '').toLowerCase().trim();
        return qName === cleanKw;
      });
      const prevGscMatch = gscData?.prevQueries?.find((q: any) => {
        const qName = (q.keys?.[0] || q.query || '').toLowerCase().trim();
        return qName === cleanKw;
      });

      const resolvedCurrentPos = currPos || gscMatch?.position || null;
      const resolvedPreviousPos = prevPos || prevGscMatch?.position || null;
      const comp = calculatePositionComparison(resolvedCurrentPos || 0, resolvedPreviousPos);

      const cleanQuery = kw.query.toLowerCase().trim();
      const ahrefsInfo = ahrefsMetrics[cleanQuery] || null;

      return {
        ...kw,
        currentPos: resolvedCurrentPos,
        previousPos: resolvedPreviousPos,
        status: comp.status,
        diff: comp.difference,
        gscClicks: gscMatch?.clicks || 0,
        gscImpressions: gscMatch?.impressions || 0,
        gscPosition: gscMatch?.position || 0,
        prevGscClicks: prevGscMatch?.clicks || 0,
        prevGscPosition: prevGscMatch?.position || 0,
        volume: ahrefsInfo?.volume || 0,
        difficulty: ahrefsInfo?.difficulty || null,
        cpc: ahrefsInfo?.cpc || null
      };
    });

    if (sortConfig) {
      result.sort((a, b) => {
        let aValue: any, bValue: any;
        switch (sortConfig.key) {
          case 'query':
            aValue = a.query.toLowerCase();
            bValue = b.query.toLowerCase();
            break;
          case 'currentPos':
            aValue = a.currentPos || 999;
            bValue = b.currentPos || 999;
            break;
          case 'previousPos':
            aValue = a.previousPos || 999;
            bValue = b.previousPos || 999;
            break;
          case 'diff':
            aValue = Math.abs(a.diff || 0);
            bValue = Math.abs(b.diff || 0);
            break;
          case 'gscClicks':
            aValue = a.gscClicks;
            bValue = b.gscClicks;
            break;
          case 'gscPos':
            aValue = a.gscPosition || 999;
            bValue = b.gscPosition || 999;
            break;
          default:
            return 0;
        }

        if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }

    return result;
  }, [keywords, history, prevHistory, gscData, ahrefsMetrics, sortConfig]);

  const handleSort = (key: string) => {
    setSortConfig(current => ({
      key,
      direction: current?.key === key && current.direction === 'asc' ? 'desc' : 'asc'
    }));
  };

  const summary = useMemo(() => {
    const total = keywordMetrics.length;
    const improved = keywordMetrics.filter(m => m.status === 'improvement').length;
    const declined = keywordMetrics.filter(m => m.status === 'decline').length;
    const top3 = keywordMetrics.filter(m => (m.currentPos || 100) <= 3).length;
    const top10 = keywordMetrics.filter(m => (m.currentPos || 100) <= 10).length;
    const avgPos = keywordMetrics.reduce((acc, curr) => acc + (curr.currentPos || 0), 0) / (total || 1);

    return { total, improved, declined, top3, top10, avgPos };
  }, [keywordMetrics]);

  const handleBulkAdd = async () => {
    const lines = bulkInput.split('\n').filter(l => l.trim());
    for (const line of lines) {
      const [query, url, priority] = line.split(',').map(s => s.trim());
      await addKeyword(selectedClient, {
        query,
        landing_page_url: url || '',
        priority: priority || 'Medium',
        created_at: new Date().toISOString()
      });
    }
    setBulkInput('');
    setShowAddModal(false);
    fetchData();
  };

  return (
    <div className="space-y-8 pb-12">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-50">
        <div>
          <h2 className={`text-2xl font-medium font-heading  tracking-tighter italic ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>Keyword Intelligence</h2>
          <p className={`text-sm font-medium   mt-1 ${theme === 'white' ? 'text-[#607a80]' : 'text-zinc-500'}`}>Track ranking signals and trajectory</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <ClientSelector 
            clients={clients} 
            selectedId={selectedClient} 
            onSelect={setSelectedClient} 
          />
          <DateRangeSelector 
            currentRange={range} 
            currentPreset={preset} 
            onRangeChange={(r, p) => { setRange(r); setPreset(p); }} 
          />
          <button
            onClick={() => {
              const client = clients.find(c => c.id === selectedClient);
              if (client) setAddingActionFor(client);
            }}
            className={`flex items-center gap-2 px-6 py-2.5 rounded-2xl font-medium text-sm   transition-all shadow-xl active:scale-95 ${
              theme === 'white' ? 'bg-[#76c9be] text-white shadow-[#76c9be]/20 hover:bg-[#5bb8ad]' : 'bg-emerald-600 text-white shadow-emerald-600/20 hover:bg-emerald-500'
            }`}
          >
            <Target size={18} />
            Next Action
          </button>
          <button 
            onClick={() => setShowAddModal(true)}
            className={`flex items-center gap-2 px-6 py-2.5 rounded-2xl font-medium text-sm   transition-all shadow-xl active:scale-95 ${
              theme === 'white' ? 'bg-[#f47b20] text-white shadow-[#f47b20]/20 hover:bg-[#f47b20]/90' : 'bg-blue-600 text-white shadow-blue-600/20 hover:bg-blue-500'
            }`}
          >
            <Plus size={18} />
            Bulk Inject
          </button>
          <button 
            onClick={() => fetchData(true)}
            className={`flex items-center gap-2 px-6 py-2.5 rounded-2xl font-medium text-sm transition-all shadow-xl active:scale-95 ${
              theme === 'white' ? 'bg-zinc-800 text-white shadow-zinc-800/20 hover:bg-zinc-700' : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            <Search size={14} className={isLiveSyncing ? 'animate-spin' : ''} />
            Live Sync
          </button>
          <button 
            onClick={handleAhrefsSync}
            disabled={syncingAhrefs || keywords.length === 0}
            title="One-time sync search volume and keyword difficulty from Ahrefs API"
            className="flex items-center gap-2 px-6 py-2.5 rounded-2xl font-medium text-sm transition-all shadow-xl active:scale-95 bg-gradient-to-r from-amber-600 to-orange-500 hover:brightness-110 text-white shadow-orange-500/20 disabled:opacity-50"
          >
            <TrendingUp size={14} className={syncingAhrefs ? 'animate-spin' : ''} />
            {syncingAhrefs ? 'Fetching Volume...' : 'Ahrefs Volume'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {[
          { label: 'Total Tracked', value: summary.total },
          { label: 'Trajectory ↑', value: summary.improved, color: theme === 'white' ? 'text-[#76c9be]' : 'text-emerald-500' },
          { label: 'Trajectory ↓', value: summary.declined, color: theme === 'white' ? 'text-[#e24b4a]' : 'text-rose-500' },
          { label: 'Tier 1 (T3)', value: summary.top3 },
          { label: 'Tier 2 (T10)', value: summary.top10 },
          { label: 'Global Avg', value: summary.avgPos.toFixed(1) },
        ].map((stat, i) => (
          <div key={i} className={`p-5 rounded-3xl border shadow-2xl backdrop-blur-xl transition-all ${
            theme === 'white' ? 'bg-white border-[#163f4d]/10 hover:border-[#76c9be]/30' : 'bg-zinc-900/50 border-white/5 hover:border-white/10'
          }`}>
            <p className={`text-sm font-medium   leading-none mb-3 ${theme === 'white' ? 'text-[#082a36]' : 'text-zinc-500'}`}>{stat.label}</p>
            <p className={`text-2xl font-medium font-heading italic tracking-tighter ${stat.color || (theme === 'white' ? 'text-[#082a36]' : 'text-white')}`}>{stat.value}</p>
          </div>
        ))}
      </div>

      <div className={`rounded-[20px] border shadow-2xl backdrop-blur-xl overflow-hidden ${
        theme === 'white' ? 'bg-white border-[#163f4d]/10' : 'bg-zinc-900/50 border-white/5'
      }`}>
        <div className="overflow-x-auto overflow-y-visible">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className={`border-b text-sm font-medium   ${
                theme === 'white' ? 'bg-[#082a36] border-[#163f4d]/20 text-white' : 'bg-zinc-950/50 border-white/5 text-zinc-500'
              }`}>
                <th className="px-8 py-2 cursor-pointer hover:text-blue-500 transition-colors rounded-tl-[20px]" onClick={() => handleSort('query')}>
                  <div className="flex items-center gap-2">
                    <Tooltip content="The primary search query being monitored for visibility shifts.">
                      Strategic Keyword
                    </Tooltip>
                    {sortConfig?.key === 'query' && (sortConfig.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </div>
                </th>
                <th className="px-5 py-2 text-center">
                  <Tooltip content="Monthly organic search volume (Ahrefs API)">
                    Search Vol
                  </Tooltip>
                </th>
                <th className="px-5 py-2 text-center">
                  <Tooltip content="Keyword Difficulty KD (0-100)">
                    KD
                  </Tooltip>
                </th>
                <th className="px-6 py-2 cursor-pointer hover:text-blue-500 transition-colors" onClick={() => handleSort('gscClicks')}>
                  <div className="flex items-center gap-2 justify-center">
                    <Tooltip content="Live Clicks from Search Console for this keyword">
                      Live Clicks
                    </Tooltip>
                    {sortConfig?.key === 'gscClicks' && (sortConfig.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </div>
                </th>
                <th className="px-6 py-2 cursor-pointer hover:text-blue-500 transition-colors" onClick={() => handleSort('gscPos')}>
                  <div className="flex items-center gap-2 justify-center">
                    <Tooltip content="Live Position from Search Console for this keyword">
                      GSC Pos
                    </Tooltip>
                    {sortConfig?.key === 'gscPos' && (sortConfig.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </div>
                </th>
                <th className="px-6 py-2 cursor-pointer hover:text-blue-500 transition-colors" onClick={() => handleSort('currentPos')}>
                  <div className="flex items-center gap-2">
                    <Tooltip content="Tracked ranking within the specified temporal Window (Manual/Internal).">
                      Tracked Pos
                    </Tooltip>
                    {sortConfig?.key === 'currentPos' && (sortConfig.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </div>
                </th>
                <th className="px-6 py-2 cursor-pointer hover:text-[#76c9be] transition-colors" onClick={() => handleSort('diff')}>
                  <div className="flex items-center gap-2">
                    <Tooltip content="Calculated variance in units between detection windows.">
                      Drift
                    </Tooltip>
                    {sortConfig?.key === 'diff' && (sortConfig.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </div>
                </th>
                <th className="px-8 py-2 text-right rounded-tr-[20px]">Node Controls</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${theme === 'white' ? 'divide-[#163f4d]/5' : 'divide-white/5'}`}>
              {loading ? (
                Array(5).fill(0).map((_, i) => <tr key={i} className={`h-16 animate-pulse ${theme === 'white' ? 'bg-[#76c9be]/5' : 'bg-white/5'}`} />)
              ) : keywordMetrics.map((kw) => (
                <tr key={kw.id} className={`transition-colors group ${theme === 'white' ? 'hover:bg-[#76c9be]/5' : 'hover:bg-white/5'}`}>
                  <td className="px-8 py-2">
                    <div className="space-y-1">
                      <p className={`font-medium font-heading  tracking-tight text-sm italic ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>{kw.query}</p>
                      {kw.landing_page_url && (
                        <a href={kw.landing_page_url} target="_blank" className={`text-sm font-medium flex items-center gap-1 transition-all ${theme === 'white' ? 'text-[#607a80] hover:text-[#76c9be]' : 'text-zinc-500 hover:text-blue-500'}`}>
                          Target <ExternalLink size={10} />
                        </a>
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-2 text-center">
                    <span className={`text-xs font-mono font-bold ${
                      kw.volume > 0 
                        ? (theme === 'white' ? 'text-zinc-800' : 'text-zinc-200') 
                        : 'text-zinc-400 italic'
                    }`}>
                      {kw.volume > 0 ? kw.volume.toLocaleString() : '-'}
                    </span>
                  </td>
                  <td className="px-5 py-2 text-center">
                    {kw.difficulty !== null && kw.difficulty !== undefined ? (
                      <span className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-full ${
                        kw.difficulty < 30 
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20' 
                          : kw.difficulty < 60 
                          ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20' 
                          : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                      }`}>
                        {kw.difficulty}
                      </span>
                    ) : (
                      <span className="text-zinc-400 italic text-xs">-</span>
                    )}
                  </td>
                  <td className="px-6 py-2 text-center">
                    <div className="flex flex-col items-center">
                      <span className={`text-sm font-medium font-heading font-mono italic ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>
                        {kw.gscClicks.toLocaleString()}
                      </span>
                      {kw.prevGscClicks > 0 && (
                        <span className={`text-sm font-medium mt-0.5 ${kw.gscClicks >= kw.prevGscClicks ? (theme === 'white' ? 'text-[#76c9be]' : 'text-emerald-500') : (theme === 'white' ? 'text-[#e24b4a]' : 'text-red-500')}`}>
                          {kw.gscClicks >= kw.prevGscClicks ? '+' : ''}{kw.gscClicks - kw.prevGscClicks}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-2 text-center">
                    <div className="flex items-center justify-center gap-2">
                      <span className={`text-sm font-medium font-mono italic ${kw.gscPosition <= 3 ? (theme === 'white' ? 'text-[#76c9be]' : 'text-emerald-500') : kw.gscPosition <= 10 ? (theme === 'white' ? 'text-[#f47b20]' : 'text-blue-500') : (theme === 'white' ? 'text-[#082a36]' : 'text-zinc-500')}`}>
                        {kw.gscPosition > 0 ? kw.gscPosition.toFixed(1) : 'NR'}
                      </span>
                      {kw.prevGscPosition > 0 && kw.gscPosition > 0 && (kw.prevGscPosition - kw.gscPosition !== 0) && (
                        <div className={`flex items-center text-sm font-medium ${kw.gscPosition < kw.prevGscPosition ? (theme === 'white' ? 'text-[#76c9be]' : 'text-emerald-500') : (theme === 'white' ? 'text-[#e24b4a]' : 'text-red-500')}`}>
                          {kw.gscPosition < kw.prevGscPosition ? <TrendingUp size={10} /> : <TrendingDown size={10} />}
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-2">
                    <span className={`text-sm font-medium font-mono italic ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>
                      {kw.currentPos ? kw.currentPos.toFixed(1) : '---'}
                    </span>
                  </td>
                  <td className="px-6 py-2">
                    {kw.status === 'improvement' ? (
                      <span className={`inline-flex items-center gap-2 text-sm font-medium px-3 py-1 rounded-full border   ${
                        theme === 'white' ? 'text-[#76c9be] bg-[#76c9be]/10 border-[#76c9be]/20' : 'text-emerald-500 bg-emerald-500/10 border-emerald-500/20'
                      }`}>
                        <TrendingUp size={12} /> Traj Up ({Math.abs(kw.diff || 0).toFixed(1)})
                      </span>
                    ) : kw.status === 'decline' ? (
                      <span className={`inline-flex items-center gap-2 text-sm font-medium px-3 py-1 rounded-full border   ${
                        theme === 'white' ? 'text-[#e24b4a] bg-[#e24b4a]/10 border-[#e24b4a]/20' : 'text-rose-500 bg-rose-500/10 border-rose-500/20'
                      }`}>
                        <TrendingDown size={12} /> Traj Down ({Math.abs(kw.diff || 0).toFixed(1)})
                      </span>
                    ) : (
                      <span className={`inline-flex items-center gap-2 text-sm font-medium px-3 py-1 rounded-full border   ${
                        theme === 'white' ? 'text-[#607a80] bg-[#76c9be]/5 border-[#163f4d]/5' : 'text-zinc-500 bg-zinc-800 border-white/5'
                      }`}>
                        <Minus size={12} /> Static
                      </span>
                    )}
                  </td>
                  <td className="px-8 py-5 text-right">
                    <div className="flex justify-end gap-2 grayscale group-hover:grayscale-0 transition-all">
                      <Tooltip content="Edit Keyword" position="left">
                        <button 
                          onClick={() => {
                            setEditingKeyword(kw);
                            setEditQuery(kw.query);
                            setEditUrl(kw.landing_page_url || '');
                          }}
                          className={`p-2 rounded-xl transition-all border border-transparent shadow-sm ${
                            theme === 'white' ? 'text-[#607a80] hover:bg-[#76c9be]/10 hover:text-[#082a36]' : 'text-zinc-500 hover:bg-white/5 hover:text-white hover:border-white/10'
                          }`}
                        >
                          <Edit2 size={16} />
                        </button>
                      </Tooltip>
                      <Tooltip content="Delete Keyword" position="left">
                        <button 
                          onClick={async () => {
                            if (confirm('Decommission signal node?')) {
                              await deleteKeyword(selectedClient, kw.id);
                              fetchData();
                            }
                          }}
                          className="p-2 text-zinc-500 hover:bg-rose-500/10 hover:text-rose-500 rounded-xl transition-all border border-transparent hover:border-rose-500/20 shadow-sm"
                        >
                          <Trash2 size={16} />
                        </button>
                      </Tooltip>
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && keywordMetrics.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-8 py-12 text-center">
                    <div className="max-w-sm mx-auto space-y-2">
                      <p className={`text-sm font-semibold ${theme === 'white' ? 'text-zinc-700' : 'text-zinc-300'}`}>
                        No tracked keywords for this client yet.
                      </p>
                      <p className={`text-xs ${theme === 'white' ? 'text-zinc-500' : 'text-zinc-500'}`}>
                        Click "Bulk Inject" above to add keywords or import your strategy target keywords.
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showAddModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/90 backdrop-blur-3xl animate-in fade-in duration-300">
          <div className={`rounded-[48px] w-full max-w-2xl shadow-2xl overflow-hidden border relative ${
            theme === 'white' ? 'bg-white border-[#163f4d]/10' : 'bg-zinc-950 border-white/5'
          }`}>
            <div className={`p-10 border-b flex items-center justify-between backdrop-blur-xl ${
              theme === 'white' ? 'bg-[#76c9be]/5 border-[#163f4d]/5' : 'bg-zinc-950/80 border-white/5'
            }`}>
              <h3 className={`text-2xl font-medium font-heading  italic tracking-tighter ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>Bulk Signal Injection</h3>
              <button 
                onClick={() => setShowAddModal(false)}
                className={`p-3 rounded-2xl transition-all ${
                  theme === 'white' ? 'bg-[#76c9be]/10 text-[#607a80] hover:text-[#082a36]' : 'bg-zinc-800 text-zinc-500 hover:text-white hover:bg-zinc-700'
                }`}
              >
                <XCircle size={24} />
              </button>
            </div>
            <div className="p-10 space-y-6">
              <p className={`text-sm font-medium   ml-1 ${theme === 'white' ? 'text-[#607a80]' : 'text-zinc-500'}`}>
                Data Format: <span className={theme === 'white' ? 'text-[#76c9be]' : 'text-blue-400'}>keyword, landing_page, priority</span> (line delimited)
              </p>
              <textarea
                value={bulkInput}
                onChange={(e) => setBulkInput(e.target.value)}
                className={`w-full h-64 p-8 border rounded-[32px] font-mono text-sm outline-none resize-none shadow-inner transition-all ${
                  theme === 'white' ? 'bg-[#76c9be]/5 border-[#163f4d]/5 text-[#082a36] focus:border-[#76c9be]' : 'bg-zinc-900 border-white/5 text-zinc-100 focus:border-blue-500'
                }`}
                placeholder={`organic coffee, https://shop.com/coffee, High\nroasted beans, https://shop.com/beans, Medium`}
              />
            </div>
            <div className={`p-10 flex justify-end gap-4 border-t ${
              theme === 'white' ? 'bg-[#76c9be]/5 border-[#163f4d]/5' : 'bg-zinc-950 border-white/5'
            }`}>
              <button 
                onClick={() => setShowAddModal(false)} 
                className={`px-8 py-3 font-medium  text-sm  transition-colors ${
                  theme === 'white' ? 'text-[#607a80] hover:text-[#082a36]' : 'text-zinc-500 hover:text-white'
                }`}
              >
                Abort
              </button>
              <button 
                onClick={handleBulkAdd} 
                className={`px-10 py-3 rounded-2xl font-medium text-sm   transition-all shadow-xl ${
                  theme === 'white' ? 'bg-[#f47b20] text-white shadow-[#f47b20]/20 hover:bg-[#f47b20]/90' : 'bg-blue-600 text-white shadow-blue-600/20 hover:bg-blue-500'
                }`}
              >
                Initiate Injection
              </button>
            </div>
          </div>
        </div>
      )}

      {addingActionFor && (
        <NextActionModal
          client={addingActionFor}
          onClose={() => setAddingActionFor(null)}
          onSuccess={() => setAddingActionFor(null)}
        />
      )}

      {editingKeyword && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/90 backdrop-blur-3xl animate-in fade-in duration-300">
          <div className={`rounded-[48px] w-full max-w-lg shadow-2xl overflow-hidden border relative ${
            theme === 'white' ? 'bg-white border-[#163f4d]/10' : 'bg-zinc-950 border-white/5'
          }`}>
            <div className={`p-10 border-b flex items-center justify-between backdrop-blur-xl ${
              theme === 'white' ? 'bg-[#76c9be]/5 border-[#163f4d]/5' : 'bg-zinc-950/80 border-white/5'
            }`}>
              <h3 className={`text-2xl font-medium font-heading italic tracking-tighter ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>Edit Strategic Keyword</h3>
              <button 
                onClick={() => setEditingKeyword(null)}
                className={`p-3 rounded-2xl transition-all ${
                  theme === 'white' ? 'bg-[#76c9be]/10 text-[#607a80] hover:text-[#082a36]' : 'bg-zinc-800 text-zinc-500 hover:text-white hover:bg-zinc-700'
                }`}
              >
                <XCircle size={24} />
              </button>
            </div>
            
            <div className="p-10 space-y-6">
              <div className="space-y-2">
                <label className={`text-sm font-medium ml-1 ${theme === 'white' ? 'text-[#607a80]' : 'text-zinc-500'}`}>Strategic Keyword</label>
                <input
                  type="text"
                  value={editQuery}
                  onChange={(e) => setEditQuery(e.target.value)}
                  className={`w-full px-6 py-4 border rounded-2xl font-medium text-sm outline-none transition-all ${
                    theme === 'white' ? 'bg-white border-[#163f4d]/10 text-[#082a36] focus:border-[#76c9be]' : 'bg-zinc-900 border-white/5 text-white focus:border-blue-500'
                  }`}
                />
              </div>
              
              <div className="space-y-2">
                <label className={`text-sm font-medium ml-1 ${theme === 'white' ? 'text-[#607a80]' : 'text-zinc-500'}`}>Target Landing Page URL</label>
                <input
                  type="text"
                  value={editUrl}
                  onChange={(e) => setEditUrl(e.target.value)}
                  className={`w-full px-6 py-4 border rounded-2xl font-medium text-sm outline-none transition-all ${
                    theme === 'white' ? 'bg-white border-[#163f4d]/10 text-[#082a36] focus:border-[#76c9be]' : 'bg-zinc-900 border-white/5 text-white focus:border-blue-500'
                  }`}
                />
              </div>
            </div>

            <div className={`p-10 flex justify-end gap-4 border-t ${
              theme === 'white' ? 'bg-[#76c9be]/5 border-[#163f4d]/5' : 'bg-zinc-950 border-white/5'
            }`}>
              <button 
                onClick={() => setEditingKeyword(null)} 
                className={`px-8 py-3 font-medium text-sm transition-colors ${
                  theme === 'white' ? 'text-[#607a80] hover:text-[#082a36]' : 'text-zinc-500 hover:text-white'
                }`}
              >
                Abort
              </button>
              <button 
                onClick={handleEditSave} 
                className={`px-10 py-3 rounded-2xl font-medium text-sm transition-all shadow-xl ${
                  theme === 'white' ? 'bg-[#76c9be] text-white shadow-[#76c9be]/20 hover:bg-[#5bb8ad]' : 'bg-emerald-600 text-white shadow-emerald-600/20 hover:bg-emerald-500'
                }`}
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Floating Success Notification Toast */}
      {successMsg && (
        <div className={`print:hidden fixed top-6 right-6 z-50 p-5 rounded-[20px] border flex items-start gap-3 shadow-2xl backdrop-blur-xl animate-in slide-in-from-top-6 fade-in duration-300 max-w-sm ${
          theme === 'white' ? 'bg-white/95 border-[#76c9be]/40 text-[#082a36]' : 'bg-zinc-950/95 border-emerald-500/20 text-emerald-400'
        }`}>
          <CheckCircle2 className="shrink-0 mt-0.5 text-emerald-500 animate-bounce" size={16} />
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between">
              <h5 className="text-xs font-semibold tracking-wider uppercase text-zinc-500">Live Sync Successful</h5>
              <button onClick={() => setSuccessMsg(null)} className="text-zinc-400 hover:text-zinc-200 text-sm font-medium leading-none ml-2 transition-all">🞨</button>
            </div>
            <p className="text-sm font-medium mt-1 leading-normal break-words">{successMsg}</p>
          </div>
        </div>
      )}

      {/* Floating Error Notification Toast */}
      {error && (
        <div className={`print:hidden fixed top-6 right-6 z-50 p-5 rounded-[20px] border flex items-start gap-3 shadow-2xl backdrop-blur-xl animate-in slide-in-from-top-6 fade-in duration-300 max-w-sm ${
          theme === 'white' ? 'bg-white/95 border-rose-200 text-rose-950' : 'bg-zinc-950/95 border-red-500/20 text-red-400'
        }`}>
          <AlertCircle className="shrink-0 mt-0.5 text-rose-500 animate-pulse" size={16} />
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between">
              <h5 className="text-xs font-semibold tracking-wider uppercase text-zinc-500">Live Sync Failed</h5>
              <button onClick={() => setError(null)} className="text-zinc-400 hover:text-zinc-200 text-sm font-medium leading-none ml-2 transition-all">🞨</button>
            </div>
            <p className="text-sm font-medium mt-1 leading-normal break-words">{error}</p>
          </div>
        </div>
      )}
    </div>
  );
}

const XCircleIcon = ({ className, size }: { className?: string, size?: number }) => (
  <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>
  </svg>
);
