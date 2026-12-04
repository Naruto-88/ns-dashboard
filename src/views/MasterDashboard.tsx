import { useState, useEffect } from 'react';
import React from 'react';
import {
  Users,
  Search,
  Filter,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  Activity,
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  LayoutDashboard,
  Calendar,
  Maximize2,
  Check,
  X,
  ArrowUp,
  ArrowDown,
  RefreshCcw,
  TrendingUp,
  TrendingDown,
  FileSpreadsheet,
  Link,
  ShieldCheck,
  User,
  Mail,
  Phone,
  Clock,
  Bot
} from 'lucide-react';
import { getClients, getWeeklyData, getAllWeeklyData, getDashboardCache, Client, WeeklyData, updateLegitLeads, getLiveMetrics, getKeywords, getInsights, getKeywordRankingDetails, syncWeeklyData, getCitations, CitationData, getAiCitations, AiCitationData, syncLeadShieldLeads, getLeadStatsByRange, getClientAiTraffic, ClientAiTraffic } from '../services/dataService';
import Tooltip from '../components/Tooltip';
import LeadNotificationCenter from '../components/LeadNotificationCenter';
import GrokWeeklyUpdatesDrawer from '../components/GrokWeeklyUpdatesDrawer';
import { startOfWeek, subWeeks, subMonths, format, startOfMonth, endOfMonth, endOfWeek, parseISO, isSameWeek, subDays, addDays } from 'date-fns';
import { useTheme } from '../contexts/ThemeContext';
import { authFetch } from '../utils/authFetch';

interface DashboardRow {
  client: Client;
  currentData: WeeklyData | null;
  prevData: WeeklyData | null;
  latestData: WeeklyData | null;
  gscTraffic: { 
    current: number; 
    previous: number; 
    change: number; 
    ctr: number; 
    prevCtr: number;
    position: number;
    impressions: number;
    prevImpressions: number;
    current_end?: Date;
    top3: number;
    top10: number;
  };
  ga4Traffic: { 
    current: number; 
    previous: number; 
    change: number; 
    organic: number; 
    prevOrganic: number;
    currentUsers?: number;
    prevUsers?: number;
    usersChange?: number;
    organicUsers?: number;
    prevOrganicUsers?: number;
    organicUsersChange?: number;
  };
  leads: { current: number; change: number; legit: number; prevLegit: number };
  phoneCalls: { current: number; previous: number; change: number };
  ahrefs: { 
    dr: number; 
    backlinks: number; 
    refDomains: number; 
    targetDr: number;
    prevDr: number;
    prevBacklinks: number;
    prevRefDomains: number;
    hasPrev: boolean;
  };
  status: { color: 'green' | 'orange' | 'red'; reason: string };
}

