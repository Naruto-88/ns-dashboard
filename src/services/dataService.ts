import { supabase } from '../lib/supabase';
import { authFetch } from '../utils/authFetch';
import { DateRange, ComparisonResult, calculateMetricComparison, calculatePositionComparison } from '../lib/seoUtils';

export interface Client {
  id: string;
  name: string;
  short_code: string;
  created_at?: string;
  ga4_property_id: string;
  gsc_site_url: string;
  lead_event_names: string;
  keyword_tracking_enabled: boolean;
  api_import_enabled: boolean;
  has_paid_ads?: boolean;
  notes: string;
  timezone: string;
  lead_target_monthly: number;
  avg_position_target: number;
  technical_score_target: number;
  project_owner_name: string;
  project_owner_code: string;
  top_10_target: number;
  target_monthly_clicks?: number;
  target_monthly_sessions?: number;
  target_monthly_blogs?: number;
  lead_api_url?: string;
  target_dr?: number;
  wordpress_url?: string;
  seo_webhook_secret?: string;
  google_ads_customer_id?: string;
  meta_ad_account_id?: string;
}

export interface WeeklyData {
  id?: string;
  client_id: string;
  week_start_date: string;
  gsc_clicks: number;
  gsc_impressions: number;
  gsc_ctr: number;
  gsc_position: number;
  ga4_traffic: number;
  ga4_new_users: number;
  ga4_returning_users: number;
  ga4_organic_traffic: number;
  leads_total: number;
  leads_legit: number;
  target_leads: number;
  phone_calls: number;
  ahrefs_dr: number;
  ahrefs_backlinks: number;
  ahrefs_ref_domains: number;
  top_3_count: number;
  top_10_count: number;
  tracked_keywords_avg_position: number;
  technical_score: number;
  primary_issue_type?: string;
  primary_insight?: string;
  next_seo_action?: string;
  weekly_activity_summary?: string;
  pages_optimized: number;
  blogs_published: number;
  backlinks_built: number;
  tech_fixes: number;
  schema_updates: number;
  internal_links: number;
  notes?: string;
  imported_at?: string;
}

export interface CitationData {
  id?: string;
  client_id: string;
  week_start_date: string;
  referrer_url: string;
  domain_rating: number;
  anchor_text: string;
  target_url: string;
  created_at?: string;
}

export const getCitations = async (clientId: string, date: string): Promise<CitationData[]> => {
  try {
    const { data, error } = await supabase
      .from('ahrefs_citations')
      .select('*')
      .eq('client_id', clientId)
      .eq('week_start_date', date);
    
    if (error) throw error;
    return data || [];
  } catch (error) {
    console.error('Error fetching citation data:', error);
    return [];
  }
};

export interface AiCitationData {
  id?: string;
  client_id: string;
  week_start_date: string;
  platform: string;
  responses: number;
  pages: number;
  created_at?: string;
}

export const getAiCitations = async (clientId: string, date: string): Promise<AiCitationData[]> => {
  try {
    const { data, error } = await supabase
      .from('ahrefs_ai_citations')
      .select('*')
      .eq('client_id', clientId)
      .eq('week_start_date', date);
    
    if (error) throw error;
    return data || [];
  } catch (error) {
    console.error('Error fetching AI citation data:', error);
    return [];
  }
};

export interface GetClientsOptions {
  includeInactive?: boolean;
  forAds?: boolean;
}

export const getClients = async (options: GetClientsOptions | boolean = false): Promise<Client[]> => {
  try {
    const opts: GetClientsOptions = typeof options === 'boolean' 
      ? { includeInactive: options } 
      : (options || {});

    const { data, error } = await supabase
      .from('clients')
      .select('*')
      .order('name', { ascending: true });
    
    if (error) throw error;
    let list: Client[] = data || [];

    // Filter out inactive/churned clients unless includeInactive is explicitly true
    if (!opts.includeInactive) {
      list = list.filter(c => c.api_import_enabled !== false);
    }

    // If fetching for standard SEO views (forAds not specified), filter out Ads-Only clients
    if (!opts.forAds && !opts.includeInactive) {
      list = list.filter(c => c.keyword_tracking_enabled !== false);
    }

    return list;
  } catch (error) {
    console.error('Error fetching clients:', error);
    return [];
  }
};

export const getWeeklyData = async (clientId: string, range: DateRange): Promise<WeeklyData[]> => {
  try {
    const { data, error } = await supabase
      .from('weekly_data')
      .select('*')
      .eq('client_id', clientId)
      .gte('week_start_date', range.startDate)
      .lte('week_start_date', range.endDate)
      .order('week_start_date', { ascending: false });
    
    if (error) throw error;
    return data || [];
  } catch (error) {
    console.error('Error fetching weekly data:', error);
    return [];
  }
};

export interface MonthlyCache {
  id: string;
  client_id: string;
  month_start_date: string;
  gsc_clicks: number;
  gsc_impressions: number;
  gsc_ctr: number;
  gsc_position: number;
  gsc_top3: number;
  gsc_top10: number;
  ga4_traffic: number;
  ga4_new_users: number;
  ga4_returning_users: number;
  ga4_organic_traffic: number;
  phone_calls: number;
  leads_total: number;
  leads_legit: number;
  blogs_published: number;
  ahrefs_dr: number;
  last_updated: string;
}

export const getMonthlyCache = async (monthStartDate: string): Promise<MonthlyCache[]> => {
  try {
    const { data, error } = await supabase
      .from('monthly_data_cache')
      .select('*')
      .eq('month_start_date', monthStartDate);
    
    if (error) throw error;
    return data || [];
  } catch (error) {
    console.error('Error fetching monthly data cache:', error);
    return [];
  }
};

export const triggerMonthlySync = async (month?: string): Promise<boolean> => {
  try {
    const url = month ? `/api/cron/sync-monthly-cache?month=${month}` : '/api/cron/sync-monthly-cache';
    const response = await fetch(url);
    return response.ok;
  } catch (error) {
    console.error('Error triggering monthly sync:', error);
    return false;
  }
};

export const getAllWeeklyData = async (range: DateRange): Promise<Record<string, WeeklyData[]>> => {
  try {
    const { data, error } = await supabase
      .from('weekly_data')
      .select('*')
      .gte('week_start_date', range.startDate)
      .lte('week_start_date', range.endDate)
      .order('week_start_date', { ascending: false });
    
    if (error) throw error;
    
    const grouped: Record<string, WeeklyData[]> = {};
    (data || []).forEach(row => {
      if (!grouped[row.client_id]) grouped[row.client_id] = [];
      grouped[row.client_id].push(row);
    });
    
    return grouped;
  } catch (error) {
    console.error('Error fetching all weekly data:', error);
    return {};
  }
};