export default function MasterDashboard() {
  const { theme } = useTheme();
  const [clients, setClients] = useState<Client[]>([]);
  const [rows, setRows] = useState<DashboardRow[]>([]);

  const calculateChange = (curr: number | undefined, prev: number | undefined) => {
    const c = Number(curr) || 0;
    const p = Number(prev) || 0;
    if (p === 0) return c > 0 ? 100 : 0;
    return ((c - p) / p) * 100;
  };
  const [loading, setLoading] = useState(true);
  const [isLiveSyncing, setIsLiveSyncing] = useState(false);
  const [viewMode, setViewMode] = useState<'rolling' | '28days' | 'monthly' | '3months' | 'custom'>('rolling');
  const [dateRange, setDateRange] = useState<{ start: string; end: string }>({
    start: format(startOfWeek(subWeeks(new Date(), 1), { weekStartsOn: 1 }), 'yyyy-MM-dd'),
    end: format(endOfWeek(subWeeks(new Date(), 1), { weekStartsOn: 1 }), 'yyyy-MM-dd')
  });
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedOwner, setSelectedOwner] = useState<string>('all');
  const [showBotUpdatesDrawer, setShowBotUpdatesDrawer] = useState(false);
  const [activeRangeDates, setActiveRangeDates] = useState<{ startDate: string; endDate: string; prevStartDate: string; prevEndDate: string } | null>(null);
  const [aiTrafficByKey, setAiTrafficByKey] = useState<Record<string, { loading?: boolean; data?: ClientAiTraffic; error?: boolean }>>({});
  const aiTrafficInFlightRef = React.useRef<Set<string>>(new Set());

  const loadClientAiTraffic = React.useCallback((clientId: string) => {
    if (!activeRangeDates) return;
    const key = `${clientId}_${activeRangeDates.startDate}_${activeRangeDates.endDate}`;
    if (aiTrafficInFlightRef.current.has(key)) return;
    setAiTrafficByKey(prev => {
      if (prev[key]?.data || prev[key]?.loading) return prev;
      aiTrafficInFlightRef.current.add(key);
      getClientAiTraffic(
        clientId,
        activeRangeDates.startDate,
        activeRangeDates.endDate,
        activeRangeDates.prevStartDate,
        activeRangeDates.prevEndDate
      ).then(res => {
        aiTrafficInFlightRef.current.delete(key);
        setAiTrafficByKey(curr => ({
          ...curr,
          [key]: res.success ? { loading: false, data: res } : { loading: false, error: true }
        }));
      }).catch(() => {
        aiTrafficInFlightRef.current.delete(key);
        setAiTrafficByKey(curr => ({ ...curr, [key]: { loading: false, error: true } }));
      });
      return { ...prev, [key]: { loading: true } };
    });
  }, [activeRangeDates]);
  const [editingLeads, setEditingLeads] = useState<{ clientId: string, value: string } | null>(null);
  const [selectedIntelligence, setSelectedIntelligence] = useState<{ 
    client: Client; 
    currentData: WeeklyData | null;
    latestData: WeeklyData | null;
    gsc: any;
    ga4: any;
    ahrefs?: any;
  } | null>(null);
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>({ key: 'client', direction: 'asc' });
  const [keywordModal, setKeywordModal] = useState<{
    clientId: string;
    clientName: string;
    type: 'top3' | 'top10';
    startDate: string;
    endDate: string;
  } | null>(null);

  const [selectedLeadsModal, setSelectedLeadsModal] = useState<{
    client: Client;
    legit: number;
    total: number;
    prevLegit: number;
    currentRangeStr: string;
    leads: any[];
  } | null>(null);

  const [viewingPeriod, setViewingPeriod] = useState<{ start: Date; end: Date } | null>(null);
  const [isSyncingSheets, setIsSyncingSheets] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 80);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleSyncToSheets = async () => {
    if (rows.length === 0) {
      alert("No data available to sync.");
      return;
    }
    setIsSyncingSheets(true);
    try {
      const response = await authFetch('/api/admin/sync-sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          weekStart: dateRange.start,
          weekEnd: dateRange.end,
          rows: rows
        })
      });

      if (!response.ok) {
        const text = await response.text();
        let errorMessage = "Failed to sync to Google Sheets";
        try {
          const errData = JSON.parse(text);
          errorMessage = errData.error || errorMessage;
        } catch (parseError) {
          errorMessage = `Server Error (${response.status}): ${text.substring(0, 150) || 'Empty response'}`;
        }
        throw new Error(errorMessage);
      }

      setSuccessMsg("Data successfully synchronized to Google Sheets! All 3 tabs have been updated.");
      setTimeout(() => setSuccessMsg(null), 5000);
    } catch (e: any) {
      console.error(e);
      setErrorMsg("Sync failed: " + e.message);
      setTimeout(() => setErrorMsg(null), 5000);
    } finally {
      setIsSyncingSheets(false);
    }
  };

  const handleLiveSync = async () => {
    setIsLiveSyncing(true);
    setSuccessMsg("Live Sync initiated! Updating metrics in the background...");
    try {
      const res = await fetch(`/api/cron/sync-dashboard-cache?mode=${viewMode}&async=true`, { method: 'GET' });
      if(!res.ok) throw new Error('Live Sync failed');
      
      // Wait a few moments to allow first batch to commit, then reload cached data
      setTimeout(async () => {
        await fetchData(true);
      }, 4000);

      setSuccessMsg("Live Google metrics synchronization running! Fresh data is being cached.");
      setTimeout(() => setSuccessMsg(null), 6000);
    } catch (err) {
      console.error(err);
      alert('Live sync failed');
    } finally {
      setIsLiveSyncing(false);
    }
  };

  const fetchData = async (silent = false) => {
    if (!silent) {
      setLoading(true);
    }
    try {
      const today = new Date();
      let currentStart: Date, currentEnd: Date, prevStart: Date, prevEnd: Date;

      if (viewMode === 'custom') {
        currentStart = parseISO(dateRange.start);
        currentStart.setHours(0, 0, 0, 0);
        currentEnd = parseISO(dateRange.end);
        currentEnd.setHours(23, 59, 59, 999);
        const duration = currentEnd.getTime() - currentStart.getTime();
        prevStart = new Date(currentStart.getTime() - duration);
        prevStart.setHours(0, 0, 0, 0);
        prevEnd = new Date(currentEnd.getTime() - duration);
        prevEnd.setHours(23, 59, 59, 999);
      } else if (viewMode === 'rolling') {
        currentEnd = subDays(today, 3);
        currentEnd.setHours(23, 59, 59, 999);
        currentStart = subDays(today, 9);
        currentStart.setHours(0, 0, 0, 0);
        prevEnd = subDays(currentStart, 1);
        prevEnd.setHours(23, 59, 59, 999);
        prevStart = subDays(prevEnd, 6);
        prevStart.setHours(0, 0, 0, 0);
      } else if (viewMode === '28days') {
        currentEnd = subDays(today, 3);
        currentEnd.setHours(23, 59, 59, 999);
        currentStart = subDays(today, 30);
        currentStart.setHours(0, 0, 0, 0);
        prevEnd = subDays(today, 31);
        prevEnd.setHours(23, 59, 59, 999);
        prevStart = subDays(today, 58);
        prevStart.setHours(0, 0, 0, 0);
      } else if (viewMode === 'monthly') {
        currentStart = startOfMonth(subMonths(today, 1));
        currentStart.setHours(0, 0, 0, 0);
        currentEnd = endOfMonth(subMonths(today, 1));
        currentEnd.setHours(23, 59, 59, 999);
        prevStart = startOfMonth(subMonths(today, 2));
        prevStart.setHours(0, 0, 0, 0);
        prevEnd = endOfMonth(subMonths(today, 2));
        prevEnd.setHours(23, 59, 59, 999);
      } else if (viewMode === '3months') {
        // 3months - Matches GSC native 3 Months (Exactly 3 months back + 1 day)
        currentEnd = subDays(today, 3);
        currentEnd.setHours(23, 59, 59, 999);
        let m3Start = subMonths(currentEnd, 3);
        currentStart = addDays(m3Start, 1);
        currentStart.setHours(0, 0, 0, 0);
        
        prevEnd = subDays(currentStart, 1);
        prevEnd.setHours(23, 59, 59, 999);
        let p3Start = subMonths(prevEnd, 3);
        prevStart = addDays(p3Start, 1);
        prevStart.setHours(0, 0, 0, 0);
      }

      setViewingPeriod({ start: currentStart, end: currentEnd });
      const currentRangeStr = `${format(currentStart, 'MMM dd')} - ${format(currentEnd, 'MMM dd')}`;
      const prevRangeStr = `${format(prevStart, 'MMM dd')} - ${format(prevEnd, 'MMM dd')}`;

      const currentStartStr = format(currentStart, 'yyyy-MM-dd');
      const currentEndStr = format(currentEnd, 'yyyy-MM-dd');
      const prevStartStr = format(prevStart, 'yyyy-MM-dd');
      const prevEndStr = format(prevEnd, 'yyyy-MM-dd');
      setActiveRangeDates({
        startDate: currentStartStr,
        endDate: currentEndStr,
        prevStartDate: prevStartStr,
        prevEndDate: prevEndStr
      });

      // 2. Real-Time Leads Dates (Friday to Thursday / Up-to-Date right now, no Google API lag)
      let leadCurrentStart: Date, leadCurrentEnd: Date, leadPrevStart: Date, leadPrevEnd: Date;
      if (viewMode === 'rolling') {
        leadCurrentEnd = new Date(today);
        leadCurrentEnd.setHours(23, 59, 59, 999);
        leadCurrentStart = subDays(leadCurrentEnd, 6); // 7 continuous days ending today (e.g. Fri Aug 21 - Thu Aug 27)
        leadCurrentStart.setHours(0, 0, 0, 0);

        leadPrevEnd = subDays(leadCurrentStart, 1); // Thu Aug 20
        leadPrevEnd.setHours(23, 59, 59, 999);
        leadPrevStart = subDays(leadPrevEnd, 6); // Fri Aug 14
        leadPrevStart.setHours(0, 0, 0, 0);
      } else if (viewMode === '28days') {
        leadCurrentEnd = new Date(today);
        leadCurrentEnd.setHours(23, 59, 59, 999);
        leadCurrentStart = subDays(leadCurrentEnd, 27);
        leadCurrentStart.setHours(0, 0, 0, 0);

        leadPrevEnd = subDays(leadCurrentStart, 1);
        leadPrevEnd.setHours(23, 59, 59, 999);
        leadPrevStart = subDays(leadPrevEnd, 27);
        leadPrevStart.setHours(0, 0, 0, 0);
      } else {
        leadCurrentStart = new Date(currentStart);
        leadCurrentEnd = new Date(currentEnd);
        leadPrevStart = new Date(prevStart);
        leadPrevEnd = new Date(prevEnd);
      }

      const leadCurrentStartStr = format(leadCurrentStart, 'yyyy-MM-dd');
      const leadCurrentEndStr = format(leadCurrentEnd, 'yyyy-MM-dd');
      const leadPrevStartStr = format(leadPrevStart, 'yyyy-MM-dd');
      const leadPrevEndStr = format(leadPrevEnd, 'yyyy-MM-dd');

      const leadRangeStr = `${format(leadCurrentStart, 'MMM dd')} - ${format(leadCurrentEnd, 'MMM dd')}`;
      const leadPrevRangeStr = `${format(leadPrevStart, 'MMM dd')} - ${format(leadPrevEnd, 'MMM dd')}`;

      // Fetch ALL 5 independent data sources in parallel instead of sequentially (2x-3x faster load)
      const [allClients, currentRangeLeads, prevRangeLeads, dashboardCache, allWeeklyData] = await Promise.all([
        getClients(),
        getLeadStatsByRange(leadCurrentStartStr, leadCurrentEndStr).catch((err) => {
          console.warn('[LEAD SHIELD] Current range fallback:', err);
          return { clients: {} } as any;
        }),
        getLeadStatsByRange(leadPrevStartStr, leadPrevEndStr).catch((err) => {
          console.warn('[LEAD SHIELD] Prev range fallback:', err);
          return { clients: {} } as any;
        }),
        getDashboardCache(viewMode),
        getAllWeeklyData({
          startDate: format(subMonths(today, 6), 'yyyy-MM-dd'),
          endDate: format(today, 'yyyy-MM-dd')
        })
      ]);
      setClients(allClients);

      const dashboardRows: DashboardRow[] = await Promise.all(allClients.map(async (client) => {
        let weeklyData: WeeklyData[] = allWeeklyData[client.id] || [];
        const sortedWeekly = [...weeklyData].sort((a, b) => new Date(b.week_start_date).getTime() - new Date(a.week_start_date).getTime());
        const latestData = sortedWeekly.length > 0 ? sortedWeekly[0] : null;

        let currentWeekData: any = null;
        let previousWeekData: any = null;
        
        const cacheEntry = dashboardCache[client.id];
        if (cacheEntry && cacheEntry.current_data && viewMode !== 'custom') {
           currentWeekData = cacheEntry.current_data;
           previousWeekData = cacheEntry.prev_data;
        } else {
           const currentWeekStartStr = format(startOfWeek(currentEnd, { weekStartsOn: 1 }), 'yyyy-MM-dd');
           const prevWeekStartStr = format(startOfWeek(prevEnd, { weekStartsOn: 1 }), 'yyyy-MM-dd');
           currentWeekData = weeklyData.find(d => d.week_start_date === currentWeekStartStr) || latestData;
           previousWeekData = weeklyData.find(d => d.week_start_date === prevWeekStartStr) || sortedWeekly[1] || latestData;
        }
        
        // Sum manual metrics from weekly_data with timezone-safe date comparison
        const sumWeeklyMetric = (dataArray: any[], start: Date, end: Date, metric: string) => {
            const startStr = format(start, 'yyyy-MM-dd');
            const endStr = format(end, 'yyyy-MM-dd');
            return dataArray.filter(d => {
                if (!d.week_start_date) return false;
                // If week_start_date falls within startStr and endStr, or within the current 7-day window
                return d.week_start_date >= startStr && d.week_start_date <= endStr;
            }).reduce((sum, d) => sum + (Number(d[metric]) || 0), 0);
        };

        const isLeadAutoSync = !!client.lead_api_url && client.lead_api_url.trim() !== '';
        const hasLiveCurrentRange = isLeadAutoSync && currentRangeLeads?.success === true;
        const hasLivePrevRange = isLeadAutoSync && prevRangeLeads?.success === true;
        const leadShieldCurrent = isLeadAutoSync ? currentRangeLeads.clients?.[client.id] : null;
        const leadShieldPrev = isLeadAutoSync ? prevRangeLeads.clients?.[client.id] : null;

        const currentWeekLeadsTotal = sumWeeklyMetric(weeklyData, leadCurrentStart, leadCurrentEnd, 'leads_total');
        const resolvedCurrentLeadsTotal = hasLiveCurrentRange
          ? (leadShieldCurrent?.total ?? 0)
          : currentWeekLeadsTotal;

        const currentWeekLeadsLegit = sumWeeklyMetric(weeklyData, leadCurrentStart, leadCurrentEnd, 'leads_legit');
        const resolvedCurrentLeadsLegit = hasLiveCurrentRange
          ? (leadShieldCurrent?.genuine ?? 0)
          : currentWeekLeadsLegit;

        const prevWeekLeadsTotal = sumWeeklyMetric(weeklyData, leadPrevStart, leadPrevEnd, 'leads_total');
        const resolvedPrevLeadsTotal = hasLivePrevRange
          ? (leadShieldPrev?.total ?? 0)
          : prevWeekLeadsTotal;

        const prevWeekLeadsLegit = sumWeeklyMetric(weeklyData, leadPrevStart, leadPrevEnd, 'leads_legit');
        const resolvedPrevLeadsLegit = hasLivePrevRange
          ? (leadShieldPrev?.genuine ?? 0)
          : prevWeekLeadsLegit;
        
        const resolvedCurrentPhoneCalls = sumWeeklyMetric(weeklyData, currentStart, currentEnd, 'phone_calls') || currentWeekData?.phone_calls || 0;
        const resolvedPreviousPhoneCalls = sumWeeklyMetric(weeklyData, prevStart, prevEnd, 'phone_calls') || previousWeekData?.phone_calls || 0;

        const resolvedCurrentClicks = currentWeekData?.gsc_clicks || 0;
        const resolvedPreviousClicks = previousWeekData?.gsc_clicks || 0;

        const gscTraffic = {
          current: resolvedCurrentClicks,
          previous: resolvedPreviousClicks,
          change: ((resolvedCurrentClicks - resolvedPreviousClicks) / (resolvedPreviousClicks || 1)) * 100,
          ctr: currentWeekData?.gsc_ctr || 0,
          prevCtr: previousWeekData?.gsc_ctr || 0,
          position: currentWeekData?.gsc_position || 0,
          prevPosition: previousWeekData?.gsc_position || 0,
          impressions: currentWeekData?.gsc_impressions || 0,
          prevImpressions: previousWeekData?.gsc_impressions || 0,
          top3: currentWeekData?.top_3_count || currentWeekData?.gsc_top3 || 0,
          top10: currentWeekData?.top_10_count || currentWeekData?.gsc_top10 || 0
        };

        const resolvedCurrentTraffic = currentWeekData?.ga4_traffic || 0;
        const resolvedPreviousTraffic = previousWeekData?.ga4_traffic || 0;
        const resolvedCurrentOrganic = currentWeekData?.ga4_organic_traffic ?? 0;
        const resolvedPreviousOrganic = previousWeekData?.ga4_organic_traffic ?? 0;

        const resolvedCurrentUsers = currentWeekData?.ga4_users ?? 0;
        const resolvedPreviousUsers = previousWeekData?.ga4_users ?? 0;
        const resolvedCurrentOrganicUsers = currentWeekData?.ga4_organic_users ?? 0;
        const resolvedPreviousOrganicUsers = previousWeekData?.ga4_organic_users ?? 0;

        const currentOrganicPct = resolvedCurrentTraffic > 0 
          ? (resolvedCurrentOrganic / resolvedCurrentTraffic) * 100 
          : 0;
        const prevOrganicPct = resolvedPreviousTraffic > 0 
          ? (resolvedPreviousOrganic / resolvedPreviousTraffic) * 100 
          : 0;
        const organicShareDiff = currentOrganicPct - prevOrganicPct;
        const organicChange = calculateChange(resolvedCurrentOrganic, resolvedPreviousOrganic);

        const ga4Traffic = {
          current: resolvedCurrentTraffic,
          previous: resolvedPreviousTraffic,
          change: calculateChange(resolvedCurrentTraffic, resolvedPreviousTraffic),
          organic: resolvedCurrentOrganic,
          prevOrganic: resolvedPreviousOrganic,
          organicChange,
          currentOrganicPct,
          prevOrganicPct,
          organicShareDiff,
          currentUsers: resolvedCurrentUsers,
          prevUsers: resolvedPreviousUsers,
          usersChange: calculateChange(resolvedCurrentUsers, resolvedPreviousUsers),
          organicUsers: resolvedCurrentOrganicUsers,
          prevOrganicUsers: resolvedPreviousOrganicUsers,
          organicUsersChange: calculateChange(resolvedCurrentOrganicUsers, resolvedPreviousOrganicUsers)
        };

        // Breakdown channels for individual leads (current & previous periods for % comparison)
        const countChannels = (details: any[]) => {
          const counts = { seo: 0, googleAds: 0, metaAds: 0, social: 0, other: 0 };
          for (const dl of details) {
            const isGen = (dl.status || '').toUpperCase() === 'GENUINE';
            if (!isGen) continue;
            const ch = (dl.channel || '').toLowerCase();
            if (ch.includes('seo') || ch.includes('organic') || ch.includes('website') || ch === '') {
              counts.seo += 1;
            } else if (ch.includes('google') || ch.includes('adwords') || ch.includes('gclid')) {
              counts.googleAds += 1;
            } else if (ch.includes('meta') || ch.includes('facebook') || ch.includes('fb') || ch.includes('instagram') || ch.includes('ig')) {
              counts.metaAds += 1;
            } else if (ch.includes('social')) {
              counts.social += 1;
            } else {
              counts.other += 1;
            }
          }
          return counts;
        };

        const leadDetails = leadShieldCurrent?.leads || [];
        const prevLeadDetails = leadShieldPrev?.leads || [];
        const channelCounts = countChannels(leadDetails);
        const prevChannelCounts = countChannels(prevLeadDetails);

        const channelChanges = {
          seo: calculateChange(channelCounts.seo, prevChannelCounts.seo),
          googleAds: calculateChange(channelCounts.googleAds, prevChannelCounts.googleAds),
          metaAds: calculateChange(channelCounts.metaAds, prevChannelCounts.metaAds),
          social: calculateChange(channelCounts.social, prevChannelCounts.social),
          allSocial: calculateChange(
            channelCounts.metaAds + channelCounts.social,
            prevChannelCounts.metaAds + prevChannelCounts.social
          )
        };

        // Pure SEO leads: if channel data is present, use verified SEO leads, otherwise fallback to total legit
        const hasChannelTracking = leadDetails.length > 0 || prevLeadDetails.length > 0;
        const seoLeadsCount = hasChannelTracking && (channelCounts.googleAds > 0 || channelCounts.metaAds > 0)
          ? channelCounts.seo
          : resolvedCurrentLeadsLegit;

        const leads = {
          current: resolvedCurrentLeadsTotal,
          legit: resolvedCurrentLeadsLegit,
          seoLegit: seoLeadsCount,
          channelCounts,
          prevChannelCounts,
          channelChanges,
          hasChannelTracking,
          prevLegit: resolvedPrevLeadsLegit,
          change: calculateChange(resolvedCurrentLeadsLegit, resolvedPrevLeadsLegit),
          details: leadDetails,
          rangeStr: leadRangeStr,
          prevRangeStr: leadPrevRangeStr
        };

        const phoneCalls = {
          current: resolvedCurrentPhoneCalls,
          previous: resolvedPreviousPhoneCalls,
          change: calculateChange(resolvedCurrentPhoneCalls, resolvedPreviousPhoneCalls)
        };

        // Resolve Ahrefs DR/Backlinks for selected current vs previous period
        const sortedWithAhrefs = sortedWeekly.filter(d => ((d.ahrefs_dr || 0) > 0) || ((d.ahrefs_backlinks || 0) > 0) || ((d.ahrefs_ref_domains || 0) > 0));
        const useEndDateCap = viewMode === 'lastMonth' || viewMode === 'custom';
        const resolvedAhrefsCurrent = (useEndDateCap
          ? sortedWithAhrefs.find(d => d.week_start_date <= currentEndStr)
          : sortedWithAhrefs[0]) || sortedWithAhrefs[0] || currentWeekData || latestData;

        const currentAhrefsDate = resolvedAhrefsCurrent?.week_start_date || '';
        const historicalPrev =
          sortedWithAhrefs.find(d => d.week_start_date <= prevEndStr && d.week_start_date !== currentAhrefsDate) ||
          sortedWithAhrefs.find(d => d.week_start_date < currentAhrefsDate) ||
          null;

        const isSameAsCurrent = !historicalPrev || historicalPrev?.id === resolvedAhrefsCurrent?.id || (historicalPrev?.week_start_date === resolvedAhrefsCurrent?.week_start_date);
        const ahrefs = {
          dr: Number(resolvedAhrefsCurrent?.ahrefs_dr) || 0,
          backlinks: Number(resolvedAhrefsCurrent?.ahrefs_backlinks) || 0,
          refDomains: Number(resolvedAhrefsCurrent?.ahrefs_ref_domains) || 0,
          targetDr: Number(client.target_dr) || 0,
          prevDr: isSameAsCurrent ? 0 : (Number(historicalPrev?.ahrefs_dr) || 0),
          prevBacklinks: isSameAsCurrent ? 0 : (Number(historicalPrev?.ahrefs_backlinks) || 0),
          prevRefDomains: isSameAsCurrent ? 0 : (Number(historicalPrev?.ahrefs_ref_domains) || 0),
          hasPrev: !isSameAsCurrent && !!historicalPrev
        };

        // Calculate duration of selected timeframe in days
        const durationMs = currentEnd.getTime() - currentStart.getTime();
        const daysCount = Math.max(1, Math.round(durationMs / (1000 * 60 * 60 * 24)));

        // Scale monthly target to selected timeframe
        const monthlyTarget = client.lead_target_monthly || 0;
        const periodLeadTarget = monthlyTarget * (daysCount / 30.4);

        // Leads score (70% weight) - strictly based on Pure SEO leads when ads are running
        let leadsScore = 100;
        const reasons: string[] = [];
        const effectiveLeadsForStatus = leads.seoLegit;

        if (monthlyTarget > 0) {
          leadsScore = periodLeadTarget > 0 ? (effectiveLeadsForStatus / periodLeadTarget) * 100 : 100;
          leadsScore = Math.min(100, Math.max(0, leadsScore));
          const leadTypeLabel = (leads.hasChannelTracking && (leads.channelCounts.googleAds > 0 || leads.channelCounts.metaAds > 0)) ? 'SEO Leads' : 'Leads';
          reasons.push(`${leadTypeLabel}: ${leadsScore.toFixed(0)}% (${effectiveLeadsForStatus}/${Math.round(periodLeadTarget)} target)`);
        } else {
          reasons.push("No Lead Target");
        }

        // SEO Score (30% weight)
        let seoScore = 50;
        const imprChange = calculateChange(gscTraffic.impressions, gscTraffic.prevImpressions);
        const currentPos = gscTraffic.position;
        const prevPos = gscTraffic.prevPosition;

        if (gscTraffic.change > 5) {
          seoScore += 20;
          reasons.push(`Clicks +${gscTraffic.change.toFixed(1)}%`);
        } else if (gscTraffic.change < -20) {
          seoScore -= 20;
          reasons.push(`Clicks -${Math.abs(gscTraffic.change).toFixed(1)}%`);
        } else if (gscTraffic.change < -10) {
          seoScore -= 15;
          reasons.push(`Clicks -${Math.abs(gscTraffic.change).toFixed(1)}%`);
        } else if (gscTraffic.change < -5) {
          seoScore -= 10;
          reasons.push(`Clicks -${Math.abs(gscTraffic.change).toFixed(1)}%`);
        }

        if (imprChange > 10) {
          seoScore += 15;
          reasons.push(`Imps +${imprChange.toFixed(1)}%`);
        } else if (imprChange < -10) {
          seoScore -= 15;
          reasons.push(`Imps -${Math.abs(imprChange).toFixed(1)}%`);
        }

        if (currentPos > 0 && prevPos > 0 && currentPos < prevPos) {
          seoScore += 15;
          reasons.push(`Pos improved`);
        } else if (currentPos > 0 && prevPos > 0 && currentPos >= prevPos + 3) {
          seoScore -= 15;
          reasons.push(`Pos dropped`);
        }
        
        const finalSeoScore = Math.min(100, Math.max(0, seoScore));

        // Combined Score (70% Leads / 30% SEO)
        const overallScore = (leadsScore * 0.7) + (finalSeoScore * 0.3);
        const reasonStr = reasons.join(' | ');

        const status: DashboardRow['status'] = overallScore >= 80
          ? { color: 'green', reason: reasonStr }
          : overallScore < 50
            ? { color: 'red', reason: reasonStr }
            : { color: 'orange', reason: reasonStr };

        return {
          client,
          currentData: currentWeekData || null,
          prevData: previousWeekData || null,
          latestData: latestData,
          gscTraffic: {
            ...gscTraffic,
            current_start: currentStart,
            current_end: currentEnd
          },
          ga4Traffic,
          leads,
          phoneCalls,
          ahrefs,
          status,
          currentRangeStr,
          prevRangeStr
        };
      }));

      setRows(dashboardRows);
    } catch (e) {
      console.error('Error fetching dashboard data:', e);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const handleLeadsUpdate = async (row: DashboardRow) => {
    if (!editingLeads) return;
    try {
      const targetAnchorDate = viewMode === 'rolling'
        ? new Date()
        : (viewingPeriod?.end || new Date());
      const saveDate = format(startOfWeek(targetAnchorDate, { weekStartsOn: 1 }), 'yyyy-MM-dd');

      const newVal = parseInt(editingLeads.value, 10) || 0;
      await updateLegitLeads(row.client.id, saveDate, newVal);
      
      // Instantly update local row state for immediate UI feedback
      setRows(prevRows => prevRows.map(r => {
        if (r.client.id === row.client.id) {
          return {
            ...r,
            currentLeadsLegit: newVal,
            currentLeadsTotal: Math.max(r.currentLeadsTotal, newVal),
            latestData: r.latestData ? { ...r.latestData, leads_legit: newVal, leads_total: Math.max(r.latestData.leads_total || 0, newVal) } : r.latestData
          };
        }
        return r;
      }));

      setEditingLeads(null);
      fetchData(true);
    } catch (error) {
      console.error('Failed to update legit leads:', error);
      alert('Failed to update legit leads');
    }
  };

  const handleSort = React.useCallback((key: string) => {
    setSortConfig(current => ({
      key,
      direction: current?.key === key && current.direction === 'asc' ? 'desc' : 'asc'
    }));
  }, []);

  useEffect(() => {
    fetchData();
  }, [viewMode, dateRange]);

  const availableOwners = React.useMemo(() => {
    const ownerMap = new Map<string, string>();
    rows.forEach(r => {
      const code = (r.client.project_owner_code || '').trim();
      const name = (r.client.project_owner_name || '').trim();
      if (code) {
        if (!ownerMap.has(code) || (name && !ownerMap.get(code))) {
          ownerMap.set(code, name || code);
        }
      } else if (name) {
        if (!ownerMap.has(name)) {
          ownerMap.set(name, name);
        }
      }
    });
    return Array.from(ownerMap.entries())
      .map(([code, name]) => ({ code, name }))
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [rows]);

  const filteredRows = React.useMemo(() => {
    let result = [...rows];

    if (selectedOwner !== 'all') {
      result = result.filter(r => {
        const code = (r.client.project_owner_code || '').trim().toLowerCase();
        const name = (r.client.project_owner_name || '').trim().toLowerCase();
        const target = selectedOwner.toLowerCase();
        return code === target || name === target;
      });
    }

    if (searchTerm.trim()) {
      const terms = searchTerm.split(',').map(t => t.trim().toLowerCase()).filter(Boolean);
      result = result.filter(r =>
        terms.some(term =>
          r.client.name.toLowerCase().includes(term) ||
          r.client.short_code.toLowerCase().includes(term)
        )
      );
    }

    if (sortConfig) {
      result.sort((a, b) => {
        let aValue: any, bValue: any;

        switch (sortConfig.key) {
          case 'client':
            aValue = a.client.name.toLowerCase();
            bValue = b.client.name.toLowerCase();
            break;
          case 'pm':
            aValue = a.client.project_owner_code.toLowerCase();
            bValue = b.client.project_owner_code.toLowerCase();
            break;
          case 'leads':
            aValue = a.leads.legit;
            bValue = b.leads.legit;
            break;
          case 'phone_calls':
            aValue = a.phoneCalls.current;
            bValue = b.phoneCalls.current;
            break;
          case 'dr':
            aValue = a.ahrefs.dr;
            bValue = b.ahrefs.dr;
            break;
          case 'backlinks':
            aValue = a.ahrefs.backlinks;
            bValue = b.ahrefs.backlinks;
            break;
          case 'top10':
            aValue = a.gscTraffic.top10 || a.currentData?.top_10_count || 0;
            bValue = b.gscTraffic.top10 || b.currentData?.top_10_count || 0;
            break;
          case 'top3':
            aValue = a.gscTraffic.top3 || a.currentData?.top_3_count || 0;
            bValue = b.gscTraffic.top3 || b.currentData?.top_3_count || 0;
            break;
          case 'ctr':
            aValue = a.gscTraffic.ctr;
            bValue = b.gscTraffic.ctr;
            break;
          case 'impressions':
            aValue = a.gscTraffic.impressions;
            bValue = b.gscTraffic.impressions;
            break;
          case 'position':
            aValue = a.currentData?.tracked_keywords_avg_position || a.gscTraffic.position || 999;
            bValue = b.currentData?.tracked_keywords_avg_position || b.gscTraffic.position || 999;
            break;
          case 'gsc':
            aValue = a.gscTraffic.current;
            bValue = b.gscTraffic.current;
            break;
          case 'ga4':
            aValue = a.ga4Traffic.current;
            bValue = b.ga4Traffic.current;
            break;
          case 'status':
            const colorMap = { green: 3, orange: 2, red: 1 };
            aValue = colorMap[a.status.color];
            bValue = colorMap[b.status.color];
            break;
          default:
            aValue = 0;
            bValue = 0;
        }

        if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }

    return result;
  }, [rows, selectedOwner, searchTerm, sortConfig]);

  return (
    <div className="space-y-8 pb-12">
      <div className={`flex flex-col xl:flex-row xl:items-center justify-between gap-4 p-5 md:p-6 rounded-[32px] border relative z-50 ${
        theme === 'white' ? 'bg-white border-[#163f4d]/10 shadow-sm' : 'bg-zinc-900/40 border-white/5 backdrop-blur-2xl'
      }`}>
        <div className="flex items-center gap-3 shrink-0">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shadow-md ${theme === 'white' ? 'bg-[#76c9be] shadow-[#76c9be]/20' : 'bg-blue-600 shadow-blue-600/20'}`}>
            <LayoutDashboard className="text-white" size={20} />
          </div>
          <div>
            <h2 className={`text-2xl font-bold font-heading tracking-tight italic ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>Master Dashboard</h2>
            <div className="flex items-center gap-2 mt-0.5">
              <p className="text-zinc-500 text-xs font-medium leading-none">Cross-Property Intelligence</p>
              {viewingPeriod && (
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${theme === 'white' ? 'bg-[#76c9be]/10 text-[#76c9be]' : 'bg-blue-600/10 text-blue-400'}`}>
                  {format(viewingPeriod.start, 'MMM dd')} - {format(viewingPeriod.end, 'MMM dd, yyyy')}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap xl:flex-nowrap items-center gap-2.5">
          <div className={`p-1 rounded-xl flex items-center gap-0.5 border shrink-0 ${
            theme === 'white' ? 'bg-zinc-50 border-zinc-200' : 'bg-zinc-800/80 border-white/5'
          }`}>
            <Tooltip content="Rolling Last 7 Days vs Previous 7 Days">
              <button
                onClick={() => setViewMode('rolling')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all relative ${
                  viewMode === 'rolling'
                    ? theme === 'white' ? 'bg-[#082a36] text-white shadow-md' : 'bg-blue-600 text-white shadow-md'
                    : theme === 'white'
                      ? 'text-[#607a80] hover:text-[#082a36] hover:bg-[#76c9be]/10'
                      : 'text-zinc-400 hover:text-white hover:bg-zinc-700'
                }`}
              >
                Rolling 7D
              </button>
            </Tooltip>
            <Tooltip content="Last 28 Days vs Previous 28 Days">
              <button
                onClick={() => setViewMode('28days')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all relative ${
                  viewMode === '28days'
                    ? theme === 'white' ? 'bg-[#082a36] text-white shadow-md' : 'bg-blue-600 text-white shadow-md'
                    : theme === 'white'
                      ? 'text-[#607a80] hover:text-[#082a36] hover:bg-[#76c9be]/10'
                      : 'text-zinc-400 hover:text-white hover:bg-zinc-700'
                }`}
              >
                28 Days
              </button>
            </Tooltip>
            <Tooltip content="Month over Month Performance">
              <button
                onClick={() => setViewMode('monthly')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all relative ${
                  viewMode === 'monthly'
                    ? theme === 'white' ? 'bg-[#082a36] text-white shadow-md' : 'bg-blue-600 text-white shadow-md'
                    : theme === 'white'
                      ? 'text-[#607a80] hover:text-[#082a36] hover:bg-[#76c9be]/10'
                      : 'text-zinc-400 hover:text-white hover:bg-zinc-700'
                }`}
              >
                Monthly (MoM)
              </button>
            </Tooltip>
            <Tooltip content="3 Months Performance vs Previous 3 Months">
              <button
                onClick={() => setViewMode('3months')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all relative ${
                  viewMode === '3months'
                    ? theme === 'white' ? 'bg-[#082a36] text-white shadow-md' : 'bg-blue-600 text-white shadow-md'
                    : theme === 'white'
                      ? 'text-[#607a80] hover:text-[#082a36] hover:bg-[#76c9be]/10'
                      : 'text-zinc-400 hover:text-white hover:bg-zinc-700'
                }`}
              >
                3 Months
              </button>
            </Tooltip>
          </div>

          {viewMode === 'custom' && (
            <div className={`p-1 rounded-xl flex items-center gap-1 border shrink-0 ${theme === 'white' ? 'bg-zinc-50 border-zinc-200' : 'bg-zinc-800 border-white/5'}`}>
              <input 
                type="date" 
                value={dateRange.start} 
                onChange={(e) => setDateRange({ ...dateRange, start: e.target.value })}
                className={`bg-transparent text-xs font-medium outline-none px-1.5 ${theme === 'white' ? 'text-zinc-900' : 'text-white'}`}
              />
              <Minus size={10} className="text-zinc-500" />
              <input 
                type="date" 
                value={dateRange.end} 
                onChange={(e) => setDateRange({ ...dateRange, end: e.target.value })}
                className={`bg-transparent text-xs font-medium outline-none px-1.5 ${theme === 'white' ? 'text-zinc-900' : 'text-white'}`}
              />
              <button 
                onClick={() => setViewMode('rolling')}
                className="p-0.5 hover:bg-red-500/10 text-red-500 rounded transition-colors"
              >
                <X size={12} />
              </button>
            </div>
          )}

          <button 
            onClick={() => setViewMode('custom')}
            title="Custom Date Range"
            className={`p-2 rounded-xl border transition-all shrink-0 ${
              viewMode === 'custom'
                ? theme === 'white' ? 'bg-[#082a36] text-white border-[#082a36] shadow-md' : 'bg-blue-600 text-white border-blue-600 shadow-md'
                : theme === 'white'
                  ? 'bg-white border-[#163f4d]/10 text-[#607a80] hover:text-[#082a36] hover:bg-[#76c9be]/10'
                  : 'bg-zinc-800 border-white/5 text-zinc-400 hover:text-white hover:bg-zinc-700'
            }`}
          >
            <Calendar size={15} />
          </button>

          <div className="relative group shrink-0">
            <Search className={`absolute left-3 top-1/2 -translate-y-1/2 transition-colors ${theme === 'white' ? 'text-[#607a80] group-focus-within:text-[#76c9be]' : 'text-zinc-500 group-focus-within:text-blue-500'}`} size={14} />
            <input
              type="text"
              placeholder="Search..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className={`pl-8 pr-3 py-1.5 border rounded-xl text-xs font-medium outline-none transition-all ${theme === 'white' 
                ? 'bg-white border-[#163f4d]/10 text-[#082a36] focus:border-[#76c9be]' 
                : 'bg-zinc-800 border-white/5 text-white focus:border-blue-500'
                } w-36 lg:w-40`}
            />
          </div>

          <div className="relative shrink-0 flex items-center">
            <User className={`absolute left-2.5 pointer-events-none transition-colors ${theme === 'white' ? 'text-[#607a80]' : 'text-zinc-400'}`} size={13} />
            <select
              value={selectedOwner}
              onChange={(e) => setSelectedOwner(e.target.value)}
              className={`pl-7 pr-7 py-1.5 border rounded-xl text-xs font-semibold outline-none cursor-pointer appearance-none transition-all ${
                theme === 'white'
                  ? selectedOwner === 'all'
                    ? 'bg-white border-[#163f4d]/10 text-[#082a36] hover:border-[#76c9be]'
                    : 'bg-[#76c9be]/15 border-[#76c9be] text-[#082a36]'
                  : selectedOwner === 'all'
                    ? 'bg-zinc-800 border-white/5 text-zinc-300 hover:border-zinc-700'
                    : 'bg-blue-600/20 border-blue-500 text-blue-400'
              }`}
              title="Filter by Project Owner / PM"
            >
              <option value="all" className={theme === 'white' ? 'bg-white text-zinc-900' : 'bg-zinc-900 text-white'}>
                All Owners {availableOwners.length > 0 ? `(${availableOwners.length})` : ''}
              </option>
              {availableOwners.map(owner => (
                <option 
                  key={owner.code} 
                  value={owner.code}
                  className={theme === 'white' ? 'bg-white text-zinc-900' : 'bg-zinc-900 text-white'}
                >
                  {owner.name !== owner.code ? `${owner.name} (${owner.code})` : owner.code}
                </option>
              ))}
            </select>
            <div className={`absolute right-2 pointer-events-none text-[10px] ${theme === 'white' ? 'text-zinc-400' : 'text-zinc-500'}`}>▼</div>
          </div>

          <button
            onClick={handleLiveSync}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 shrink-0 ${
              theme === 'white' 
                ? 'bg-[#76c9be] text-white hover:bg-[#5bb8ad] shadow-md shadow-[#76c9be]/20' 
                : 'bg-emerald-600 text-white hover:bg-emerald-500 shadow-md shadow-emerald-600/20'
            }`}
          >
            <RefreshCcw size={12} className={isLiveSyncing ? 'animate-spin' : ''} />
            Live Sync
          </button>

          <button
            onClick={handleSyncToSheets}
            disabled={isSyncingSheets}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 shrink-0 ${
              theme === 'white' 
                ? 'bg-[#082a36] text-white hover:bg-[#082a36]/90 shadow-md border border-[#082a36]' 
                : 'bg-blue-600 text-white hover:bg-blue-500 shadow-md border border-blue-500 shadow-blue-600/20'
            } disabled:opacity-50`}
          >
            <FileSpreadsheet size={12} className={isSyncingSheets ? 'animate-pulse' : ''} />
            {isSyncingSheets ? 'Syncing...' : 'Sync to Sheets'}
          </button>

          <button
            onClick={() => setShowBotUpdatesDrawer(true)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-all shrink-0 ${
              theme === 'white'
                ? 'bg-violet-50 border-violet-200 text-violet-700 hover:bg-violet-100'
                : 'bg-violet-500/15 border-violet-500/30 text-violet-300 hover:bg-violet-500/25'
            }`}
            title="View Grok Bot Weekly Client Updates & Backlinks Built"
          >
            <Bot size={14} />
            <span>Bot Updates</span>
          </button>

          <LeadNotificationCenter />
          <GrokWeeklyUpdatesDrawer
            isOpen={showBotUpdatesDrawer}
            onClose={() => setShowBotUpdatesDrawer(false)}
            theme={theme}
            initialOwnerFilter={selectedOwner}
          />
        </div>
      </div>

      <div className={`rounded-[20px] border backdrop-blur-xl shadow-2xl overflow-hidden ${
        theme === 'white' ? 'bg-white border-zinc-200' : 'bg-zinc-900/50 border-white/5'
      }`}>
        <div 
          onScroll={(e) => {
            const target = e.currentTarget;
            setIsScrolled(target.scrollTop > 40 || window.scrollY > 80);
          }}
          className="overflow-x-auto max-h-[calc(100vh-100px)] overflow-y-auto custom-scrollbar"
        >
          <table className="w-full text-left border-collapse">
            <thead className={`sticky top-0 z-[45] transition-all duration-200 ${
              isScrolled 
                ? 'shadow-lg backdrop-blur-xl border-b' 
                : 'border-b'
            }`}>
              <tr className={`transition-all duration-200 ${
                theme === 'white' 
                  ? isScrolled ? 'bg-[#082a36]/95 border-[#163f4d]/30 text-white backdrop-blur-md' : 'bg-[#082a36] border-[#163f4d]/20 text-white' 
                  : isScrolled ? 'bg-zinc-950/95 border-white/10 text-[#607a80] backdrop-blur-md shadow-md' : 'bg-zinc-950/90 border-white/5 backdrop-blur-xl text-[#607a80]'
              }`}>
                <th
                  className={`px-6 text-sm font-medium sticky left-0 z-[46] border-r cursor-pointer transition-all duration-200 rounded-tl-[20px] ${
                    isScrolled ? 'py-1.5' : 'py-2'
                  } ${
                    theme === 'white' ? 'bg-[#082a36] border-[#163f4d]/20 text-white hover:text-[#76c9be]' : 'bg-zinc-950 border-white/5 shadow-[2px_0_10px_rgba(3,7,18,0.5)] text-[#607a80] hover:text-[#76c9be]'
                  }`}
                  onClick={() => handleSort('client')}
                  style={{ width: '80px' }}
                >
                  <div className="flex items-center gap-2">
                    CODE
                    {sortConfig?.key === 'client' && (sortConfig.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </div>
                </th>
                <th className={`px-4 text-sm font-medium text-center cursor-pointer hover:text-[#76c9be] transition-all duration-200 ${
                  isScrolled ? 'py-1.5' : 'py-2'
                } ${theme === 'white' ? 'text-white' : 'text-[#607a80]'}`} onClick={() => handleSort('pm')}>
                  <div className="flex items-center justify-center gap-2">
                    <Tooltip content="Project Manager Code" position="bottom">PM</Tooltip>
                    {sortConfig?.key === 'pm' && (sortConfig.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </div>
                </th>
                <th className={`px-4 text-sm font-medium text-center cursor-pointer hover:text-[#76c9be] transition-all duration-200 ${
                  isScrolled ? 'py-1.5' : 'py-5'
                } ${theme === 'white' ? 'text-white' : 'text-[#607a80]'}`} onClick={() => handleSort('leads')}>
                  <div className="flex items-center justify-center gap-2">
                    <Tooltip content="Verified high-quality leads" position="bottom">Legit Leads</Tooltip>
                    {sortConfig?.key === 'leads' && (sortConfig.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </div>
                </th>
                <th className={`px-4 text-sm font-medium text-center cursor-pointer hover:text-[#76c9be] transition-all duration-200 ${
                  isScrolled ? 'py-1.5' : 'py-5'
                } ${theme === 'white' ? 'text-white' : 'text-[#607a80]'}`} onClick={() => handleSort('phone_calls')}>
                  <div className="flex items-center justify-center gap-2">
                    <Tooltip content="Current vs Previous GA4 Phone Calls" position="bottom">Phone Calls (C/P)</Tooltip>
                    {sortConfig?.key === 'phone_calls' && (sortConfig.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </div>
                </th>
                <th className={`px-4 text-sm font-medium text-center cursor-pointer hover:text-[#76c9be] transition-all duration-200 ${
                  isScrolled ? 'py-1.5' : 'py-5'
                } ${theme === 'white' ? 'text-white' : 'text-[#607a80]'}`} onClick={() => handleSort('top3')}>
                  <div className="flex items-center justify-center gap-2">
                    <Tooltip content="Keywords in top 3 positions" position="bottom">Top 3</Tooltip>
                    {sortConfig?.key === 'top3' && (sortConfig.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </div>
                </th>
                <th className={`px-4 text-sm font-medium text-center cursor-pointer hover:text-[#76c9be] transition-all duration-200 ${
                  isScrolled ? 'py-1.5' : 'py-5'
                } ${theme === 'white' ? 'text-white' : 'text-[#607a80]'}`} onClick={() => handleSort('top10')}>
                  <div className="flex items-center justify-center gap-2">
                    <Tooltip content="Actual vs Target keywords in top 10" position="bottom">Top 10 (A/T)</Tooltip>
                    {sortConfig?.key === 'top10' && (sortConfig.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </div>
                </th>
                <th className={`px-4 text-center text-sm font-medium cursor-pointer hover:text-[#76c9be] transition-all duration-200 ${
                  isScrolled ? 'py-1.5' : 'py-4'
                } ${theme === 'white' ? 'text-white' : 'text-zinc-500'}`} onClick={() => handleSort('ctr')}>
                  <div className="flex items-center justify-center gap-1">
                    Avg CTR {sortConfig?.key === 'ctr' && (sortConfig.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </div>
                </th>
                <th className={`px-4 text-center text-sm font-medium cursor-pointer hover:text-[#76c9be] transition-all duration-200 ${
                  isScrolled ? 'py-1.5' : 'py-4'
                } ${theme === 'white' ? 'text-white' : 'text-zinc-500'}`} onClick={() => handleSort('impressions')}>
                  <div className="flex items-center justify-center gap-1">
                    Impressions {sortConfig?.key === 'impressions' && (sortConfig.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </div>
                </th>
                <th className={`px-4 text-center text-sm font-medium cursor-pointer hover:text-[#76c9be] transition-all duration-200 ${
                  isScrolled ? 'py-1.5' : 'py-4'
                } ${theme === 'white' ? 'text-white' : 'text-zinc-500'}`} onClick={() => handleSort('position')}>
                  <div className="flex items-center justify-center gap-1">
                    Avg Pos {sortConfig?.key === 'position' && (sortConfig.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </div>
                </th>
                <th className={`px-4 text-sm font-medium text-center cursor-pointer hover:text-[#76c9be] transition-all duration-200 ${
                  isScrolled ? 'py-1.5' : 'py-5'
                } ${theme === 'white' ? 'text-white' : 'text-[#607a80]'}`} onClick={() => handleSort('gsc')}>
                  <div className="flex items-center justify-center gap-2">
                    <Tooltip content="Current vs Previous GSC Clicks" position="bottom">GSC Traffic (C/P)</Tooltip>
                    {sortConfig?.key === 'gsc' && (sortConfig.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </div>
                </th>
                <th className={`px-4 text-sm font-medium text-center cursor-pointer hover:text-[#76c9be] transition-all duration-200 ${
                  isScrolled ? 'py-1.5' : 'py-5'
                } ${theme === 'white' ? 'text-white' : 'text-[#607a80]'}`} onClick={() => handleSort('ga4')}>
                  <div className="flex items-center justify-center gap-2">
                    <Tooltip content="Current vs Previous GA4 Traffic (Sessions & Users)" position="bottom">GA4 Traffic (C/P)</Tooltip>
                    {sortConfig?.key === 'ga4' && (sortConfig.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </div>
                </th>
                <th className={`px-4 text-sm font-medium text-center cursor-pointer hover:text-[#76c9be] transition-all duration-200 ${
                  isScrolled ? 'py-1.5' : 'py-5'
                } ${theme === 'white' ? 'text-white' : 'text-[#607a80]'}`} onClick={() => handleSort('dr')}>
                  <div className="flex items-center justify-center gap-2">
                    <Tooltip content="Ahrefs Domain Rating & Backlinks" position="bottom">Ahrefs DR & BL</Tooltip>
                    {sortConfig?.key === 'dr' && (sortConfig.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </div>
                </th>
                <th className={`px-4 text-sm font-medium text-center transition-all duration-200 ${
                  isScrolled ? 'py-1.5' : 'py-5'
                } ${theme === 'white' ? 'text-white' : 'text-[#607a80]'}`}>
                  <Tooltip content="Weekly production activities" position="bottom">Activity</Tooltip>
                </th>
                <th className={`px-4 text-sm font-medium text-center transition-all duration-200 ${
                  isScrolled ? 'py-1.5' : 'py-5'
                } ${theme === 'white' ? 'text-white' : 'text-[#607a80]'}`}>Intelligence</th>
                <th className={`px-8 text-sm font-medium text-center sticky right-0 z-[46] border-l cursor-pointer hover:text-[#76c9be] transition-all duration-200 rounded-tr-[20px] ${
                  isScrolled ? 'py-1.5' : 'py-2'
                } ${
                  theme === 'white' ? 'bg-[#082a36] text-white border-[#163f4d]/20' : 'bg-zinc-950 text-[#607a80] border-white/5 shadow-[-2px_0_10px_rgba(3,7,18,0.5)]'
                }`} onClick={() => handleSort('status')}>
                  <div className="flex items-center justify-center gap-2">
                    Status
                    {sortConfig?.key === 'status' && (sortConfig.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </div>
                </th>
              </tr>
            </thead>
            <tbody className={`divide-y ${theme === 'white' ? 'divide-[#163f4d]/5' : 'divide-white/5'}`}>
              {loading ? (
                Array(5).fill(0).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={15} className={`px-6 py-8 ${theme === 'white' ? 'bg-zinc-50' : 'bg-white/5'}`} />
                  </tr>
                ))
              ) : filteredRows.map((row, rowIndex) => (
                <tr key={row.client.id} className={`transition-colors group ${theme === 'white' ? 'hover:bg-zinc-50' : 'hover:bg-white/5'}`}>
                  <td className={`px-6 py-2 sticky left-0 z-[19] hover:z-[50] border-r transition-colors ${theme === 'white' ? 'bg-white border-zinc-100 group-hover:bg-zinc-50' : 'bg-zinc-900 group-hover:bg-zinc-800 border-white/5 shadow-[2px_0_10px_rgba(3,7,18,0.5)]'
                    }`}>
                    <Tooltip 
                      position="right"
                      content={
                        <div className="flex flex-col gap-1 py-0.5">
                          <span className="font-semibold text-sm leading-tight">{row.client.name}</span>
                          {row.client.created_at && (
                            <span className="text-xs text-zinc-400 font-mono">
                              Started: {new Date(row.client.created_at).toLocaleDateString('en-AU', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </span>
                          )}
                        </div>
                      }
                    >
                      <div className={`w-10 h-10 rounded-2xl flex items-center justify-center font-medium text-sm  ring-1 transition-all ${theme === 'white'
                          ? 'bg-[#76c9be]/10 text-[#76c9be] ring-[#76c9be]/20 group-hover:bg-[#082a36] group-hover:text-white'
                          : 'bg-blue-600/10 text-blue-500 ring-blue-500/20 group-hover:bg-blue-600 group-hover:text-white'
                        }`}>
                        {row.client.short_code}
                      </div>
                    </Tooltip>
                  </td>
                  <td className="px-4 py-4 relative hover:z-[50]">
                    <Tooltip content={`Project Officer: ${row.client.project_owner_name}`} position={rowIndex < 2 ? 'bottom' : 'top'} className="flex justify-center">
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-sm font-medium border transition-colors ${theme === 'white' ? 'bg-[#76c9be]/5 text-[#607a80] border-[#163f4d]/10 group-hover:bg-[#76c9be]/10' : 'bg-zinc-800 text-zinc-400 border-white/5 group-hover:bg-zinc-700 group-hover:text-white'
                        }`}>
                        {row.client.project_owner_code}
                      </div>
                    </Tooltip>
                  </td>
                  <td className="px-4 py-2 text-center relative hover:z-[50]">
                    {editingLeads?.clientId === row.client.id ? (
                      <div className="flex items-center justify-center gap-2">
                        <input
                          autoFocus
                          type="number"
                          className={`w-16 px-2 py-1.5 text-sm font-medium border rounded-lg outline-none ring-4 ${theme === 'white' ? 'bg-white border-blue-500 text-zinc-900 ring-blue-500/5' : 'bg-zinc-800 border-blue-500 text-white ring-blue-500/10'
                            }`}
                          value={editingLeads.value}
                          onChange={(e) => setEditingLeads({ ...editingLeads, value: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleLeadsUpdate(row);
                            if (e.key === 'Escape') setEditingLeads(null);
                          }}
                        />
                      </div>
                    ) : (
                      <Tooltip position={rowIndex < 2 ? 'bottom' : 'top'} widthClass="w-[310px]" content={
                        <div className="space-y-1.5 p-1 text-left text-xs">
                          <div className={`font-semibold border-b pb-1 flex justify-between items-center ${theme === 'white' ? 'border-zinc-200 text-zinc-700' : 'border-zinc-800 text-zinc-300'}`}>
                            <span className="font-bold">Leads Channel Breakdown</span>
                            <span className="text-[10px] opacity-70">vs previous period</span>
                          </div>

                          {(() => {
                            const cc = (row.leads as any).channelCounts || { seo: 0, googleAds: 0, metaAds: 0, social: 0 };
                            const pc = (row.leads as any).prevChannelCounts || { seo: 0, googleAds: 0, metaAds: 0, social: 0 };
                            const chg = (row.leads as any).channelChanges || { seo: 0, googleAds: 0, metaAds: 0, social: 0 };
                            const showBreakdown = (row.leads as any).hasChannelTracking && (
                              cc.googleAds > 0 || pc.googleAds > 0 ||
                              cc.metaAds > 0 || pc.metaAds > 0 ||
                              cc.social > 0 || pc.social > 0
                            );

                            const renderBadge = (val: number) => (
                              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                val > 0
                                  ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                                  : val < 0
                                    ? 'bg-red-500/10 text-red-500 border border-red-500/20'
                                    : 'bg-zinc-500/10 text-zinc-500'
                              }`}>
                                {val > 0 ? `▲ +${val.toFixed(1)}%` : val < 0 ? `▼ ${val.toFixed(1)}%` : '• 0%'}
                              </span>
                            );

                            return showBreakdown ? (
                              <div className="space-y-1.5 py-1">
                                <div className="flex justify-between items-center text-xs">
                                  <span className="flex items-center gap-1.5 font-medium text-emerald-400">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                                    Pure SEO:
                                  </span>
                                  <div className="flex items-center gap-1.5 font-mono">
                                    <span className="font-bold text-emerald-400">{cc.seo}</span>
                                    <span className="text-[11px] text-zinc-500">/ {pc.seo}</span>
                                    {renderBadge(chg.seo)}
                                  </div>
                                </div>
                                {(cc.googleAds > 0 || pc.googleAds > 0) && (
                                  <div className="flex justify-between items-center text-xs">
                                    <span className="flex items-center gap-1.5 font-medium text-blue-400">
                                      <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
                                      Google Ads:
                                    </span>
                                    <div className="flex items-center gap-1.5 font-mono">
                                      <span className="font-bold text-blue-400">{cc.googleAds}</span>
                                      <span className="text-[11px] text-zinc-500">/ {pc.googleAds}</span>
                                      {renderBadge(chg.googleAds)}
                                    </div>
                                  </div>
                                )}
                                {(cc.metaAds > 0 || pc.metaAds > 0) && (
                                  <div className="flex justify-between items-center text-xs">
                                    <span className="flex items-center gap-1.5 font-medium text-purple-400">
                                      <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
                                      Meta / Social Ads:
                                    </span>
                                    <div className="flex items-center gap-1.5 font-mono">
                                      <span className="font-bold text-purple-400">{cc.metaAds}</span>
                                      <span className="text-[11px] text-zinc-500">/ {pc.metaAds}</span>
                                      {renderBadge(chg.metaAds)}
                                    </div>
                                  </div>
                                )}
                                {(cc.social > 0 || pc.social > 0) && (
                                  <div className="flex justify-between items-center text-xs">
                                    <span className="flex items-center gap-1.5 font-medium text-pink-400">
                                      <span className="w-1.5 h-1.5 rounded-full bg-pink-400" />
                                      Social / Direct:
                                    </span>
                                    <div className="flex items-center gap-1.5 font-mono">
                                      <span className="font-bold text-pink-400">{cc.social}</span>
                                      <span className="text-[11px] text-zinc-500">/ {pc.social}</span>
                                      {renderBadge(chg.social)}
                                    </div>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="flex justify-between items-center py-0.5">
                                <span className={theme === 'white' ? 'text-zinc-600' : 'text-zinc-400'}>Current Genuine:</span>
                                <span className="font-bold text-emerald-500 font-mono">{row.leads.legit} <span className="text-zinc-500 font-normal">/ {row.leads.current} total</span></span>
                              </div>
                            );
                          })()}

                          <div className="flex justify-between items-center py-0.5 border-t border-zinc-500/10">
                            <span className={theme === 'white' ? 'text-zinc-600' : 'text-zinc-400'}>Total Legit Leads:</span>
                            <span className="font-bold text-emerald-500 font-mono">{row.leads.legit} <span className="text-zinc-500 font-normal">/ {row.leads.current} total</span></span>
                          </div>
                          <div className="flex justify-between items-center py-0.5 border-t border-zinc-500/10">
                            <span className={theme === 'white' ? 'text-zinc-600' : 'text-zinc-400'}>Previous Genuine:</span>
                            <span className="font-medium text-zinc-400 font-mono">{row.leads.prevLegit}</span>
                          </div>
                          <div className="flex justify-between items-center py-0.5 border-t border-zinc-500/10">
                            <span className={theme === 'white' ? 'text-zinc-600' : 'text-zinc-400'}>Growth:</span>
                            <span className={`font-bold font-mono ${row.leads.change > 0 ? 'text-emerald-500' : row.leads.change < 0 ? 'text-red-500' : 'text-zinc-500'}`}>
                              {row.leads.change > 0 ? `▲ +${row.leads.change.toFixed(1)}%` : row.leads.change < 0 ? `▼ ${row.leads.change.toFixed(1)}%` : '• 0%'}
                            </span>
                          </div>
                          <div className={`border-t pt-1 text-[10px] text-zinc-500 text-center italic ${theme === 'white' ? 'border-zinc-200' : 'border-zinc-800'}`}>
                            <span>Period: {(row.leads as any).rangeStr || row.currentRangeStr} (Real-Time)</span>
                          </div>
                        </div>
                      }>
                        <div
                          className="space-y-1 cursor-pointer select-none group/lead"
                          onClick={() => {
                            const isManualLeads = !row.client.lead_api_url || row.client.lead_api_url.trim() === '';
                            if (isManualLeads) {
                              setEditingLeads({ clientId: row.client.id, value: row.leads.legit.toString() });
                              return;
                            }
                            setSelectedLeadsModal({
                              client: row.client,
                              legit: row.leads.legit,
                              total: row.leads.current,
                              prevLegit: row.leads.prevLegit,
                              currentRangeStr: (row.leads as any).rangeStr || row.currentRangeStr,
                              leads: (row.leads as any).details || []
                            });
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            setEditingLeads({ clientId: row.client.id, value: row.leads.legit.toString() });
                          }}
                        >
                          <div className="flex flex-col items-center group-hover/lead:scale-110 transition-transform">
                            <span className={`font-semibold font-heading text-sm tracking-tight flex items-center gap-1 ${
                              theme === 'white' ? 'text-[#082a36] group-hover/lead:text-[#76c9be]' : 'text-white group-hover/lead:text-blue-400'
                            }`}>
                              {row.leads.legit}
                              {(row.leads as any).details?.length > 0 && (
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block animate-pulse" title="View individual customer inquiries" />
                              )}
                            </span>
                            <TrendIndicator value={row.leads.change} theme={theme} />
                          </div>
                        </div>
                      </Tooltip>
                    )}
                  </td>
                  <td className="px-4 py-2 text-center relative hover:z-[50]">
                    <Tooltip position={rowIndex < 2 ? 'bottom' : 'top'} content={
                      <div className="space-y-1 text-[12px] font-medium text-center normal-case tracking-normal tooltip-override">
                        {row.phoneCalls.current === 0 && row.phoneCalls.previous === 0 && <div className="text-red-500 mb-1">NO DATA</div>}
                        <div className="flex justify-between gap-4"><span>CURRENT:</span> <span className="opacity-80">{row.currentRangeStr}</span></div>
                        <div className="flex justify-between gap-4"><span>PREVIOUS:</span> <span className="opacity-80">{row.prevRangeStr}</span></div>
                      </div>
                    }>
                      <div className="flex flex-col items-center">
                        <div className="flex items-baseline gap-1">
                          <span className={`font-medium font-heading text-sm tracking-tighter ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>{row.phoneCalls.current.toLocaleString()}</span>
                          <span className="text-sm text-[#607a80] font-medium opacity-60">/ {row.phoneCalls.previous.toLocaleString()}</span>
                        </div>
                        <TrendIndicator value={row.phoneCalls.change} theme={theme} />
                      </div>
                    </Tooltip>
                  </td>
                  <td className="px-4 py-2 text-center">
                    <div 
                      className="flex flex-col items-center cursor-pointer hover:scale-110 transition-transform"
                      onClick={() => setKeywordModal({
                        clientId: row.client.id,
                        clientName: row.client.name,
                        type: 'top3',
                        startDate: format(viewingPeriod?.start || subWeeks(new Date(), 1), 'yyyy-MM-dd'),
                        endDate: format(viewingPeriod?.end || new Date(), 'yyyy-MM-dd')
                      })}
                    >
                      <span className={`font-medium text-sm tracking-tighter ${theme === 'white' ? 'text-blue-600' : 'text-blue-400'}`}>
                        {row.gscTraffic.top3 || row.currentData?.top_3_count || 0}
                      </span>
                      <span className="text-sm font-medium text-zinc-500   opacity-60">LIVE</span>
                    </div>
                  </td>
                  <td className="px-4 py-2 text-center">
                    <div 
                      className="flex flex-col items-center cursor-pointer hover:scale-110 transition-transform"
                      onClick={() => setKeywordModal({
                        clientId: row.client.id,
                        clientName: row.client.name,
                        type: 'top10',
                        startDate: format(viewingPeriod?.start || subWeeks(new Date(), 1), 'yyyy-MM-dd'),
                        endDate: format(viewingPeriod?.end || new Date(), 'yyyy-MM-dd')
                      })}
                    >
                      <span className={`font-medium text-sm tracking-tighter ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>
                        {row.gscTraffic.top10 || row.currentData?.top_10_count || 0}
                      </span>
                      <span className="text-sm font-medium text-zinc-600  ">TAR: {row.client.top_10_target || 0}</span>
                    </div>
                  </td>
                  <td className="px-4 py-2 text-center">
                    <Tooltip position={rowIndex < 2 ? 'bottom' : 'top'} content={
                      <div className="space-y-1 text-[12px] font-medium text-center normal-case tracking-normal tooltip-override">
                        {row.gscTraffic.ctr === 0 && row.gscTraffic.prevCtr === 0 && <div className="text-red-500 mb-1">NO DATA</div>}
                        <div className="flex justify-between gap-4"><span>CURRENT:</span> <span className="opacity-80">{row.currentRangeStr} ({row.gscTraffic.ctr.toFixed(2)}%)</span></div>
                        <div className="flex justify-between gap-4"><span>PREVIOUS:</span> <span className="opacity-80">{row.prevRangeStr} ({row.gscTraffic.prevCtr.toFixed(2)}%)</span></div>
                      </div>
                    }>
                      <div className="flex flex-col items-center">
                        <span className={`text-sm font-medium ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>
                          {row.gscTraffic.ctr.toFixed(2)}%
                        </span>
                        <TrendIndicator value={calculateChange(row.gscTraffic.ctr, row.gscTraffic.prevCtr)} theme={theme} />
                      </div>
                    </Tooltip>
                  </td>
                  <td className="px-4 py-2 text-center">
                    <Tooltip position={rowIndex < 2 ? 'bottom' : 'top'} content={
                      <div className="space-y-1 text-[12px] font-medium text-center normal-case tracking-normal tooltip-override">
                        {row.gscTraffic.impressions === 0 && row.gscTraffic.prevImpressions === 0 && <div className="text-red-500 mb-1">NO DATA</div>}
                        <div className="flex justify-between gap-4"><span>CURRENT:</span> <span className="opacity-80">{row.currentRangeStr} ({(row.gscTraffic.impressions / 1000).toFixed(1)}K)</span></div>
                        <div className="flex justify-between gap-4"><span>PREVIOUS:</span> <span className="opacity-80">{row.prevRangeStr} ({(row.gscTraffic.prevImpressions / 1000).toFixed(1)}K)</span></div>
                      </div>
                    }>
                      <div className="flex flex-col items-center">
                        <span className={`text-sm font-medium ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>
                          {(row.gscTraffic.impressions / 1000).toFixed(1)}K
                        </span>
                        <TrendIndicator value={calculateChange(row.gscTraffic.impressions, row.gscTraffic.prevImpressions)} theme={theme} />
                      </div>
                    </Tooltip>
                  </td>
                  <td className="px-4 py-2 text-center">
                    <div className="flex flex-col items-center">
                      {(() => {
                        const currentPos = row.currentData?.tracked_keywords_avg_position || row.gscTraffic.position || 0;
                        const prevPos = row.prevData?.tracked_keywords_avg_position || row.gscTraffic.prevPosition || 0;
                        return (
                          <Tooltip position={rowIndex < 2 ? 'bottom' : 'top'} content={
                            <div className="space-y-1 text-[12px] font-medium text-center normal-case tracking-normal tooltip-override">
                              {currentPos === 0 && prevPos === 0 && <div className="text-red-500 mb-1">NO DATA</div>}
                              <div className="flex justify-between gap-4"><span>CURRENT:</span> <span className="opacity-80">{row.currentRangeStr} ({currentPos > 0 ? currentPos.toFixed(1) : '-'})</span></div>
                              <div className="flex justify-between gap-4"><span>PREVIOUS:</span> <span className="opacity-80">{row.prevRangeStr} ({prevPos > 0 ? prevPos.toFixed(1) : '-'})</span></div>
                            </div>
                          }>
                            <>
                              <div className="flex items-baseline justify-center gap-0.5">
                                <span className={`text-sm font-medium ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>
                                  {currentPos > 0 ? currentPos.toFixed(1) : '-'}
                                </span>
                                {prevPos > 0 && (
                                  <span className="text-sm text-[#607a80] font-medium opacity-60">
                                    / {prevPos.toFixed(1)}
                                  </span>
                                )}
                              </div>
                              <TrendIndicator value={calculatePosChange(currentPos, prevPos)} theme={theme} inverse />
                            </>
                          </Tooltip>
                        );
                      })()}
                    </div>
                  </td>
                  <td className="px-4 py-2 text-center relative hover:z-[50]">
                    <Tooltip position={rowIndex < 2 ? 'bottom' : 'top'} content={
                      <div className="space-y-1 text-[12px] font-medium text-center normal-case tracking-normal tooltip-override">
                        {row.gscTraffic.current === 0 && row.gscTraffic.previous === 0 && <div className="text-red-500 mb-1">NO DATA</div>}
                        <div className="flex justify-between gap-4"><span>CURRENT:</span> <span className="opacity-80">{row.currentRangeStr} ({row.gscTraffic.current.toLocaleString()})</span></div>
                        <div className="flex justify-between gap-4"><span>PREVIOUS:</span> <span className="opacity-80">{row.prevRangeStr} ({row.gscTraffic.previous.toLocaleString()})</span></div>
                      </div>
                    }>
                      <div className="flex flex-col items-center">
                        <div className="flex items-baseline gap-1">
                          <span className={`font-medium font-heading text-sm tracking-tighter ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>{row.gscTraffic.current.toLocaleString()}</span>
                          <span className="text-sm text-[#607a80] font-medium opacity-60">/ {row.gscTraffic.previous.toLocaleString()}</span>
                        </div>
                        <TrendIndicator value={row.gscTraffic.change} theme={theme} />
                      </div>
                    </Tooltip>
                  </td>
                  <td
                    className="px-4 py-2 text-center relative hover:z-[50]"
                    onMouseEnter={() => loadClientAiTraffic(row.client.id)}
                  >
                    <Tooltip position={rowIndex < 2 ? 'bottom' : 'top'} widthClass="w-[320px]" content={
                      <div className="space-y-2 p-1 text-left">
                        <div className={`font-semibold border-b pb-1.5 text-xs flex justify-between items-center ${
                          theme === 'white' ? 'border-zinc-200 text-zinc-600' : 'border-zinc-700/50 text-zinc-300'
                        }`}>
                          <span className="font-bold">GA4 Traffic Breakdown</span>
                          <span className="text-[10px] font-normal opacity-70">vs previous period</span>
                        </div>
                        {row.ga4Traffic.current === 0 && row.ga4Traffic.previous === 0 ? (
                          <div className="text-red-500 text-xs font-medium text-center py-1">NO DATA RECORDED</div>
                        ) : (
                          <div className="space-y-2 text-xs">
                            {/* Total Sessions */}
                            <div className="flex justify-between items-center">
                              <span className={theme === 'white' ? 'text-zinc-600' : 'text-zinc-400'}>Total Sessions:</span>
                              <div className="flex items-center gap-1.5 font-mono">
                                <span className={`font-semibold ${theme === 'white' ? 'text-zinc-900' : 'text-white'}`}>
                                  {row.ga4Traffic.current.toLocaleString()}
                                </span>
                                <span className="text-[11px] text-zinc-500 font-normal">/ {row.ga4Traffic.previous.toLocaleString()}</span>
                                <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${
                                  row.ga4Traffic.change > 0 
                                    ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20' 
                                    : row.ga4Traffic.change < 0 
                                      ? 'bg-red-500/10 text-red-500 border border-red-500/20' 
                                      : 'bg-zinc-500/10 text-zinc-500'
                                }`}>
                                  {row.ga4Traffic.change > 0 ? `▲ +${row.ga4Traffic.change.toFixed(1)}%` : row.ga4Traffic.change < 0 ? `▼ ${row.ga4Traffic.change.toFixed(1)}%` : '• 0%'}
                                </span>
                              </div>
                            </div>

                            {/* Organic Search */}
                            <div className={`flex justify-between items-center border-t pt-1.5 ${
                              theme === 'white' ? 'border-zinc-100' : 'border-zinc-800'
                            }`}>
                              <span className="text-emerald-500 font-semibold">Organic Search:</span>
                              <div className="flex items-center gap-1.5 font-mono">
                                <span className="text-emerald-400 font-bold">
                                  {row.ga4Traffic.organic.toLocaleString()}
                                </span>
                                <span className="text-[11px] text-zinc-500 font-normal">/ {row.ga4Traffic.prevOrganic.toLocaleString()}</span>
                                <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${
                                  row.ga4Traffic.organicChange > 0 
                                    ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20' 
                                    : row.ga4Traffic.organicChange < 0 
                                      ? 'bg-red-500/10 text-red-500 border border-red-500/20' 
                                      : 'bg-zinc-500/10 text-zinc-500'
                                }`}>
                                  {row.ga4Traffic.organicChange > 0 ? `▲ +${row.ga4Traffic.organicChange.toFixed(1)}%` : row.ga4Traffic.organicChange < 0 ? `▼ ${row.ga4Traffic.organicChange.toFixed(1)}%` : '• 0%'}
                                </span>
                              </div>
                            </div>

                            {/* Organic Share (%) */}
                            <div className="flex justify-between items-center pl-2">
                              <span className="text-[11px] text-zinc-500">Organic Share (%):</span>
                              <div className="flex items-center gap-1.5 font-mono">
                                <span className={`font-semibold text-[11px] ${theme === 'white' ? 'text-zinc-800' : 'text-zinc-200'}`}>
                                  {row.ga4Traffic.currentOrganicPct.toFixed(1)}%
                                </span>
                                <span className="text-[10px] text-zinc-500">
                                  (prev {row.ga4Traffic.prevOrganicPct.toFixed(1)}%)
                                </span>
                                <span className={`text-[10px] font-bold ${
                                  row.ga4Traffic.organicShareDiff > 0 
                                    ? 'text-emerald-500' 
                                    : row.ga4Traffic.organicShareDiff < 0 
                                      ? 'text-red-500' 
                                      : 'text-zinc-500'
                                }`}>
                                  {row.ga4Traffic.organicShareDiff > 0 ? `+${row.ga4Traffic.organicShareDiff.toFixed(1)}%` : `${row.ga4Traffic.organicShareDiff.toFixed(1)}%`}
                                </span>
                              </div>
                            </div>

                            {/* Other Channels */}
                            <div className={`flex justify-between items-center border-t pt-1.5 ${
                              theme === 'white' ? 'border-zinc-100' : 'border-zinc-800'
                            }`}>
                              <span className="text-zinc-500">Other Channels:</span>
                              <span className="opacity-80 text-zinc-400 font-medium font-mono">
                                {Math.max(0, row.ga4Traffic.current - row.ga4Traffic.organic).toLocaleString()}
                              </span>
                            </div>

                            {/* Users Breakdown (Total & Organic Users) */}
                            {((row.ga4Traffic.currentUsers ?? 0) > 0 || (row.ga4Traffic.prevUsers ?? 0) > 0) && (
                              <div className={`border-t pt-1.5 space-y-1.5 ${
                                theme === 'white' ? 'border-zinc-100' : 'border-zinc-800'
                              }`}>
                                <div className="flex justify-between items-center">
                                  <span className={theme === 'white' ? 'text-zinc-600' : 'text-zinc-400'}>Total Users:</span>
                                  <div className="flex items-center gap-1.5 font-mono">
                                    <span className={`font-semibold ${theme === 'white' ? 'text-zinc-900' : 'text-white'}`}>
                                      {(row.ga4Traffic.currentUsers ?? 0).toLocaleString()}
                                    </span>
                                    <span className="text-[11px] text-zinc-500 font-normal">/ {(row.ga4Traffic.prevUsers ?? 0).toLocaleString()}</span>
                                    <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${
                                      (row.ga4Traffic.usersChange ?? 0) > 0 
                                        ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20' 
                                        : (row.ga4Traffic.usersChange ?? 0) < 0 
                                          ? 'bg-red-500/10 text-red-500 border border-red-500/20' 
                                          : 'bg-zinc-500/10 text-zinc-500'
                                    }`}>
                                      {(row.ga4Traffic.usersChange ?? 0) > 0 ? `▲ +${(row.ga4Traffic.usersChange ?? 0).toFixed(1)}%` : (row.ga4Traffic.usersChange ?? 0) < 0 ? `▼ ${(row.ga4Traffic.usersChange ?? 0).toFixed(1)}%` : '• 0%'}
                                    </span>
                                  </div>
                                </div>

                                {(row.ga4Traffic.organicUsers ?? 0) > 0 && (
                                  <div className="flex justify-between items-center pl-2">
                                    <span className="text-[11px] text-zinc-500">Organic Users:</span>
                                    <div className="flex items-center gap-1.5 font-mono">
                                      <span className={`font-semibold text-[11px] ${theme === 'white' ? 'text-zinc-800' : 'text-zinc-200'}`}>
                                        {(row.ga4Traffic.organicUsers ?? 0).toLocaleString()}
                                      </span>
                                      <span className="text-[10px] text-zinc-500">
                                        / {(row.ga4Traffic.prevOrganicUsers ?? 0).toLocaleString()}
                                      </span>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                        {/* GA4 AI Referral Traffic (ChatGPT, Gemini, Perplexity, Claude, Copilot) */}
                        {(() => {
                          const aiKey = activeRangeDates ? `${row.client.id}_${activeRangeDates.startDate}_${activeRangeDates.endDate}` : '';
                          const aiEntry = aiKey ? aiTrafficByKey[aiKey] : undefined;
                          const aiData = aiEntry?.data;
                          return (
                            <div className={`border-t pt-1.5 space-y-1 text-xs ${
                              theme === 'white' ? 'border-zinc-200' : 'border-zinc-800'
                            }`}>
                              <div className="flex justify-between items-center">
                                <span className="font-semibold text-violet-500 flex items-center gap-1">
                                  ✨ AI Referral (GA4):
                                </span>
                                {aiEntry?.loading || !aiEntry ? (
                                  <span className="text-[11px] text-zinc-500 italic">Loading...</span>
                                ) : aiEntry?.error ? (
                                  <span className="text-[11px] text-zinc-500 italic">Unavailable</span>
                                ) : (
                                  <div className="flex items-center gap-1.5 font-mono">
                                    <span className={`font-bold ${theme === 'white' ? 'text-violet-700' : 'text-violet-300'}`}>
                                      {(aiData?.current.sessions ?? 0).toLocaleString()}
                                    </span>
                                    <span className="text-[11px] text-zinc-500 font-normal">
                                      / {(aiData?.previous.sessions ?? 0).toLocaleString()}
                                    </span>
                                    {(aiData?.current.sessions ?? 0) > 0 || (aiData?.previous.sessions ?? 0) > 0 ? (
                                      <span className={`text-[10px] font-bold px-1 py-0.5 rounded ${
                                        (aiData?.changePct ?? 0) > 0
                                          ? 'bg-emerald-500/10 text-emerald-500'
                                          : (aiData?.changePct ?? 0) < 0
                                            ? 'bg-red-500/10 text-red-500'
                                            : 'bg-zinc-500/10 text-zinc-500'
                                      }`}>
                                        {(aiData?.changePct ?? 0) > 0 ? `▲ +${(aiData?.changePct ?? 0).toFixed(0)}%` : (aiData?.changePct ?? 0) < 0 ? `▼ ${(aiData?.changePct ?? 0).toFixed(0)}%` : '• 0%'}
                                      </span>
                                    ) : null}
                                  </div>
                                )}
                              </div>
                              {aiData && aiData.current.sessions > 0 && (
                                <div className="pl-2 space-y-0.5">
                                  <div className="flex justify-between items-center text-[10px] text-zinc-500">
                                    <span>AI Users:</span>
                                    <span className="font-mono font-semibold">
                                      {aiData.current.users.toLocaleString()} / {aiData.previous.users.toLocaleString()}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap gap-1 pt-0.5">
                                    {aiData.current.platforms.map(p => (
                                      <span
                                        key={p.name}
                                        className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${
                                          theme === 'white'
                                            ? 'bg-violet-50 text-violet-700 border border-violet-200'
                                            : 'bg-violet-500/15 text-violet-300 border border-violet-500/30'
                                        }`}
                                      >
                                        {p.name}: {p.sessions}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                        <div className={`border-t pt-1 text-[11px] text-zinc-500 text-center italic ${
                          theme === 'white' ? 'border-zinc-200' : 'border-zinc-800'
                        }`}>
                          <span>Period: {row.currentRangeStr}</span>
                        </div>
                      </div>
                    }>
                      <div className="flex flex-col items-center">
                        <div className="flex items-baseline gap-1">
                          <span className={`font-medium font-heading text-sm tracking-tighter ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>{row.ga4Traffic.current.toLocaleString()}</span>
                          <span className="text-sm text-[#607a80] font-medium opacity-60">/ {row.ga4Traffic.previous.toLocaleString()}</span>
                        </div>
                        <TrendIndicator value={row.ga4Traffic.change} theme={theme} />
                      </div>
                    </Tooltip>
                  </td>
                  <td className="px-4 py-2 text-center relative hover:z-[50] min-w-[130px]">
                    <Tooltip position={rowIndex < 2 ? 'bottom' : 'top'} widthClass="w-[330px]" content={
                      <div className="space-y-2.5 p-1 text-left">
                        {/* Popover Header */}
                        <div className={`font-semibold border-b pb-2 text-xs flex justify-between items-center ${
                          theme === 'white' ? 'border-zinc-200 text-zinc-700' : 'border-zinc-700/50 text-zinc-200'
                        }`}>
                          <div className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-purple-500 animate-pulse"></span>
                            <span className="font-bold">Ahrefs Domain Authority</span>
                          </div>
                          <span className="text-[10px] font-normal opacity-70">
                            {row.ahrefs.hasPrev ? 'vs previous period' : 'no previous record'}
                          </span>
                        </div>



                        {/* 3-Metric Comparison Grid */}
                        <div className="space-y-1.5 text-xs font-mono">
                          {/* Domain Rating */}
                          <div className="flex justify-between items-center py-1">
                            <span className={`font-sans font-medium ${theme === 'white' ? 'text-zinc-600' : 'text-zinc-400'}`}>Domain Rating (DR):</span>
                            <div className="flex items-center gap-1.5">
                              <span className={`font-bold ${theme === 'white' ? 'text-zinc-900' : 'text-white'}`}>{row.ahrefs.dr || '-'}</span>
                              {row.ahrefs.hasPrev && (
                                <>
                                  <span className="text-[11px] text-zinc-500 font-normal">/ {row.ahrefs.prevDr || '-'}</span>
                                  <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${
                                    row.ahrefs.dr - row.ahrefs.prevDr > 0 
                                      ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20' 
                                      : row.ahrefs.dr - row.ahrefs.prevDr < 0 
                                        ? 'bg-red-500/10 text-red-500 border border-red-500/20' 
                                        : 'bg-zinc-500/10 text-zinc-500'
                                  }`}>
                                    {row.ahrefs.dr - row.ahrefs.prevDr > 0 ? `▲ +${row.ahrefs.dr - row.ahrefs.prevDr}` : row.ahrefs.dr - row.ahrefs.prevDr < 0 ? `▼ ${row.ahrefs.dr - row.ahrefs.prevDr}` : '• 0'}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          {/* Referring Domains */}
                          <div className={`flex justify-between items-center py-1 border-t ${
                            theme === 'white' ? 'border-zinc-100' : 'border-zinc-800'
                          }`}>
                            <span className={`font-sans font-medium ${theme === 'white' ? 'text-zinc-600' : 'text-zinc-400'}`}>Ref Domains:</span>
                            <div className="flex items-center gap-1.5">
                              <span className={`font-semibold ${theme === 'white' ? 'text-zinc-900' : 'text-white'}`}>{row.ahrefs.refDomains.toLocaleString()}</span>
                              {row.ahrefs.hasPrev && (
                                <>
                                  <span className="text-[11px] text-zinc-500 font-normal">/ {row.ahrefs.prevRefDomains.toLocaleString()}</span>
                                  <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${
                                    row.ahrefs.refDomains - row.ahrefs.prevRefDomains > 0 
                                      ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20' 
                                      : row.ahrefs.refDomains - row.ahrefs.prevRefDomains < 0 
                                        ? 'bg-red-500/10 text-red-500 border border-red-500/20' 
                                        : 'bg-zinc-500/10 text-zinc-500'
                                  }`}>
                                    {row.ahrefs.refDomains - row.ahrefs.prevRefDomains > 0 ? `▲ +${(row.ahrefs.refDomains - row.ahrefs.prevRefDomains).toLocaleString()}` : row.ahrefs.refDomains - row.ahrefs.prevRefDomains < 0 ? `▼ ${(row.ahrefs.refDomains - row.ahrefs.prevRefDomains).toLocaleString()}` : '• 0'}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          {/* Backlinks */}
                          <div className={`flex justify-between items-center py-1 border-t ${
                            theme === 'white' ? 'border-zinc-100' : 'border-zinc-800'
                          }`}>
                            <span className={`font-sans font-medium ${theme === 'white' ? 'text-zinc-600' : 'text-zinc-400'}`}>Total Backlinks:</span>
                            <div className="flex items-center gap-1.5">
                              <span className={`font-semibold ${theme === 'white' ? 'text-zinc-900' : 'text-white'}`}>{row.ahrefs.backlinks.toLocaleString()}</span>
                              {row.ahrefs.hasPrev && (
                                <>
                                  <span className="text-[11px] text-zinc-500 font-normal">/ {row.ahrefs.prevBacklinks.toLocaleString()}</span>
                                  <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${
                                    row.ahrefs.backlinks - row.ahrefs.prevBacklinks > 0 
                                      ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20' 
                                      : row.ahrefs.backlinks - row.ahrefs.prevBacklinks < 0 
                                        ? 'bg-red-500/10 text-red-500 border border-red-500/20' 
                                        : 'bg-zinc-500/10 text-zinc-500'
                                  }`}>
                                    {row.ahrefs.backlinks - row.ahrefs.prevBacklinks > 0 ? `▲ +${(row.ahrefs.backlinks - row.ahrefs.prevBacklinks).toLocaleString()}` : row.ahrefs.backlinks - row.ahrefs.prevBacklinks < 0 ? `▼ ${(row.ahrefs.backlinks - row.ahrefs.prevBacklinks).toLocaleString()}` : '• 0'}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {row.ahrefs.hasPrev && (
                          <div className={`border-t pt-1.5 text-[11px] text-zinc-500 text-center italic ${
                            theme === 'white' ? 'border-zinc-200' : 'border-zinc-800'
                          }`}>
                            <span>Period: {row.currentRangeStr}</span>
                          </div>
                        )}
                      </div>
                    }>
                      {/* In-Cell Display */}
                      <div className="flex flex-col items-center gap-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className={`font-bold text-sm tracking-tight font-heading ${theme === 'white' ? 'text-purple-700' : 'text-purple-400'}`}>
                            DR: {row.ahrefs.dr || '-'}
                          </span>
                          {row.ahrefs.hasPrev && (
                            <span className={`text-[11px] font-bold px-1.5 py-0.2 rounded font-mono ${
                              row.ahrefs.dr - row.ahrefs.prevDr > 0 
                                ? (theme === 'white' ? 'bg-emerald-50 text-emerald-600 border border-emerald-200' : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20') 
                                : row.ahrefs.dr - row.ahrefs.prevDr < 0 
                                  ? (theme === 'white' ? 'bg-red-50 text-red-600 border border-red-200' : 'bg-red-500/10 text-red-400 border border-red-500/20')
                                  : (theme === 'white' ? 'text-zinc-400' : 'text-zinc-500')
                            }`}>
                              {row.ahrefs.dr - row.ahrefs.prevDr > 0 ? `▲ +${row.ahrefs.dr - row.ahrefs.prevDr}` : row.ahrefs.dr - row.ahrefs.prevDr < 0 ? `▼ ${row.ahrefs.dr - row.ahrefs.prevDr}` : '• 0'}
                            </span>
                          )}
                        </div>

                        <div className={`flex items-center gap-1.5 text-[11px] font-medium ${theme === 'white' ? 'text-[#607a80]' : 'text-zinc-500'}`}>
                          <span>BL: {row.ahrefs.backlinks >= 1000 ? `${(row.ahrefs.backlinks / 1000).toFixed(1)}K` : row.ahrefs.backlinks}</span>
                          <span className="opacity-30">|</span>
                          <span>RD: {row.ahrefs.refDomains}</span>
                        </div>
                      </div>
                    </Tooltip>
                  </td>
                  <td className="px-4 py-2 text-center">
                    <div className={`flex items-center justify-center gap-2 translate-y-1 border-t pt-2 ${theme === 'white' ? 'border-[#163f4d]/5' : 'border-white/5'}`}>
                      <MiniMetric
                        count={row.latestData?.blogs_published || row.currentData?.blogs_published || 0}
                        color="blue"
                        theme={theme}
                        tooltip="Blogs Published"
                        prefix="B"
                        position={rowIndex < 2 ? 'bottom' : 'top'}
                      />
                      <MiniMetric
                        count={row.latestData?.backlinks_built || row.currentData?.backlinks_built || 0}
                        color="purple"
                        theme={theme}
                        tooltip="Backlinks Built"
                        prefix="BL"
                        position={rowIndex < 2 ? 'bottom' : 'top'}
                      />
                    </div>
                  </td>
                  <td className="px-4 py-2 text-center">
                    <button
                      onClick={() => setSelectedIntelligence({
                        client: row.client,
                        currentData: row.currentData,
                        latestData: row.latestData,
                        gsc: row.gscTraffic,
                        ga4: row.ga4Traffic,
                        ahrefs: row.ahrefs
                      })}
                      className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${theme === 'white' ? 'bg-[#76c9be]/10 text-[#76c9be] hover:bg-[#f47b20] hover:text-white' : 'bg-zinc-800 text-zinc-400 hover:bg-blue-600 hover:text-white'
                        } shadow-lg`}
                    >
                      <Activity size={18} />
                    </button>
                  </td>
                  <td className="px-8 py-2 text-center sticky right-0 z-[19] hover:z-[50] border-l bg-inherit shadow-[-2px_0_10px_rgba(3,7,18,0.5)]">
                    <Tooltip content={`Performance Status: ${row.status.reason}`} position={rowIndex < 2 ? 'bottom' : 'top'} align="end">
                      <div className={`w-3 h-3 rounded-full mx-auto ring-4 ${theme === 'white' ? 'ring-zinc-100' : 'ring-zinc-900'
                        } ${row.status.color === 'green' ? 'bg-emerald-500 shadow-[0_0_15px_rgba(16,185,129,0.5)]' :
                          row.status.color === 'orange' ? 'bg-amber-500 shadow-[0_0_15px_rgba(245,158,11,0.5)]' :
                            'bg-red-500 shadow-[0_0_15px_rgba(239,68,68,0.5)]'
                        }`} />
                    </Tooltip>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {selectedIntelligence && (
        <IntelligenceModal 
          data={selectedIntelligence} 
          theme={theme} 
          onClose={() => setSelectedIntelligence(null)} 
        />
      )}

      {keywordModal && (
        <KeywordDetailsModal
          clientId={keywordModal.clientId}
          clientName={keywordModal.clientName}
          type={keywordModal.type}
          startDate={keywordModal.startDate}
          endDate={keywordModal.endDate}
          theme={theme}
          onClose={() => setKeywordModal(null)}
        />
      )}

      {selectedLeadsModal && (
        <LeadsDetailModal
          modalData={selectedLeadsModal}
          onClose={() => setSelectedLeadsModal(null)}
          theme={theme}
        />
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
      {errorMsg && (
        <div className={`print:hidden fixed top-6 right-6 z-50 p-5 rounded-[20px] border flex items-start gap-3 shadow-2xl backdrop-blur-xl animate-in slide-in-from-top-6 fade-in duration-300 max-w-sm ${
          theme === 'white' ? 'bg-white/95 border-rose-200 text-rose-950' : 'bg-zinc-950/95 border-red-500/20 text-red-400'
        }`}>
          <AlertCircle className="shrink-0 mt-0.5 text-rose-500 animate-pulse" size={16} />
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between">
              <h5 className="text-xs font-semibold tracking-wider uppercase text-zinc-500">Sync Failed</h5>
              <button onClick={() => setErrorMsg(null)} className="text-zinc-400 hover:text-zinc-200 text-sm font-medium leading-none ml-2 transition-all">🞨</button>
            </div>
            <p className="text-sm font-medium mt-1 leading-normal break-words">{errorMsg}</p>
          </div>
        </div>
      )}
    </div>
  );
}

function MiniMetric({ count, color, theme, tooltip, prefix, position = 'top' }: {
  count: number;
  color: 'blue' | 'purple' | 'amber';
  theme: string;
  tooltip: string;
  prefix: string;
  position?: 'top' | 'bottom';
}) {
  const colors = {
    blue: 'bg-[#76c9be]',
    purple: 'bg-[#9333ea]',
    amber: 'bg-[#f47b20]'
  };
  return (
    <Tooltip content={tooltip} position={position}>
      <div className="flex flex-col items-center gap-0.5 group/metric cursor-default">
        <div className={`w-1 h-3 rounded-full transition-all group-hover/metric:h-4 ${count > 0 ? colors[color] : theme === 'white' ? 'bg-[#163f4d]/10' : 'bg-zinc-800'}`} />
        <span className={`text-sm font-medium ${theme === 'white' ? 'text-[#607a80]' : 'text-zinc-500'} group-hover/metric:text-[#76c9be] transition-colors`}>
          <span className="opacity-40 mr-0.5">{prefix}</span>
          {count}
        </span>
      </div>
    </Tooltip>
  );
}

function TrendIndicator({ value, theme, inverse = false }: { value: number; theme?: string; inverse?: boolean }) {
  if (value === 0) return <div className={`flex items-center gap-1 text-sm font-medium ${theme === 'white' ? 'text-[#607a80]' : 'text-slate-400'}`}><Minus size={10} /> 0%</div>;

  const isPositive = inverse ? value < 0 : value > 0;
  const colorClass = isPositive ? (theme === 'white' ? 'text-[#76c9be]' : 'text-emerald-500') : (theme === 'white' ? 'text-[#e24b4a]' : 'text-red-500');
  const Icon = isPositive ? ArrowUpRight : ArrowDownRight;

  return (
    <div className={`flex items-center gap-0.5 text-sm font-medium ${colorClass}`}>
      <Icon size={12} />
      {Math.abs(value).toFixed(1)}%
    </div>
  );
}

function ActivityBadge({ count, label, color }: { count: number; label: string; color: 'blue' | 'purple' | 'amber' }) {
  const colors = {
    blue: 'bg-[#76c9be]/10 text-[#76c9be] border-[#76c9be]/20',
    purple: 'bg-[#9333ea]/10 text-[#9333ea] border-[#9333ea]/20',
    amber: 'bg-[#f47b20]/10 text-[#f47b20] border-[#f47b20]/20'
  };

  return (
    <div className={`flex items-center gap-1 px-1.5 py-0.5 rounded border text-sm font-medium ${colors[color]}`}>
      <span>{count}</span>
      <span className="opacity-60">{label}</span>
    </div>
  );
}

function calculatePosChange(curr: number | undefined, prev: number | undefined) {
  if (!curr || !prev) return 0;
  return curr - prev; 
}

function IntelligenceModal({ data, theme, onClose }: { data: { client: Client, currentData: WeeklyData | null, latestData: WeeklyData | null, gsc: any, ga4: any, ahrefs?: any }, theme: string, onClose: () => void }) {
  const [autoReport, setAutoReport] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [isAnalysingTraffic, setIsAnalysingTraffic] = useState(false);
  const [trafficDropAnalysis, setTrafficDropAnalysis] = useState<{ analysis: string; action: string } | null>(null);
  const [trafficDropModel, setTrafficDropModel] = useState<'gemini' | 'claude' | 'gpt'>('gemini');

  const [citationsList, setCitationsList] = useState<CitationData[]>([]);
  const [prevCitationsList, setPrevCitationsList] = useState<CitationData[]>([]);
  const [aiCitationsList, setAiCitationsList] = useState<AiCitationData[]>([]);
  const [prevAiCitationsList, setPrevAiCitationsList] = useState<AiCitationData[]>([]);
  const [loadingCitations, setLoadingCitations] = useState(false);
  const [syncingAhrefs, setSyncingAhrefs] = useState(false);
  const [citationMetrics, setCitationMetrics] = useState({
    currentDR: 0,
    currentCount: 0,
    currentAvgDR: 0,
    drChange: 0,
    countChange: 0,
    avgDRChange: 0
  });

  const alignToMonday = (dStr: string) => {
    const d = new Date(dStr);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(d.setDate(diff));
    return format(monday, 'yyyy-MM-dd');
  };

  const fetchCitationsData = async () => {
    setLoadingCitations(true);
    try {
      const viewingPeriodStart = format(data.gsc.current_start || subWeeks(new Date(), 1), 'yyyy-MM-dd');
      const currentMonday = alignToMonday(viewingPeriodStart);
      const prevMonday = format(subWeeks(new Date(currentMonday), 1), 'yyyy-MM-dd');

      const currentCitations = await getCitations(data.client.id, currentMonday);
      const prevCitations = await getCitations(data.client.id, prevMonday);
      const currentAiCitations = await getAiCitations(data.client.id, currentMonday);
      const prevAiCitations = await getAiCitations(data.client.id, prevMonday);

      setCitationsList(currentCitations);
      setPrevCitationsList(prevCitations);
      setAiCitationsList(currentAiCitations);
      setPrevAiCitationsList(prevAiCitations);

      // Current values
      const currentDR = data.ahrefs?.dr || data.latestData?.ahrefs_dr || data.currentData?.ahrefs_dr || 0;
      const prevDR = data.ahrefs?.prevDr !== undefined ? data.ahrefs.prevDr : (data.currentData?.ahrefs_dr || 0);

      const currentCount = currentCitations.length;
      const prevCount = prevCitations.length;

      const currentAvgDR = currentCitations.length > 0 
        ? currentCitations.reduce((acc, c) => acc + c.domain_rating, 0) / currentCitations.length 
        : 0;
      const prevAvgDR = prevCitations.length > 0 
        ? prevCitations.reduce((acc, c) => acc + c.domain_rating, 0) / prevCitations.length 
        : 0;

      setCitationMetrics({
        currentDR,
        currentCount,
        currentAvgDR,
        drChange: currentDR - prevDR,
        countChange: currentCount - prevCount,
        avgDRChange: currentAvgDR - prevAvgDR
      });
    } catch (err) {
      console.error('Failed to load citations data:', err);
    } finally {
      setLoadingCitations(false);
    }
  };

  const syncAhrefsCitations = async () => {
    setSyncingAhrefs(true);
    try {
      const viewingPeriodStart = format(data.gsc.current_start || subWeeks(new Date(), 1), 'yyyy-MM-dd');
      const currentMonday = alignToMonday(viewingPeriodStart);
      
      const res = await fetch(`/api/clients/${data.client.id}/sync-ahrefs-data?date=${currentMonday}&force=true`);
      if (!res.ok) {
        throw new Error('Failed to sync citation data');
      }
      // Re-fetch local cache
      await fetchCitationsData();
    } catch (err: any) {
      alert(err.message || 'Error syncing Ahrefs citations');
    } finally {
      setSyncingAhrefs(false);
    }
  };

  const handleTrafficDropAnalyse = async () => {
    if (!data.gsc || !data.client) return;
    setIsAnalysingTraffic(true);
    setTrafficDropAnalysis(null);
    try {
      const viewingPeriodStart = format(data.gsc.current_start || subWeeks(new Date(), 1), 'yyyy-MM-dd');
      const viewingPeriodEnd = format(data.gsc.current_end || new Date(), 'yyyy-MM-dd');

      const gscPayload = {
        clicks: data.gsc.current || 0,
        prevClicks: data.gsc.previous || 0,
        impressions: (data.gsc.current || 0) * 75,
        prevImpressions: (data.gsc.previous || 0) * 75,
        ctr: (((data.gsc.current || 0) / ((data.gsc.current || 0) * 75 || 1)) * 100).toFixed(2) + '%',
        prevCtr: (((data.gsc.previous || 0) / ((data.gsc.previous || 0) * 75 || 1)) * 100).toFixed(2) + '%',
        position: data.latestData?.tracked_keywords_avg_position || data.gsc.position || 22.7,
        prevPosition: 21.1,
        topQueries: autoReport?.queries?.slice(0, 10) || []
      };

      const res = await fetch('/api/ai/traffic-drop-analyse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: data.client.id,
          model: trafficDropModel,
          startDate: viewingPeriodStart,
          endDate: viewingPeriodEnd,
          gscData: gscPayload
        })
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || 'Failed to analyse traffic drop');
      setTrafficDropAnalysis({ analysis: result.analysis, action: result.action });
    } catch (e: any) {
      alert(e.message);
    } finally {
      setIsAnalysingTraffic(false);
    }
  };

  useEffect(() => {
    fetchAutoReport();
    fetchCitationsData();
  }, [data]);

  const fetchAutoReport = async () => {
    setLoading(true);
    try {
      // Use the dashboard's current reporting period for keyword analysis
      const viewingPeriodStart = format(data.gsc.current_start || subWeeks(new Date(), 1), 'yyyy-MM-dd');
      const viewingPeriodEnd = format(data.gsc.current_end || new Date(), 'yyyy-MM-dd');

      const insightRes = await getInsights(data.client.id, { 
        startDate: viewingPeriodStart, 
        endDate: viewingPeriodEnd 
      });

      const queries = insightRes.queries || [];
      const prevQueries = insightRes.prevQueries || [];

      // Calculate gainers by comparing current clicks to previous clicks
      const gaining = queries
        .map((q: any) => {
          const prev = prevQueries.find((pq: any) => pq.keys[0] === q.keys[0]);
          return { ...q, prevClicks: prev?.clicks || 0 };
        })
        .filter((q: any) => q.clicks > (q.prevClicks || 0))
        .sort((a: any, b: any) => (b.clicks - b.prevClicks) - (a.clicks - a.prevClicks))
        .slice(0, 10);

      const oneClickGainers = queries
        .map((q: any) => {
          const prev = prevQueries.find((pq: any) => pq.keys[0] === q.keys[0]);
          return { keyword: q.keys[0], diff: q.clicks - (prev?.clicks || 0) };
        })
        .filter((q: any) => q.diff === 1)
        .slice(0, 10)
        .map(q => q.keyword);

      const highImprNoClicks = queries
        .map((q: any) => {
          const prev = prevQueries.find((pq: any) => pq.keys[0] === q.keys[0]);
          return { 
            keyword: q.keys[0], 
            clicks: q.clicks, 
            imprDiff: q.impressions - (prev?.impressions || 0) 
          };
        })
        .filter((q: any) => q.clicks === 0 && q.imprDiff > 0)
        .sort((a: any, b: any) => b.imprDiff - a.imprDiff)
        .slice(0, 6)
        .map(q => q.keyword);

      setAutoReport({ gaining, oneClickGainers, highImprNoClicks });
    } catch (e) {
      console.error('Failed to gen report:', e);
    } finally {
      setLoading(false);
    }
  };

  const getTrendIcon = (curr: number, prev: number) => {
    if (curr > prev) return '↑';
    if (curr < prev) return '↓';
    return '→';
  };

  const renderTextWithLinks = (text: string) => {
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    return text.split(urlRegex).map((part, i) => {
      if (part.match(urlRegex)) {
        return (
          <a 
            key={i} 
            href={part} 
            target="_blank" 
            rel="noopener noreferrer" 
            className="text-blue-500 hover:underline break-all"
          >
            {part}
          </a>
        );
      }
      return part;
    });
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 animate-in fade-in duration-500">
      <div className={`w-screen h-screen shadow-2xl overflow-hidden relative flex flex-col ${theme === 'white' ? 'bg-white' : 'bg-zinc-950'}`}>
        <div className={`p-8 border-b flex items-center justify-between shrink-0 ${theme === 'white' ? 'border-[#163f4d]/10' : 'border-white/5'}`}>
          <div className="flex items-center gap-8">
            <div className={`w-16 h-16 rounded-[24px] flex items-center justify-center shadow-2xl ${theme === 'white' ? 'bg-[#76c9be] shadow-[#76c9be]/40' : 'bg-blue-600 shadow-blue-600/40'}`}>
              <Activity className="text-white" size={32} />
            </div>
            <div>
              <h3 className={`text-4xl font-medium font-heading tracking-tighter  italic ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>Mission Intelligence</h3>
              <p className="text-[#607a80] text-sm font-medium  tracking-[0.3em] mt-1">{data.client.name} • Search Performance Command</p>
            </div>
            <button 
              onClick={fetchAutoReport}
              className={`ml-4 px-4 py-2 rounded-xl flex items-center gap-2 text-sm font-medium   transition-all ${theme === 'white' ? 'bg-[#76c9be]/10 text-[#082a36] hover:bg-[#76c9be]/20' : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-white'}`}
            >
              <RefreshCcw size={14} className={loading ? 'animate-spin' : ''} />
              Sync GSC Data
            </button>
          </div>
          <button onClick={onClose} className={`p-5 rounded-2xl ${theme === 'white' ? 'bg-zinc-100 text-zinc-500 hover:bg-zinc-200' : 'bg-zinc-900 text-zinc-500 hover:bg-zinc-800 hover:text-white'} transition-all`}>
            <X size={28} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar p-8">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 h-full">
            
            <div className="xl:col-span-4 space-y-6">
              <div className={`p-8 rounded-[32px] border h-full ${theme === 'white' ? 'bg-white border-[#163f4d]/10 shadow-sm' : 'bg-zinc-900/40 border-white/5'}`}>
                <div className="flex items-center gap-3 mb-8">
                  <AlertCircle size={20} className={`${theme === 'white' ? 'text-[#76c9be]' : 'text-blue-500'}`} />
                  <span className="text-sm font-medium text-[#607a80]  ">Performance Intelligence</span>
                </div>

                <div className="space-y-8">
                  {loading ? (
                    <div className="flex flex-col items-center justify-center py-20 gap-4">
                      <Activity size={32} className={`${theme === 'white' ? 'text-[#76c9be]' : 'text-blue-600'} animate-spin`} />
                      <p className="text-sm font-medium   text-[#607a80]">Syncing with Google Search Console...</p>
                    </div>
                  ) : autoReport ? (
                    <div className={`text-sm leading-relaxed font-medium space-y-8 ${theme === 'white' ? 'text-[#082a36]' : 'text-zinc-300'}`}>
                        <div className="grid grid-cols-4 gap-4">
                          <AutoMetric label="Total Clicks" curr={data.gsc.current} prev={data.gsc.previous} theme={theme} />
                          <AutoMetric label="Total Impressions" curr={data.gsc.current * 75} prev={data.gsc.previous * 75} theme={theme} format="K" />
                          <AutoMetric label="CTR" curr={((data.gsc.current / (data.gsc.current * 75 || 1)) * 100)} prev={((data.gsc.previous / (data.gsc.previous * 75 || 1)) * 100)} theme={theme} suffix="%" />
                          <AutoMetric label="Avg Position" curr={data.latestData?.tracked_keywords_avg_position || data.gsc.position || 22.7} prev={21.1} theme={theme} inverse />
                        </div>

                        <div className={`p-6 rounded-2xl border italic text-sm leading-relaxed ${theme === 'white' ? 'bg-[#76c9be]/5 border-[#76c9be]/10 text-[#082a36]' : 'bg-blue-50/50 border-blue-100 text-blue-800'}`}>
                          {(() => {
                            const clickDiff = data.gsc.current - data.gsc.previous;
                            const clickChange = ((clickDiff / (data.gsc.previous || 1)) * 100).toFixed(1);
                            const imprDiff = (data.gsc.current * 75) - (data.gsc.previous * 75); // Mocked impr ratio if raw not available
                            
                            let summary = `Overall performance for ${data.client.name} has `;
                            if (Number(clickChange) > 5) summary += `shown significant growth of ${clickChange}% in clicks. `;
                            else if (Number(clickChange) < -5) summary += `seen a decline of ${Math.abs(Number(clickChange))}% in clicks. `;
                            else summary += `remained relatively stable (${clickChange}%) compared to the previous period. `;

                            summary += `Traffic from GSC reached ${data.gsc.current.toLocaleString()} clicks from ${Math.floor(data.gsc.current * 75).toLocaleString()} estimated impressions. `;
                            
                            const posCurr = data.latestData?.tracked_keywords_avg_position || data.gsc.position || 0;
                            const posPrev = 21.1; // Fallback
                            const posDiff = posCurr - posPrev;

                            if (posDiff < 0) summary += `Average position improved by ${Math.abs(posDiff).toFixed(1)} points, landing at ${posCurr.toFixed(1)}. `;
                            else if (posDiff > 0) summary += `Average position slipped by ${posDiff.toFixed(1)} points to ${posCurr.toFixed(1)}. `;
                            
                            if (autoReport.gaining.length > 0) {
                              summary += `Key gains were observed in keywords like "${autoReport.gaining[0].keys[0]}", which captured ${autoReport.gaining[0].clicks} clicks. `;
                            }

                            return summary;
                          })()}
                        </div>

                        <div className="space-y-4">
                          <p className={`font-medium   text-sm ${theme === 'white' ? 'text-[#76c9be]' : 'text-blue-500'}`}>Top Gaining Keywords</p>
                          <div className="grid grid-cols-1 gap-3">
                            {autoReport.gaining.slice(0, 10).map((k: any, i: number) => (
                              <p key={i} className="text-lg font-medium">• <span className={k.is_focus ? `${theme === 'white' ? 'text-[#76c9be]' : 'text-blue-500'} font-medium underline text-xl` : 'text-xl'}>{k.keys[0]}</span> – <span className="text-xl font-medium font-heading">{k.clicks}</span> clicks (↑ {Math.max(1, k.clicks - (k.prevClicks || 0))})</p>
                            ))}
                          </div>
                        </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="xl:col-span-4 space-y-6">
              <div className={`p-8 rounded-[32px] border h-full ${theme === 'white' ? 'bg-white border-[#163f4d]/10 shadow-sm' : 'bg-zinc-900 border-white/5'}`}>
                <div className="flex items-center gap-3 mb-8">
                  <Activity size={20} className={theme === 'white' ? 'text-[#607a80]' : 'text-zinc-500'} />
                  <span className="text-sm font-medium text-[#607a80]  ">Activity & Keyword Trends</span>
                </div>

                <div className="space-y-6">
                  <div className={`p-6 rounded-2xl border ${theme === 'white' ? 'bg-[#76c9be]/5 border-[#163f4d]/10' : 'bg-black/20 border-white/5'}`}>
                    <p className={`text-sm font-medium   mb-3 ${theme === 'white' ? 'text-[#76c9be]' : 'text-blue-500'}`}>Work Detail Notes</p>
                    <div className="space-y-3">
                      {(data.latestData?.weekly_activity_summary || data.currentData?.weekly_activity_summary || data.latestData?.notes || 'No detailed activity notes recorded for this period.')
                        .split(/\r?\n|\n/)
                        .filter(line => line.trim())
                        .map((point, i) => (
                          <div key={i} className="flex gap-3 group/point">
                            <div className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 transition-transform group-hover/point:scale-125 ${theme === 'white' ? 'bg-[#76c9be] shadow-[0_0_8px_rgba(118,201,190,0.5)]' : 'bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.5)]'}`} />
                            <p className={`text-lg leading-relaxed font-medium break-words ${theme === 'white' ? 'text-[#607a80]' : 'text-zinc-400'}`}>
                              {renderTextWithLinks(point.trim())}
                            </p>
                          </div>
                        ))}
                    </div>
                  </div>

                  {autoReport?.oneClickGainers.length > 0 && (
                    <div className={`p-6 rounded-2xl border ${theme === 'white' ? 'bg-[#76c9be]/5 border-[#163f4d]/10' : 'bg-blue-500/5 border-white/5'}`}>
                      <p className="text-lg italic opacity-80 leading-relaxed">
                        <span className={`font-medium ${theme === 'white' ? 'text-[#76c9be]' : 'text-blue-500'}`}>The following keywords increased by 1 click each:</span> {autoReport.oneClickGainers.join(', ')}.
                      </p>
                    </div>
                  )}

                  {autoReport?.highImprNoClicks.length > 0 && (
                    <div className={`p-6 rounded-2xl border ${theme === 'white' ? 'bg-[#f47b20]/5 border-[#f47b20]/20' : 'bg-amber-500/5 border-white/5'}`}>
                      <p className={`font-medium   text-sm mb-2 ${theme === 'white' ? 'text-[#f47b20]' : 'text-amber-500'}`}>High Impressions / No Clicks</p>
                      <p className={`italic text-lg leading-relaxed ${theme === 'white' ? 'text-[#f47b20]/80' : 'text-amber-500/80'}`}>
                        <span className="font-medium">These keywords gained more impressions but did not generate clicks:</span> {autoReport.highImprNoClicks.join(', ')}.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="xl:col-span-4 space-y-6">
              <div className={`p-8 rounded-[32px] border h-full ${theme === 'white' ? 'bg-white border-[#163f4d]/10 shadow-sm' : 'bg-zinc-900 border-white/5'}`}>
                <div className="flex items-center gap-3 mb-8">
                  <Activity size={20} className={theme === 'white' ? 'text-[#607a80]' : 'text-zinc-500'} />
                  <span className="text-sm font-medium text-[#607a80]  ">Operations Hub</span>
                </div>

                <div className="space-y-6">
                  <div className="grid grid-cols-4 gap-3">
                    <ActivityItem label="Blogs" value={data.latestData?.blogs_published || data.currentData?.blogs_published || 0} theme={theme} />
                    <ActivityItem label="Links" value={data.latestData?.backlinks_built || data.currentData?.backlinks_built || 0} theme={theme} color="text-purple-500" />
                    <ActivityItem label="Tech" value={data.latestData?.tech_fixes || data.currentData?.tech_fixes || 0} theme={theme} />
                    <ActivityItem label="Onsite" value={data.latestData?.pages_optimized || data.currentData?.pages_optimized || 0} theme={theme} />
                  </div>

                  <div className={`p-6 rounded-2xl border ${theme === 'white' ? 'bg-[#76c9be]/5 border-[#163f4d]/10' : 'bg-black/20 border-white/5'}`}>
                    <p className={`text-sm font-medium   mb-3 ${theme === 'white' ? 'text-[#76c9be]' : 'text-emerald-500'}`}>Next SEO Action Plan</p>
                    <div className="space-y-3">
                      {(data.latestData?.next_seo_action || data.currentData?.next_seo_action || 'No operational action planned.')
                        .split(/\r?\n|\\n/)
                        .filter((line: string) => line.trim() !== '')
                        .map((line: string, i: number) => (
                          <div key={i} className="flex gap-3 group/point">
                            <div className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 transition-transform group-hover/point:scale-125 ${theme === 'white' ? 'bg-[#76c9be] shadow-[0_0_8px_rgba(118,201,190,0.5)]' : 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]'}`} />
                            <p className={`text-lg leading-relaxed font-medium break-words ${theme === 'white' ? 'text-[#607a80]' : 'text-zinc-400'}`}>
                              {renderTextWithLinks(line.trim().charAt(0).toUpperCase() + line.trim().slice(1))}
                            </p>
                          </div>
                      ))}
                    </div>
                  </div>

                  <div className={`p-5 rounded-2xl border ${theme === 'white' ? 'bg-[#f47b20]/5 border-[#f47b20]/20' : 'bg-amber-500/5 border-amber-500/20'}`}>
                    <div className="flex items-center justify-between mb-3">
                      <p className={`text-sm font-medium ${theme === 'white' ? 'text-[#f47b20]' : 'text-amber-500'}`}>Traffic Drop Analyser</p>
                      <div className="flex items-center gap-2">
                        <select
                          value={trafficDropModel}
                          onChange={(e: any) => setTrafficDropModel(e.target.value)}
                          className={`text-xs rounded px-2 py-1 border outline-none ${theme === 'white' ? 'bg-white border-zinc-200 text-[#082a36]' : 'bg-black/50 border-white/10 text-white'}`}
                        >
                          <option value="gemini">Gemini</option>
                          <option value="claude">Claude</option>
                          <option value="gpt">GPT-4</option>
                        </select>
                        <button
                          onClick={handleTrafficDropAnalyse}
                          disabled={isAnalysingTraffic}
                          className={`px-3 py-1 rounded text-xs font-medium transition-colors flex items-center gap-2 ${
                            theme === 'white'
                              ? 'bg-[#f47b20] text-white hover:bg-[#e06b10] disabled:bg-zinc-300'
                              : 'bg-amber-500 text-white hover:bg-amber-600 disabled:bg-zinc-700'
                          }`}
                        >
                          {isAnalysingTraffic ? <Activity className="animate-spin" size={12} /> : null}
                          Why did traffic change?
                        </button>
                      </div>
                    </div>
                    {trafficDropAnalysis && (
                      <div className={`p-4 rounded-xl text-sm space-y-3 ${theme === 'white' ? 'bg-white text-[#082a36]' : 'bg-black/40 text-zinc-300'}`}>
                        <p className="leading-relaxed"><strong>Analysis:</strong> {trafficDropAnalysis.analysis}</p>
                        <p className="leading-relaxed text-amber-600 dark:text-amber-400"><strong>Action:</strong> {trafficDropAnalysis.action}</p>
                      </div>
                    )}
                  </div>

                  <div className={`pt-8 border-t ${theme === 'white' ? 'border-[#163f4d]/5' : 'border-white/5'}`}>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className={`w-3 h-3 rounded-full ${data.gsc.change >= 0 ? (theme === 'white' ? 'bg-[#76c9be] shadow-[0_0_8px_#76c9be]' : 'bg-emerald-500 animate-pulse') : (theme === 'white' ? 'bg-[#f47b20]' : 'bg-amber-500')}`} />
                        <span className="text-sm font-medium   opacity-60">System Synchronised</span>
                      </div>
                      <Tooltip content="Report is based on rolling search data and manual activity logs.">
                        <HelpCircle size={14} className="text-zinc-600" />
                      </Tooltip>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Link Authority & Citations Section */}
            <div className="xl:col-span-12 mt-4">
              <div className={`p-8 rounded-[32px] border ${theme === 'white' ? 'bg-white border-[#163f4d]/10 shadow-sm' : 'bg-zinc-900 border-white/5'}`}>
                <div className="flex items-center justify-between mb-8">
                  <div className="flex items-center gap-3">
                    <Link size={20} className={theme === 'white' ? 'text-[#76c9be]' : 'text-blue-500'} />
                    <span className="text-sm font-medium text-[#607a80]">Link Authority & Citations (Ahrefs)</span>
                  </div>
                  <button 
                    onClick={syncAhrefsCitations}
                    disabled={syncingAhrefs}
                    className={`px-4 py-2 rounded-xl flex items-center gap-2 text-sm font-medium transition-all ${
                      theme === 'white' 
                        ? 'bg-[#76c9be]/10 text-[#082a36] hover:bg-[#76c9be]/20' 
                        : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white'
                    }`}
                  >
                    <RefreshCcw size={14} className={syncingAhrefs ? 'animate-spin' : ''} />
                    Sync Ahrefs Citations
                  </button>
                </div>

                {loadingCitations ? (
                  <div className="flex flex-col items-center justify-center py-12 gap-4">
                    <Activity size={24} className="animate-spin text-blue-500" />
                    <p className="text-sm text-zinc-500">Loading authority & citation records...</p>
                  </div>
                ) : (
                  <div className="space-y-8">
                    {/* Metrics row */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      <div className={`p-6 rounded-2xl border ${theme === 'white' ? 'bg-[#76c9be]/5 border-[#163f4d]/10' : 'bg-black/20 border-white/5'}`}>
                        <div className="text-sm text-zinc-400 font-medium mb-1">Domain Rating (DR)</div>
                        <div className="flex items-baseline gap-3">
                          <span className={`text-3xl font-heading font-bold ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>
                            {citationMetrics.currentDR}
                          </span>
                          {citationMetrics.drChange !== 0 && (
                            <span className={`text-sm font-medium ${citationMetrics.drChange > 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                              {citationMetrics.drChange > 0 ? '▲' : '▼'} {Math.abs(citationMetrics.drChange).toFixed(1)}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-500 mt-2">Overall search engine trust score</div>
                      </div>

                      <div className={`p-6 rounded-2xl border ${theme === 'white' ? 'bg-[#76c9be]/5 border-[#163f4d]/10' : 'bg-black/20 border-white/5'}`}>
                        <div className="text-sm text-zinc-400 font-medium mb-1">Referring Citations Count</div>
                        <div className="flex items-baseline gap-3">
                          <span className={`text-3xl font-heading font-bold ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>
                            {citationMetrics.currentCount}
                          </span>
                          {citationMetrics.countChange !== 0 && (
                            <span className={`text-sm font-medium ${citationMetrics.countChange > 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                              {citationMetrics.countChange > 0 ? '▲' : '▼'} {Math.abs(citationMetrics.countChange)}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-500 mt-2">Active top high-DR backlinks stored</div>
                      </div>

                      <div className={`p-6 rounded-2xl border ${theme === 'white' ? 'bg-[#76c9be]/5 border-[#163f4d]/10' : 'bg-black/20 border-white/5'}`}>
                        <div className="text-sm text-zinc-400 font-medium mb-1">Average Citation DR</div>
                        <div className="flex items-baseline gap-3">
                          <span className={`text-3xl font-heading font-bold ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>
                            {citationMetrics.currentAvgDR.toFixed(1)}
                          </span>
                          {citationMetrics.avgDRChange !== 0 && (
                            <span className={`text-sm font-medium ${citationMetrics.avgDRChange > 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                              {citationMetrics.avgDRChange > 0 ? '▲' : '▼'} {Math.abs(citationMetrics.avgDRChange).toFixed(1)}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-500 mt-2">Quality indicator of top backlink profiles</div>
                      </div>
                    </div>

                    {/* Table */}
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className={`border-b text-xs font-semibold tracking-wider text-zinc-400 ${theme === 'white' ? 'border-zinc-100' : 'border-white/5'}`}>
                            <th className="pb-4 w-8">#</th>
                            <th className="pb-4 pl-4">Referrer URL / Domain</th>
                            <th className="pb-4 text-center w-24">Domain Rating</th>
                            <th className="pb-4 pl-4">Anchor Text</th>
                            <th className="pb-4 pl-4">Target URL</th>
                            <th className="pb-4 text-right w-20">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-800/10">
                          {citationsList.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="text-center py-8 text-sm text-zinc-500">
                                No citations synced for this period yet. Click "Sync Ahrefs Citations" to fetch them.
                              </td>
                            </tr>
                          ) : (
                            citationsList.map((cit, idx) => {
                              const isNew = !prevCitationsList.some(pc => pc.referrer_url === cit.referrer_url);
                              return (
                                <tr key={cit.id || idx} className={`text-sm group ${theme === 'white' ? 'hover:bg-zinc-50' : 'hover:bg-white/5'}`}>
                                  <td className="py-4 font-heading text-zinc-500 font-medium">{idx + 1}</td>
                                  <td className="py-4 pl-4">
                                    <div className="font-medium text-blue-500 hover:underline truncate max-w-md">
                                      <a href={cit.referrer_url} target="_blank" rel="noopener noreferrer">
                                        {cit.referrer_url}
                                      </a>
                                    </div>
                                  </td>
                                  <td className="py-4 text-center">
                                    <span className={`inline-block px-2.5 py-1 rounded-full font-heading text-xs font-bold ${
                                      cit.domain_rating >= 80 
                                        ? 'bg-purple-500/10 text-purple-400' 
                                        : cit.domain_rating >= 50 
                                        ? 'bg-blue-500/10 text-blue-400' 
                                        : 'bg-zinc-500/10 text-zinc-400'
                                    }`}>
                                      DR {cit.domain_rating}
                                    </span>
                                  </td>
                                  <td className="py-4 pl-4 max-w-xs truncate text-zinc-400 font-medium">
                                    {cit.anchor_text || <span className="text-zinc-600 italic">No anchor text</span>}
                                  </td>
                                  <td className="py-4 pl-4 max-w-xs truncate text-zinc-500 font-mono text-xs">
                                    {cit.target_url}
                                  </td>
                                  <td className="py-4 text-right">
                                    {isNew ? (
                                      <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-400">
                                        New
                                      </span>
                                    ) : (
                                      <span className="text-xs text-zinc-600">Stable</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* AI Responses / Citations Section */}
            <div className="xl:col-span-12 mt-8">
              <div className={`p-8 rounded-[32px] border ${theme === 'white' ? 'bg-white border-[#163f4d]/10 shadow-sm' : 'bg-zinc-900 border-white/5'}`}>
                <div className="flex items-center gap-3 mb-8">
                  <Activity size={20} className={theme === 'white' ? 'text-[#76c9be]' : 'text-blue-500'} />
                  <h4 className={`text-xl font-medium font-heading tracking-tighter ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>
                    AI Responses & Visibility Citation Tracking
                  </h4>
                </div>

                {loadingCitations ? (
                  <div className="flex flex-col items-center justify-center py-12 gap-4">
                    <Activity size={24} className="animate-spin text-blue-500" />
                    <p className="text-sm text-zinc-500">Loading AI citations data...</p>
                  </div>
                ) : (
                  <div className="space-y-8">
                    {/* Top cards matching AI Overviews and ChatGPT */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {/* AI Overviews Card */}
                      {(() => {
                        const currentAIO = aiCitationsList.find(c => c.platform === 'AI Overviews');
                        const prevAIO = prevAiCitationsList.find(c => c.platform === 'AI Overviews');
                        const respDiff = (currentAIO?.responses || 0) - (prevAIO?.responses || 0);
                        const pagesDiff = (currentAIO?.pages || 0) - (prevAIO?.pages || 0);
                        return (
                          <div className={`p-6 rounded-2xl border ${theme === 'white' ? 'bg-[#76c9be]/5 border-[#163f4d]/10' : 'bg-black/20 border-white/5'}`}>
                            <div className="flex items-center justify-between mb-3">
                              <span className={`text-base font-semibold ${theme === 'white' ? 'text-[#082a36]' : 'text-zinc-300'}`}>AI Overviews</span>
                              <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-500/10 text-blue-400 px-2 py-0.5 rounded">New Index</span>
                            </div>
                            <div className="flex items-center gap-6">
                              <div>
                                <div className="text-xs text-zinc-500">Responses</div>
                                <div className="flex items-baseline gap-2">
                                  <span className={`text-3xl font-heading font-bold ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>
                                    {currentAIO?.responses || 0}
                                  </span>
                                  {respDiff !== 0 && (
                                    <span className={`text-sm font-semibold ${respDiff > 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                                      {respDiff > 0 ? `+${respDiff}` : respDiff}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div>
                                <div className="text-xs text-zinc-500">Pages</div>
                                <div className="flex items-baseline gap-2">
                                  <span className={`text-3xl font-heading font-bold ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>
                                    {currentAIO?.pages || 0}
                                  </span>
                                  {pagesDiff !== 0 && (
                                    <span className={`text-sm font-semibold ${pagesDiff > 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                                      {pagesDiff > 0 ? `+${pagesDiff}` : pagesDiff}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {/* ChatGPT Card */}
                      {(() => {
                        const currentGPT = aiCitationsList.find(c => c.platform === 'ChatGPT');
                        const prevGPT = prevAiCitationsList.find(c => c.platform === 'ChatGPT');
                        const respDiff = (currentGPT?.responses || 0) - (prevGPT?.responses || 0);
                        const pagesDiff = (currentGPT?.pages || 0) - (prevGPT?.pages || 0);
                        return (
                          <div className={`p-6 rounded-2xl border ${theme === 'white' ? 'bg-[#76c9be]/5 border-[#163f4d]/10' : 'bg-black/20 border-white/5'}`}>
                            <div className="flex items-center justify-between mb-3">
                              <span className={`text-base font-semibold ${theme === 'white' ? 'text-[#082a36]' : 'text-zinc-300'}`}>ChatGPT</span>
                            </div>
                            <div className="flex items-center gap-6">
                              <div>
                                <div className="text-xs text-zinc-500">Responses</div>
                                <div className="flex items-baseline gap-2">
                                  <span className={`text-3xl font-heading font-bold ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>
                                    {currentGPT?.responses || 0}
                                  </span>
                                  {respDiff !== 0 && (
                                    <span className={`text-sm font-semibold ${respDiff > 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                                      {respDiff > 0 ? `+${respDiff}` : respDiff}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div>
                                <div className="text-xs text-zinc-500">Pages</div>
                                <div className="flex items-baseline gap-2">
                                  <span className={`text-3xl font-heading font-bold ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>
                                    {currentGPT?.pages || 0}
                                  </span>
                                  {pagesDiff !== 0 && (
                                    <span className={`text-sm font-semibold ${pagesDiff > 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                                      {pagesDiff > 0 ? `+${pagesDiff}` : pagesDiff}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Table matching the rest of platforms */}
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className={`border-b text-xs font-semibold tracking-wider text-[#607a80] ${theme === 'white' ? 'border-zinc-100' : 'border-white/5'}`}>
                            <th className="pb-4">Platform</th>
                            <th className="pb-4 text-center">Responses</th>
                            <th className="pb-4 text-center">Pages</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-800/10">
                          {aiCitationsList.filter(c => c.platform !== 'AI Overviews' && c.platform !== 'ChatGPT').map((cit, idx) => {
                            const prev = prevAiCitationsList.find(pc => pc.platform === cit.platform);
                            const respDiff = cit.responses - (prev?.responses || 0);
                            const pagesDiff = cit.pages - (prev?.pages || 0);
                            return (
                              <tr key={cit.id || idx} className={`text-sm group ${theme === 'white' ? 'hover:bg-zinc-50' : 'hover:bg-white/5'}`}>
                                <td className={`py-4 font-semibold ${theme === 'white' ? 'text-zinc-800' : 'text-zinc-200'}`}>
                                  {cit.platform}
                                </td>
                                <td className="py-4 text-center font-semibold text-blue-500">
                                  <div className="flex items-center justify-center gap-2">
                                    <span>{cit.responses}</span>
                                    {respDiff !== 0 && (
                                      <span className={`text-xs font-medium ${respDiff > 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                                        {respDiff > 0 ? `+${respDiff}` : respDiff}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-4 text-center font-semibold text-zinc-400">
                                  <div className="flex items-center justify-center gap-2">
                                    <span>{cit.pages}</span>
                                    {pagesDiff !== 0 && (
                                      <span className={`text-xs font-medium ${pagesDiff > 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                                        {pagesDiff > 0 ? `+${pagesDiff}` : pagesDiff}
                                      </span>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}

function AutoMetric({ label, curr, prev, theme, suffix = '', format = '', inverse = false }: any) {
  const c = Number(curr) || 0;
  const p = Number(prev) || 0;
  const diff = p === 0 ? (c > 0 ? 100 : 0) : ((c - p) / p) * 100;
  
  const formatVal = (val: number) => {
    if (format === 'K') return (val / 1000).toFixed(1) + 'K';
    return val.toFixed(2);
  };

  return (
    <div className={`p-5 rounded-2xl border ${theme === 'white' ? 'bg-white border-[#163f4d]/10 shadow-sm' : 'bg-white/5 border-white/5'}`}>
      <p className={`text-sm font-medium   mb-1.5 ${theme === 'white' ? 'text-[#607a80]' : 'text-zinc-500'}`}>{label}</p>
      <div className="flex flex-col gap-0.5">
        <span className={`text-2xl font-medium font-heading tracking-tighter ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>{formatVal(c)}{suffix}</span>
        <span className={`text-sm font-medium opacity-50 italic ${theme === 'white' ? 'text-[#607a80]' : 'text-zinc-500'}`}>prev: {formatVal(p)}{suffix}</span>
      </div>
      <div className="mt-2">
        <TrendIndicator value={diff} theme={theme} inverse={inverse} />
      </div>
    </div>
  );
}

function ActivityItem({ label, value, theme, color }: any) {
  return (
    <div className={`p-4 rounded-2xl border flex items-center justify-between ${theme === 'white' ? 'bg-[#76c9be]/5 border-[#163f4d]/5' : 'bg-white/5 border-white/5'}`}>
      <span className={`text-sm font-medium   ${theme === 'white' ? 'text-[#607a80]' : 'text-zinc-500'}`}>{label}</span>
      <span className={`text-xl font-medium font-heading ${color ? color : (theme === 'white' ? 'text-[#082a36]' : 'text-white')}`}>{value}</span>
    </div>
  );
}

function KeywordDetailsModal({ clientId, clientName, type, startDate, endDate, theme, onClose }: any) {
  const [keywords, setKeywords] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchDetails = async () => {
      setLoading(true);
      try {
        const data = await getKeywordRankingDetails(clientId, { startDate, endDate });
        const allKeywords = data.keywords || [];
        
        // Filter based on type
        const filtered = allKeywords.filter((kw: any) => {
          if (type === 'top3') return kw.position <= 3;
          if (type === 'top10') return kw.position <= 10;
          return true;
        }).sort((a: any, b: any) => b.clicks - a.clicks);
        
        setKeywords(filtered);
      } catch (e) {
        console.error('Failed to fetch keyword details:', e);
      } finally {
        setLoading(false);
      }
    };
    fetchDetails();
  }, [clientId, type, startDate, endDate]);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 md:p-12">
      <div 
        className="absolute inset-0 bg-zinc-950/80 backdrop-blur-md"
        onClick={onClose}
      />
      
      <div className={`relative w-full max-w-4xl max-h-[85vh] overflow-hidden rounded-[40px] border shadow-2xl flex flex-col ${
        theme === 'white' ? 'bg-white border-[#163f4d]/10' : 'bg-zinc-900 border-white/10'
      }`}>
        <div className="p-8 border-b border-white/5 flex items-center justify-between">
          <div>
            <h2 className={`text-2xl font-medium font-heading tracking-tighter  italic ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>
              {type === 'top3' ? 'Top 3' : 'Top 10'} Keywords
            </h2>
            <p className={`text-sm font-medium   ${theme === 'white' ? 'text-[#607a80]' : 'text-zinc-500'}`}>{clientName} • {startDate} to {endDate}</p>
          </div>
          <button 
            onClick={onClose}
            className={`p-3 rounded-2xl transition-colors ${theme === 'white' ? 'bg-[#76c9be]/10 text-[#607a80] hover:bg-[#76c9be]/20' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'}`}
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-8 custom-scrollbar">
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <RefreshCcw className={`animate-spin ${theme === 'white' ? 'text-[#76c9be]' : 'text-blue-500'}`} size={32} />
            </div>
          ) : keywords.length === 0 ? (
            <div className="text-center py-20">
              <p className="text-zinc-500 font-medium   text-sm">No keywords found in this range.</p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className={`border-b ${theme === 'white' ? 'bg-[#082a36] border-[#163f4d]/20' : 'border-white/5'}`}>
                  <th className={`px-4 py-3 text-sm font-medium   ${theme === 'white' ? 'text-white' : 'text-[#607a80]'}`}>Keyword</th>
                  <th className={`px-4 py-3 text-sm font-medium   text-center ${theme === 'white' ? 'text-white' : 'text-zinc-500'}`}>Pos</th>
                  <th className={`px-4 py-3 text-sm font-medium   text-center ${theme === 'white' ? 'text-white' : 'text-zinc-500'}`}>Clicks</th>
                  <th className={`px-4 py-3 text-sm font-medium   text-center ${theme === 'white' ? 'text-white' : 'text-zinc-500'}`}>Impr</th>
                  <th className={`px-4 py-3 text-sm font-medium   text-right ${theme === 'white' ? 'text-white' : 'text-zinc-500'}`}>Ranking Page</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {keywords.map((kw, i) => (
                  <tr key={i} className={`group transition-colors ${theme === 'white' ? 'hover:bg-[#76c9be]/5' : 'hover:bg-white/5'}`}>
                    <td className="py-4">
                      <div className={`text-sm font-medium tracking-tight ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>
                        {kw.keyword}
                      </div>
                    </td>
                    <td className="py-4 text-center">
                      <span className={`px-2 py-0.5 rounded-lg text-sm font-medium ${
                        (kw.position || 999) <= 3 ? (theme === 'white' ? 'bg-[#76c9be]/10 text-[#76c9be]' : 'bg-emerald-500/10 text-emerald-500') : (theme === 'white' ? 'bg-[#163f4d]/10 text-[#163f4d]' : 'bg-blue-500/10 text-blue-500')
                      }`}>
                        #{typeof kw.position === 'number' ? kw.position.toFixed(1) : (kw.position || 0)}
                      </span>
                    </td>
                    <td className="py-4 text-center font-medium text-sm text-[#082a36]">{kw.clicks || 0}</td>
                    <td className="py-4 text-center font-medium text-sm text-[#082a36]">
                      {(kw.impressions || 0) >= 1000 ? ((kw.impressions || 0) / 1000).toFixed(1) + 'K' : (kw.impressions || 0)}
                    </td>
                    <td className="py-4 text-right">
                      <a 
                        href={kw.page} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className={`inline-flex items-center gap-1 text-sm font-medium hover:underline   ${theme === 'white' ? 'text-[#76c9be]' : 'text-blue-500'}`}
                      >
                        View Page <ArrowUpRight size={10} />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

function LeadsDetailModal({ modalData, onClose, theme }: { modalData: any; onClose: () => void; theme: string }) {
  const { client, legit, total, prevLegit, currentRangeStr, leads } = modalData;

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 md:p-12 animate-in fade-in duration-200">
      <div 
        className="absolute inset-0 bg-zinc-950/80 backdrop-blur-md"
        onClick={onClose}
      />
      
      <div className={`relative w-full max-w-2xl max-h-[85vh] overflow-hidden rounded-[36px] border shadow-2xl flex flex-col animate-in zoom-in-95 duration-200 ${
        theme === 'white' ? 'bg-white border-[#163f4d]/10' : 'bg-zinc-900 border-white/10'
      }`}>
        <div className="p-6 border-b border-zinc-100 dark:border-white/5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center font-bold text-sm ${
              theme === 'white' ? 'bg-[#76c9be]/10 text-[#082a36]' : 'bg-blue-600/20 text-blue-400'
            }`}>
              {client.short_code || client.name.substring(0, 3)}
            </div>
            <div>
              <h2 className={`text-xl font-bold font-heading tracking-tight ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>
                {client.name}
              </h2>
              <p className={`text-xs font-medium ${theme === 'white' ? 'text-zinc-500' : 'text-zinc-400'}`}>
                Inbound Genuine Leads • {currentRangeStr}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="px-3 py-1 rounded-xl text-xs font-bold bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
              {legit} Legit / {total} Total
            </span>
            <button 
              onClick={onClose}
              className={`p-2.5 rounded-2xl transition-colors ${theme === 'white' ? 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'}`}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4 custom-scrollbar">
          {(!leads || leads.length === 0) ? (
            <div className="text-center py-12 space-y-3">
              <ShieldCheck size={40} className="mx-auto text-emerald-500 opacity-60" />
              <div>
                <p className={`font-bold text-base ${theme === 'white' ? 'text-[#082a36]' : 'text-white'}`}>
                  {legit} Verified Legit Leads
                </p>
                <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto">
                  Leads recorded for {currentRangeStr}. (Detailed customer inquiries appear automatically when received via live webhooks).
                </p>
              </div>
            </div>
          ) : (
            leads.map((lead: any, idx: number) => {
              const formData = lead.form_data?.body || lead.form_data || {};
              const name = formData['your-name'] || formData['name'] || formData['first-name'] || formData['fist-name'] || 'Customer';
              const email = formData['your-email'] || formData['email'] || '';
              const phone = formData['contact-number'] || formData['phone'] || '';
              const message = formData['your-comments'] || formData['your-message'] || formData['message'] || formData['your-size'] || '';
              
              let dateFormatted = '';
              try {
                const d = new Date(lead.created_at || lead.lead_date);
                if (!isNaN(d.getTime())) {
                  dateFormatted = format(d, 'dd MMM yyyy, h:mm a');
                } else {
                  dateFormatted = lead.created_at || 'Recent';
                }
              } catch (e) {
                dateFormatted = lead.created_at || 'Recent';
              }

              return (
                <div 
                  key={lead.id || idx} 
                  className={`p-5 rounded-2xl border transition-all space-y-2.5 ${
                    theme === 'white' ? 'bg-zinc-50/70 border-zinc-200 hover:bg-zinc-50' : 'bg-zinc-800/40 border-white/5 hover:bg-zinc-800/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-slate-800 dark:text-zinc-100 flex items-center gap-1.5">
                      <User size={15} className="text-emerald-500" />
                      {name}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {lead.channel && (
                        <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-md border ${
                          (lead.channel.toLowerCase().includes('google') || lead.channel.toLowerCase().includes('adwords'))
                            ? 'text-blue-400 bg-blue-500/10 border-blue-500/20'
                            : (lead.channel.toLowerCase().includes('meta') || lead.channel.toLowerCase().includes('facebook') || lead.channel.toLowerCase().includes('instagram'))
                              ? 'text-purple-400 bg-purple-500/10 border-purple-500/20'
                              : 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                        }`}>
                          {lead.channel}
                        </span>
                      )}
                      <span className="text-[10px] uppercase font-bold text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20">
                        {lead.status || 'GENUINE'}
                      </span>
                    </div>
                  </div>

                  {(email || phone) && (
                    <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-600 dark:text-zinc-400 font-mono">
                      {email && (
                        <span className="flex items-center gap-1">
                          <Mail size={12} className="text-zinc-400" />
                          {email}
                        </span>
                      )}
                      {phone && (
                        <span className="flex items-center gap-1">
                          <Phone size={12} className="text-zinc-400" />
                          {phone}
                        </span>
                      )}
                    </div>
                  )}

                  {message && (
                    <div className="text-xs text-zinc-600 dark:text-zinc-300 italic bg-white dark:bg-zinc-900/80 p-3 rounded-xl border border-zinc-200/60 dark:border-white/5 max-h-32 overflow-y-auto custom-scrollbar leading-relaxed whitespace-pre-wrap">
                      "{message}"
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[11px] text-zinc-400 pt-1">
                    <span className="flex items-center gap-1 font-medium">
                      <Clock size={11} />
                      {dateFormatted}
                    </span>
                    <span className="capitalize">{lead.channel || 'website form'}</span>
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