export const getLiveMetrics = async (clientId: string, range: DateRange) => {
  try {
    const response = await fetch(`/api/clients/${clientId}/live-metrics?startDate=${range.startDate}&endDate=${range.endDate}`, {
      cache: 'no-store'
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Failed to fetch live metrics');
    return data;
  } catch (error: any) {
    console.error('Error in getLiveMetrics:', error);
    throw error;
  }
};

export const getInsights = async (clientId: string, range: DateRange) => {
  try {
    const response = await fetch(`/api/clients/${clientId}/insights?startDate=${range.startDate}&endDate=${range.endDate}`, {
      cache: 'no-store'
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Failed to fetch insights');
    return data;
  } catch (error: any) {
    console.error('Error in getInsights:', error);
    throw error;
  }
};

export const getKeywordRankingDetails = async (clientId: string, range: DateRange) => {
  try {
    const response = await fetch(`/api/clients/${clientId}/keyword-ranking-details?startDate=${range.startDate}&endDate=${range.endDate}`, {
      cache: 'no-store'
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Failed to fetch keyword details');
    return data;
  } catch (error: any) {
    console.error('Error in getKeywordRankingDetails:', error);
    throw error;
  }
};

export const getPerformanceTrend = async (clientId: string, range: DateRange) => {
  try {
    const response = await fetch(`/api/clients/${clientId}/performance-trend?startDate=${range.startDate}&endDate=${range.endDate}`, {
      cache: 'no-store'
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Failed to fetch trend');
    return data;
  } catch (error: any) {
    console.error('Error in getPerformanceTrend:', error);
    throw error;
  }
};

export interface DashboardMetrics {
  clicks: ComparisonResult;
  impressions: ComparisonResult;
  ctr: ComparisonResult;
  position: ComparisonResult;
  traffic: ComparisonResult;
  leads: ComparisonResult;
  activityTotal: ComparisonResult;
  top3: number;
  top10: number;
  lastSyncedAt?: string;
}

export const aggregateMetrics = async (clientId: string, current: DateRange, previous: DateRange): Promise<DashboardMetrics> => {
  const [currentLive, previousLive, currentWeekly, previousWeekly] = await Promise.all([
    getLiveMetrics(clientId, current),
    getLiveMetrics(clientId, previous),
    getWeeklyData(clientId, current),
    getWeeklyData(clientId, previous)
  ]);

  const sumWeekly = (data: WeeklyData[], key: keyof WeeklyData) => {
    return data.reduce((acc, curr) => acc + (Number(curr[key]) || 0), 0);
  };

  const currSum = {
    clicks: currentLive?.gsc_clicks ?? sumWeekly(currentWeekly, 'gsc_clicks') ?? 0,
    impressions: currentLive?.gsc_impressions ?? sumWeekly(currentWeekly, 'gsc_impressions') ?? 0,
    ctr: currentLive?.gsc_ctr ?? (currentWeekly.length ? (sumWeekly(currentWeekly, 'gsc_ctr') / currentWeekly.length) : 0) ?? 0,
    position: currentLive?.gsc_position ?? (currentWeekly.length ? (sumWeekly(currentWeekly, 'gsc_position') / currentWeekly.length) : 0) ?? 0,
    traffic: currentLive?.ga4_traffic ?? sumWeekly(currentWeekly, 'ga4_traffic') ?? 0,
    leads: sumWeekly(currentWeekly, 'leads_total'),
    activity: sumWeekly(currentWeekly, 'pages_optimized') + sumWeekly(currentWeekly, 'blogs_published') + sumWeekly(currentWeekly, 'backlinks_built')
  };

  const prevSum = {
    clicks: previousLive?.gsc_clicks ?? sumWeekly(previousWeekly, 'gsc_clicks') ?? 0,
    impressions: previousLive?.gsc_impressions ?? sumWeekly(previousWeekly, 'gsc_impressions') ?? 0,
    ctr: previousLive?.gsc_ctr ?? (previousWeekly.length ? (sumWeekly(previousWeekly, 'gsc_ctr') / previousWeekly.length) : 0) ?? 0,
    position: previousLive?.gsc_position ?? (previousWeekly.length ? (sumWeekly(previousWeekly, 'gsc_position') / previousWeekly.length) : 0) ?? 0,
    traffic: previousLive?.ga4_traffic ?? sumWeekly(previousWeekly, 'ga4_traffic') ?? 0,
    leads: sumWeekly(previousWeekly, 'leads_total'),
    activity: sumWeekly(previousWeekly, 'pages_optimized') + sumWeekly(previousWeekly, 'blogs_published') + sumWeekly(previousWeekly, 'backlinks_built')
  };

  const hasPrev = !!previousLive || previousWeekly.length > 0;

  return {
    clicks: calculateMetricComparison(currSum.clicks, hasPrev ? prevSum.clicks : null),
    impressions: calculateMetricComparison(currSum.impressions, hasPrev ? prevSum.impressions : null),
    ctr: calculateMetricComparison(currSum.ctr, hasPrev ? prevSum.ctr : null),
    position: calculatePositionComparison(currSum.position, hasPrev ? prevSum.position : null),
    traffic: calculateMetricComparison(currSum.traffic, hasPrev ? prevSum.traffic : null),
    leads: calculateMetricComparison(currSum.leads, hasPrev ? prevSum.leads : null),
    activityTotal: calculateMetricComparison(currSum.activity, hasPrev ? prevSum.activity : null),
    top3: currentLive?.gsc_top3 || sumWeekly(currentWeekly, 'top_3_count') || 0,
    top10: currentLive?.gsc_top10 || sumWeekly(currentWeekly, 'top_10_count') || 0,
    lastSyncedAt: currentWeekly[0]?.imported_at || previousWeekly[0]?.imported_at
  };
};

export const updateLegitLeads = async (clientId: string, weekStartDate: string, legitLeads: number): Promise<void> => {
  try {
    // 1. Fetch existing weekly_data record to ensure leads_total isn't smaller than legitLeads
    const { data: existingW } = await supabase
      .from('weekly_data')
      .select('leads_total')
      .eq('client_id', clientId)
      .eq('week_start_date', weekStartDate)
      .maybeSingle();

    const currentTotal = existingW?.leads_total ?? 0;
    const resolvedTotal = Math.max(currentTotal, legitLeads);

    const { error } = await supabase
      .from('weekly_data')
      .upsert({ 
        client_id: clientId, 
        week_start_date: weekStartDate, 
        leads_legit: legitLeads,
        leads_total: resolvedTotal
      }, { onConflict: 'client_id, week_start_date' });
    
    if (error) throw error;

    // 2. Also update live dashboard_cache tables for this client so cache immediately reflects the edited leads
    const cacheTables = ['dashboard_cache', 'dashboard_cache_weekly', 'dashboard_cache_monthly', 'dashboard_cache_3m'];
    for (const tbl of cacheTables) {
      try {
        const { data: cacheRows } = await supabase
          .from(tbl)
          .select('id, current_data')
          .eq('client_id', clientId);

        if (cacheRows && cacheRows.length > 0) {
          for (const cRow of cacheRows) {
            const updatedCurrent = {
              ...(cRow.current_data || {}),
              leads_legit: legitLeads,
              leads_total: resolvedTotal
            };
            await supabase
              .from(tbl)
              .update({ current_data: updatedCurrent, last_updated: new Date().toISOString() })
              .eq('id', cRow.id);
          }
        }
      } catch (cacheErr) {
        // Non-blocking cache sync
        console.warn(`[CACHE SYNC] Non-blocking update on ${tbl} for client ${clientId}:`, cacheErr);
      }
    }

    // 3. Clear any client-side session caches
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        const keysToRemove = [];
        for (let i = 0; i < window.sessionStorage.length; i++) {
          const k = window.sessionStorage.key(i);
          if (k && k.includes(clientId)) keysToRemove.push(k);
        }
        keysToRemove.forEach(k => window.sessionStorage.removeItem(k));
      }
    } catch (_) {}
  } catch (error) {
    console.error('Error updating legit leads:', error);
    throw error;
  }
};

export interface Keyword {
  id: string;
  query: string;
  landing_page_url?: string;
  target_url?: string;
  priority?: string;
  search_intent?: string;
}

export interface KeywordHistory {
  id: string;
  keyword_id: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
  date_start: string;
}

export const getKeywords = async (clientId: string): Promise<Keyword[]> => {
  try {
    const { data, error } = await supabase
      .from('keywords')
      .select('*')
      .eq('client_id', clientId);
    
    if (error) throw error;
    return data || [];
  } catch (error) {
    console.error('Error fetching keywords:', error);
    return [];
  }
};

export const getKeywordHistory = async (clientId: string, range: DateRange): Promise<KeywordHistory[]> => {
  try {
    const { data, error } = await supabase
      .from('keyword_history')
      .select('*, keywords!inner(client_id)')
      .eq('keywords.client_id', clientId)
      .gte('date_start', range.startDate)
      .lte('date_start', range.endDate);
    
    if (error) throw error;
    return data || [];
  } catch (error) {
    console.error('Error fetching keyword history:', error);
    return [];
  }
};

export const addClient = async (client: Omit<Client, 'id'>): Promise<string> => {
  try {
    const { data, error } = await supabase
      .from('clients')
      .insert(client)
      .select()
      .single();
    
    if (error) throw error;
    return data.id;
  } catch (error) {
    console.error('Error adding client:', error);
    throw error;
  }
};

export const updateClient = async (id: string, data: Partial<Client>): Promise<void> => {
  try {
    const cleanData = { ...data };
    
    const integerFields: (keyof Client)[] = [
      'lead_target_monthly',
      'technical_score_target',
      'top_10_target',
      'target_monthly_clicks',
      'target_monthly_sessions',
      'target_monthly_blogs',
      'target_dr'
    ];

    integerFields.forEach(field => {
      if (cleanData[field] !== undefined && cleanData[field] !== null) {
        (cleanData as any)[field] = Math.round(Number(cleanData[field]) || 0);
      }
    });

    const { error } = await supabase
      .from('clients')
      .update(cleanData)
      .eq('id', id);
    
    if (error) throw error;
  } catch (error) {
    console.error('Error updating client:', error);
    throw error;
  }
};

export const deleteClient = async (id: string): Promise<void> => {
  try {
    const { error } = await supabase
      .from('clients')
      .delete()
      .eq('id', id);
    
    if (error) throw error;
  } catch (error) {
    console.error('Error deleting client:', error);
    throw error;
  }
};

export const addKeyword = async (clientId: string, keyword: any): Promise<void> => {
  try {
    const { error } = await supabase
      .from('keywords')
      .insert({ ...keyword, client_id: clientId });
    
    if (error) throw error;
  } catch (error) {
    console.error('Error adding keyword:', error);
    throw error;
  }
};

export const syncWeeklyData = async (clientId: string, data: Partial<WeeklyData>): Promise<void> => {
  try {
    const { id, ...saveData } = data;
    
    const integerFields: (keyof WeeklyData)[] = [
      'backlinks_built',
      'target_leads',
      'leads_total',
      'leads_legit',
      'pages_optimized',
      'blogs_published',
      'tech_fixes',
      'schema_updates',
      'internal_links',
      'ga4_new_users',
      'ga4_returning_users',
      'ga4_organic_traffic',
      'technical_score',
      'top_3_count',
      'top_10_count',
      'ga4_traffic',
      'gsc_clicks',
      'gsc_impressions',
      'ahrefs_dr',
      'ahrefs_backlinks',
      'ahrefs_ref_domains',
      'phone_calls'
    ];

    integerFields.forEach(field => {
      if (saveData[field] !== undefined && saveData[field] !== null) {
        (saveData as any)[field] = Math.round(Number(saveData[field]) || 0);
      }
    });

    const performSave = async (payload: any) => {
      return await supabase
        .from('weekly_data')
        .upsert({ ...payload, client_id: clientId }, { onConflict: 'client_id, week_start_date' });
    };

    let result = await performSave(saveData);

    // Retry loop for missing columns
    while (result.error && (result.error.message.includes('column') || result.error.message.includes('Could not find'))) {
      // Try to extract the missing column name from the error message. 
      // Typical PostgREST error: "Could not find the 'column_name' column"
      const match = result.error.message.match(/'([^']+)'/);
      const missingCol = match ? match[1] : null;
      
      if (missingCol && Object.keys(saveData).includes(missingCol)) {
        console.warn(`[DB WARNING] ${missingCol} column missing. Retrying save without it...`, result.error.message);
        delete (saveData as any)[missingCol];
        result = await performSave(saveData);
      } else if (result.error.message.includes('phone_calls') && saveData.phone_calls !== undefined) {
        console.warn('[DB WARNING] phone_calls missing. Retrying...');
        delete saveData.phone_calls;
        result = await performSave(saveData);
      } else if (result.error.message.includes('ga4_organic_traffic') && saveData.ga4_organic_traffic !== undefined) {
        console.warn('[DB WARNING] ga4_organic_traffic missing. Retrying...');
        delete saveData.ga4_organic_traffic;
        result = await performSave(saveData);
      } else if (result.error.message.includes('ga4_new_users') && saveData.ga4_new_users !== undefined) {
        delete saveData.ga4_new_users;
        result = await performSave(saveData);
      } else if (result.error.message.includes('ga4_returning_users') && saveData.ga4_returning_users !== undefined) {
        delete saveData.ga4_returning_users;
        result = await performSave(saveData);
      } else if (result.error.message.includes('top_3_count') && saveData.top_3_count !== undefined) {
        delete saveData.top_3_count;
        result = await performSave(saveData);
      } else if (result.error.message.includes('top_10_count') && saveData.top_10_count !== undefined) {
        delete saveData.top_10_count;
        result = await performSave(saveData);
      } else {
        // Unrecoverable or couldn't parse
        break;
      }
    }

    if (result.error) {
      if (typeof window !== 'undefined') {
        alert('Supabase Save Error: ' + result.error.message);
      }
      throw result.error;
    }

    // Immediately reflect saved leads/metrics into dashboard_cache tables
    if (saveData.leads_legit !== undefined || saveData.leads_total !== undefined) {
      const cacheTables = ['dashboard_cache', 'dashboard_cache_weekly', 'dashboard_cache_monthly', 'dashboard_cache_3m'];
      for (const tbl of cacheTables) {
        try {
          const { data: cacheRows } = await supabase
            .from(tbl)
            .select('id, current_data')
            .eq('client_id', clientId);

          if (cacheRows && cacheRows.length > 0) {
            for (const cRow of cacheRows) {
              const updatedCurrent = {
                ...(cRow.current_data || {}),
                ...(saveData.leads_legit !== undefined ? { leads_legit: saveData.leads_legit } : {}),
                ...(saveData.leads_total !== undefined ? { leads_total: saveData.leads_total } : {})
              };
              await supabase
                .from(tbl)
                .update({ current_data: updatedCurrent, last_updated: new Date().toISOString() })
                .eq('id', cRow.id);
            }
          }
        } catch (_) {}
      }
    }

    // Invalidate client-side sessionStorage
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        const keysToRemove = [];
        for (let i = 0; i < window.sessionStorage.length; i++) {
          const k = window.sessionStorage.key(i);
          if (k && k.includes(clientId)) keysToRemove.push(k);
        }
        keysToRemove.forEach(k => window.sessionStorage.removeItem(k));
      }
    } catch (_) {}
  } catch (error: any) {
    console.error('Error saving weekly data:', error);
    if (typeof window !== 'undefined') {
      alert('Catch Error saving weekly data: ' + error.message);
    }
    throw error;
  }
};

export const deleteKeyword = async (clientId: string, id: string): Promise<void> => {
  try {
    const { error } = await supabase
      .from('keywords')
      .delete()
      .eq('id', id);
    if (error) throw error;
  } catch (error) {
    console.error('Error deleting keyword:', error);
    throw error;
  }
};

export const updateKeyword = async (clientId: string, id: string, updates: Partial<Keyword>): Promise<void> => {
  try {
    const { error } = await supabase
      .from('keywords')
      .update(updates)
      .eq('id', id)
      .eq('client_id', clientId);
    if (error) throw error;
  } catch (error) {
    console.error('Error updating keyword:', error);
    throw error;
  }
};

export const getApiKeys = async (): Promise<any[]> => {
  try {
    const response = await authFetch('/api/admin/keys');
    if (!response.ok) {
      throw new Error(`Server returned status ${response.status}: ${response.statusText}`);
    }
    const text = await response.text();
    let data: any = {};
    try {
      data = JSON.parse(text);
    } catch (e) {
      throw new Error('Invalid JSON response from server');
    }
    return data.keys || [];
  } catch (error) {
    console.error('Error fetching API keys:', error);
    return [];
  }
};

export const saveApiKey = async (id: string, keyValue: string): Promise<void> => {
  try {
    const response = await authFetch('/api/admin/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, key_value: keyValue })
    });
    const text = await response.text();
    let data: any = {};
    try {
      data = JSON.parse(text);
    } catch (e) {
      throw new Error(`Server returned status ${response.status}: ${response.statusText || 'Unknown Error'}`);
    }
    if (!response.ok) throw new Error(data.error || 'Failed to save API key');
  } catch (error) {
    console.error('Error saving API key:', error);
    throw error;
  }
};

export const mapApiError = (status: number, rawError: string): Error => {
  const lowerErr = rawError.toLowerCase();
  
  if (
    lowerErr.includes('missing') ||
    lowerErr.includes('not configured') ||
    lowerErr.includes('api key') ||
    status === 401 ||
    (status === 400 && lowerErr.includes('key'))
  ) {
    return new Error('AI model not configured, contact admin');
  } else if (
    lowerErr.includes('truncation') ||
    lowerErr.includes('max_tokens') ||
    lowerErr.includes('cut off') ||
    lowerErr.includes('incomplete json')
  ) {
    return new Error('Report was too large, please retry');
  } else if (
    status === 429 ||
    lowerErr.includes('rate limit') ||
    lowerErr.includes('too many requests') ||
    lowerErr.includes('quota')
  ) {
    return new Error('AI service busy, try again shortly');
  } else if (
    status === 504 ||
    status === 502 ||
    status === 408 ||
    lowerErr.includes('timeout') ||
    lowerErr.includes('took too long')
  ) {
    return new Error('Audit took too long, please retry');
  } else {
    return new Error(rawError);
  }
};

export const runAiAnalysis = async (params: {
  clientId: string;
  model: string;
  analysisType: string;
  startDate: string;
  endDate: string;
  simulate?: boolean;
  runTechnicalCrawl?: boolean;
  generateAiFixes?: boolean;
}): Promise<any> => {
  try {
    const response = await fetch('/api/ai/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });

    if (!response.ok) {
      const status = response.status;
      let rawError = 'AI Analysis failed';
      try {
        const data = await response.json();
        rawError = data.error || rawError;
      } catch (e) {
        // response might not be JSON (e.g. timeout HTML or raw text)
      }

      console.warn(`[AI SERVICE ERROR] status=${status} message="${rawError}"`);
      throw mapApiError(status, rawError);
    }

    return await response.json();
  } catch (error: any) {
    console.error('Error in runAiAnalysis:', error);
    throw error;
  }
};

export const runAiSinglePageOptimise = async (params: {
  clientId: string;
  url: string;
  pageTitle: string;
  issues: string[];
  model: string;
  simulate?: boolean;
  currentDescription?: string;
  missingAltImages?: string[];
  brandName?: string;
  primaryKeyword?: string;
  searchIntent?: string;
  currentH1?: string;
  pageContent?: string;
}): Promise<any> => {
  try {
    const response = await fetch('/api/ai/optimise-page', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });

    if (!response.ok) {
      const status = response.status;
      let rawError = 'Optimization failed';
      try {
        const data = await response.json();
        rawError = data.error || rawError;
      } catch (e) {
        try {
          rawError = await response.text() || rawError;
        } catch (_) {}
      }

      console.warn(`[AI OPTIMISE SERVICE ERROR] status=${status} message="${rawError}"`);
      throw mapApiError(status, rawError);
    }

    return await response.json();
  } catch (error: any) {
    console.error('Error in runAiSinglePageOptimise:', error);
    throw error;
  }
};


export const getDashboardCache = async (viewMode: string) => {
  try {
    let tableName = 'dashboard_cache';
    let query = supabase.from(tableName).select('*');
    
    if (viewMode === 'rolling') {
      tableName = 'dashboard_cache';
      query = supabase.from(tableName).select('*').eq('view_mode', 'rolling');
    } else if (viewMode === '28days') {
      tableName = 'dashboard_cache_weekly';
      query = supabase.from(tableName).select('*');
    } else if (viewMode === 'monthly') {
      tableName = 'dashboard_cache_monthly';
      query = supabase.from(tableName).select('*');
    } else if (viewMode === '3months') {
      tableName = 'dashboard_cache_3m';
      query = supabase.from(tableName).select('*');
    }
    
    const { data, error } = await query;
      
    if (error) {
       console.error('Error fetching dashboard cache:', error);
       return {};
    }
    
    // Convert array to object keyed by client_id
    const cacheMap = {};
    for (const row of data || []) {
       cacheMap[row.client_id] = row;
    }
    return cacheMap;
  } catch (error) {
    console.error('Error fetching dashboard cache:', error);
    return {};
  }
};

export interface WeeklyAdsGrowth {
  id?: string;
  client_id: string;
  week_start_date: string;
  google_ads_spend: number;
  google_ads_roas: number;
  google_ads_ctr: number;
  google_ads_quality_score: number;
  google_ads_campaigns?: any[];
  meta_spend: number;
  meta_reach: number;
  meta_leads: number;
  meta_roas: number;
  meta_ctr: number;
  meta_frequency: number;
  website_sessions: number;
  bounce_rate: number;
  avg_time_on_site: string;
  top_converting_page: string;
  active_ab_tests: number;
  landing_pages_live: number;
  followers_total: number;
  social_impressions: number;
  engagement_rate: number;
  social_posts_published: number;
  organic_social_reach: number;
  top_platform: string;
  blogs_written: number;
  avg_blog_quality: number;
  backlinks_created: number;
  social_posts_content_total: number;
  creatives_produced: number;
  emails_automation: number;
  seo_organic_leads: number;
}

export const getAdsGrowthData = async (clientId: string): Promise<WeeklyAdsGrowth[]> => {
  try {
    const res = await fetch(`/api/clients/${clientId}/ads-growth`);
    if (!res.ok) throw new Error('Failed to fetch ads growth data');
    return await res.json();
  } catch (error) {
    console.error('Error in getAdsGrowthData:', error);
    return [];
  }
};

export const updateAdsGrowthData = async (clientId: string, payload: Partial<WeeklyAdsGrowth>): Promise<WeeklyAdsGrowth | null> => {
  try {
    const res = await fetch(`/api/clients/${clientId}/ads-growth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('Failed to save ads growth data');
    const result = await res.json();
    return result.data;
  } catch (error) {
    console.error('Error in updateAdsGrowthData:', error);
    return null;
  }
};

export const syncAdsGrowthData = async (clientId: string, weekStart: string): Promise<WeeklyAdsGrowth | null> => {
  const res = await fetch(`/api/clients/${clientId}/sync-ads-growth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ weekStart })
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => 'Failed to sync ads growth data');
    throw new Error(errText);
  }
  const result = await res.json();
  return result.data;
};

export const getSeoMetadataHistory = async (clientId: string, url: string): Promise<any[]> => {
  try {
    const res = await fetch(`/api/ai/metadata-history?clientId=${clientId}&url=${encodeURIComponent(url)}`);
    if (!res.ok) throw new Error('Failed to fetch metadata history');
    return await res.json();
  } catch (error) {
    console.error('Error in getSeoMetadataHistory:', error);
    return [];
  }
};

export const applySeoMetadata = async (params: {
  clientId: string;
  url: string;
  title: string;
  description: string;
  appliedBy?: string;
}): Promise<{ success: boolean; error?: string }> => {
  try {
    const res = await fetch('/api/ai/apply-metadata', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });
    if (!res.ok) {
      const err = await res.json();
      return { success: false, error: err.error || 'Failed to apply metadata' };
    }
    return { success: true };
  } catch (error: any) {
    console.error('Error in applySeoMetadata:', error);
    return { success: false, error: error.message };
  }
};

export const revertSeoMetadata = async (clientId: string, historyId: string): Promise<{ success: boolean; error?: string }> => {
  try {
    const res = await fetch('/api/ai/revert-metadata', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId, historyId })
    });
    if (!res.ok) {
      const err = await res.json();
      return { success: false, error: err.error || 'Failed to revert metadata' };
    }
    return { success: true };
  } catch (error: any) {
    console.error('Error in revertSeoMetadata:', error);
    return { success: false, error: error.message };
  }
};

export const getSeoPageOptimizations = async (clientId: string): Promise<any[]> => {
  const { data, error } = await supabase
    .from('seo_page_optimizations')
    .select('*')
    .eq('client_id', clientId);
  
  if (error) {
    throw error;
  }
  return data || [];
};

export const saveSeoPageOptimization = async (params: {
  clientId: string;
  pageUrl: string;
  optimizedTitle: string;
  optimizedDescription: string;
  codePatch: string;
}): Promise<{ success: boolean; error?: string }> => {
  try {
    const { error } = await supabase
      .from('seo_page_optimizations')
      .upsert({
        client_id: params.clientId,
        page_url: params.pageUrl,
        optimized_title: params.optimizedTitle,
        optimized_description: params.optimizedDescription,
        code_patch: params.codePatch,
        updated_at: new Date().toISOString()
      }, {
        onConflict: 'client_id,page_url'
      });
      
    if (error) throw error;
    return { success: true };
  } catch (error: any) {
    console.error('Error in saveSeoPageOptimization:', error);
    return { success: false, error: error.message };
  }
};

export const syncLeadShieldLeads = async (): Promise<{ success: boolean; totalLeads?: number; updatedWeeklyRecords?: number; error?: string }> => {
  try {
    const res = await fetch('/api/leads/sync-lead-shield', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) {
      return { success: false, error: data.error || 'Failed to sync Lead Shield leads' };
    }
    return data;
  } catch (err: any) {
    console.error('Error syncing Lead Shield leads:', err);
    return { success: false, error: err.message };
  }
};

export const getLeadStatsByRange = async (startDate?: string, endDate?: string, clientId?: string): Promise<{
  success: boolean;
  clients: Record<string, { genuine: number; spam: number; total: number }>;
  error?: string;
}> => {
  try {
    let url = '/api/leads/stats-by-range';
    const params = new URLSearchParams();
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    if (clientId) params.append('clientId', clientId);
    params.append('_t', String(Date.now()));
    if (params.toString()) url += `?${params.toString()}`;

    const res = await fetch(url, { cache: 'no-store' });
    const data = await res.json();
    if (!res.ok) {
      return { success: false, clients: {}, error: data.error };
    }
    return data;
  } catch (err: any) {
    console.error('Error getting lead stats by range:', err);
    return { success: false, clients: {}, error: err.message };
  }
};

export interface ClientAiTraffic {
  success: boolean;
  current: {
    sessions: number;
    users: number;
    platforms: Array<{ name: string; sessions: number; users: number }>;
  };
  previous: {
    sessions: number;
    users: number;
  };
  changePct: number;
  error?: string;
}

export const getClientAiTraffic = async (
  clientId: string,
  startDate: string,
  endDate: string,
  prevStartDate?: string,
  prevEndDate?: string
): Promise<ClientAiTraffic> => {
  try {
    const params = new URLSearchParams({ startDate, endDate });
    if (prevStartDate) params.append('prevStartDate', prevStartDate);
    if (prevEndDate) params.append('prevEndDate', prevEndDate);

    const res = await fetch(`/api/clients/${encodeURIComponent(clientId)}/ai-traffic?${params.toString()}`);
    const data = await res.json();
    if (!res.ok) {
      return {
        success: false,
        current: { sessions: 0, users: 0, platforms: [] },
        previous: { sessions: 0, users: 0 },
        changePct: 0,
        error: data.error || 'Failed to fetch AI traffic'
      };
    }
    return data;
  } catch (err: any) {
    return {
      success: false,
      current: { sessions: 0, users: 0, platforms: [] },
      previous: { sessions: 0, users: 0 },
      changePct: 0,
      error: err.message
    };
  }
};

export interface GrokBacklinkDetail {
  url?: string;
  dr?: number | string;
  type?: string;
  anchor?: string;
  target_url?: string;
}

export interface GrokWeeklyUpdate {
  id: string;
  client_id: string;
  client_code: string;
  client_name: string;
  short_code: string;
  project_owner_name: string;
  project_owner_code: string;
  week_start_date: string;
  summary: string;
  completed_tasks: string[];
  in_progress: string[];
  blockers: string[];
  next_actions: string[];
  backlinks_built: number;
  backlinks_details: GrokBacklinkDetail[];
  blogs_published: number;
  pages_optimized: number;
  tech_fixes: number;
  source: string;
  received_at: string;
  updated_at: string;
}

export const getGrokWeeklyUpdates = async (weekStart?: string, clientId?: string): Promise<{
  success: boolean;
  tableMissing?: boolean;
  availableWeeks: string[];
  updates: GrokWeeklyUpdate[];
  error?: string;
}> => {
  try {
    const params = new URLSearchParams();
    if (weekStart && weekStart !== 'all') params.append('weekStart', weekStart);
    if (clientId && clientId !== 'all') params.append('clientId', clientId);
    const qs = params.toString();
    const res = await fetch(`/api/grok/weekly-updates${qs ? `?${qs}` : ''}`, { cache: 'no-store' });
    const data = await res.json();
    if (!res.ok) {
      return { success: false, availableWeeks: [], updates: [], error: data.error || 'Failed to load updates' };
    }
    return data;
  } catch (err: any) {
    return { success: false, availableWeeks: [], updates: [], error: err.message };
  }
};

