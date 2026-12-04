import type { Express, Request, Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';

interface GrokRouteDeps {
  supabase: SupabaseClient;
}

interface IncomingGrokUpdate {
  client_code?: string;
  client_id?: string;
  client_name?: string;
  week_start_date?: string;
  summary?: string;
  completed_tasks?: string[];
  in_progress?: string[];
  blockers?: string[];
  next_actions?: string[];
  backlinks_built?: number;
  backlinks_details?: Array<{ url?: string; dr?: number | string; type?: string; anchor?: string; target_url?: string }>;
  blogs_published?: number;
  pages_optimized?: number;
  tech_fixes?: number;
  schema_updates?: number;
  internal_links?: number;
  source?: string;
}

function getCurrentMondayIso(): string {
  const now = new Date();
  const day = now.getUTCDay();
  const diff = now.getUTCDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), diff));
  return monday.toISOString().slice(0, 10);
}

function normalizeStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map(item => (typeof item === 'string' ? item.trim() : item ? JSON.stringify(item) : ''))
    .filter(Boolean);
}

function toSafeInt(val: unknown): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : undefined;
}

function normalizeWeekStart(raw?: string): string {
  if (!raw || typeof raw !== 'string') return getCurrentMondayIso();
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return getCurrentMondayIso();
}

export function registerGrokWeeklyUpdatesRoutes(app: Express, deps: GrokRouteDeps) {
  const { supabase } = deps;

  // POST /api/grok/weekly-update
  // Secured with x-grok-secret header matching process.env.GROK_WEBHOOK_SECRET
  // Accepts a single client object, an array of objects, or { updates: [...] }
  app.post('/api/grok/weekly-update', async (req: Request, res: Response) => {
    const expectedSecret = (process.env.GROK_WEBHOOK_SECRET || '').trim();
    const providedSecret = String(req.headers['x-grok-secret'] || '').trim();

    if (!expectedSecret) {
      console.error('[GROK_WEEKLY_UPDATE] GROK_WEBHOOK_SECRET is not configured on server.');
      return res.status(503).json({
        success: false,
        error: 'GROK_WEBHOOK_SECRET is not configured on the server.'
      });
    }

    if (!providedSecret || providedSecret !== expectedSecret) {
      console.warn('[GROK_WEEKLY_UPDATE] Unauthorized request rejected (invalid x-grok-secret).');
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: invalid or missing x-grok-secret header.'
      });
    }

    try {
      const body = req.body;
      let items: IncomingGrokUpdate[] = [];

      if (Array.isArray(body)) {
        items = body;
      } else if (body && Array.isArray(body.updates)) {
        items = body.updates;
      } else if (body && typeof body === 'object' && (body.client_code || body.client_id || body.client_name)) {
        items = [body];
      }

      if (items.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'No client updates provided. Send a client object or { "updates": [...] }.'
        });
      }

      const { data: allClients, error: clientsErr } = await supabase
        .from('clients')
        .select('id, name, short_code, project_owner_name, project_owner_code');

      if (clientsErr) {
        throw new Error(`Failed to load clients: ${clientsErr.message}`);
      }

      const clientsList = allClients || [];
      const resolveClient = (item: IncomingGrokUpdate) => {
        const rawCode = (item.client_code || '').trim().toLowerCase();
        const rawId = (item.client_id || '').trim().toLowerCase();
        const rawName = (item.client_name || '').trim().toLowerCase();

        // 1. Exact UUID match
        if (rawId) {
          const byId = clientsList.find(c => c.id.toLowerCase() === rawId);
          if (byId) return byId;
        }
        // 2. Exact short_code match (e.g. AA, CBC, SDS, EAH, MP, WAD)
        const codeCandidate = rawCode || rawId;
        if (codeCandidate) {
          const byCode = clientsList.find(c => (c.short_code || '').trim().toLowerCase() === codeCandidate);
          if (byCode) return byCode;
        }
        // 3. Normalized name match
        const cleanQuery = (rawName || rawCode || rawId).replace(/[^a-z0-9]/g, '');
        if (cleanQuery) {
          const byName = clientsList.find(c => {
            const cName = (c.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
            return cName === cleanQuery || cName.includes(cleanQuery) || cleanQuery.includes(cName);
          });
          if (byName) return byName;
        }
        return null;
      };

      const saved: Array<{ client_code: string; client_name: string; week_start_date: string; backlinks_built: number }> = [];
      const skipped: Array<{ input: string; reason: string }> = [];
      let tableMissing = false;

      for (const item of items) {
        const client = resolveClient(item);
        if (!client) {
          skipped.push({
            input: item.client_code || item.client_id || item.client_name || '(unknown)',
            reason: 'Client not found in Mission Control'
          });
          continue;
        }

        const weekStartDate = normalizeWeekStart(item.week_start_date);
        const completedTasks = normalizeStringArray(item.completed_tasks);
        const inProgress = normalizeStringArray(item.in_progress);
        const blockers = normalizeStringArray(item.blockers);
        const nextActions = normalizeStringArray(item.next_actions);
        const backlinksDetails = Array.isArray(item.backlinks_details) ? item.backlinks_details : [];

        const backlinksBuilt = toSafeInt(item.backlinks_built) ?? (backlinksDetails.length > 0 ? backlinksDetails.length : undefined);
        const blogsPublished = toSafeInt(item.blogs_published);
        const pagesOptimized = toSafeInt(item.pages_optimized);
        const techFixes = toSafeInt(item.tech_fixes);
        const schemaUpdates = toSafeInt(item.schema_updates);
        const internalLinks = toSafeInt(item.internal_links);
        const summary = typeof item.summary === 'string' ? item.summary.trim() : '';

        // 1. Upsert full structured update into grok_weekly_updates
        const { error: upsertErr } = await supabase
          .from('grok_weekly_updates')
          .upsert(
            {
              client_id: client.id,
              client_code: client.short_code || item.client_code || client.name,
              week_start_date: weekStartDate,
              summary,
              completed_tasks: completedTasks,
              in_progress: inProgress,
              blockers,
              next_actions: nextActions,
              backlinks_built: backlinksBuilt ?? 0,
              backlinks_details: backlinksDetails,
              blogs_published: blogsPublished ?? 0,
              pages_optimized: pagesOptimized ?? 0,
              tech_fixes: techFixes ?? 0,
              source: item.source || 'grok-bot',
              raw_payload: item,
              updated_at: new Date().toISOString()
            },
            { onConflict: 'client_id,week_start_date' }
          );

        if (upsertErr) {
          if (upsertErr.code === '42P01' || upsertErr.message?.includes('grok_weekly_updates')) {
            tableMissing = true;
          } else {
            console.error(`[GROK_WEEKLY_UPDATE] Upsert error for ${client.name}:`, upsertErr);
            skipped.push({ input: client.short_code || client.name, reason: upsertErr.message });
            continue;
          }
        }

        // 2. Safely sync ONLY deliverable/work fields into weekly_data (NEVER touching leads, GA4, or GSC)
        try {
          const { data: existingWeek } = await supabase
            .from('weekly_data')
            .select('id')
            .eq('client_id', client.id)
            .eq('week_start_date', weekStartDate)
            .maybeSingle();

          const weeklyPatch: Record<string, any> = {};
          if (backlinksBuilt !== undefined) weeklyPatch.backlinks_built = backlinksBuilt;
          if (blogsPublished !== undefined) weeklyPatch.blogs_published = blogsPublished;
          if (pagesOptimized !== undefined) weeklyPatch.pages_optimized = pagesOptimized;
          if (techFixes !== undefined) weeklyPatch.tech_fixes = techFixes;
          if (schemaUpdates !== undefined) weeklyPatch.schema_updates = schemaUpdates;
          if (internalLinks !== undefined) weeklyPatch.internal_links = internalLinks;
          if (summary) weeklyPatch.weekly_activity_summary = summary;
          if (nextActions.length > 0) weeklyPatch.next_seo_action = nextActions.join(' • ');

          if (Object.keys(weeklyPatch).length > 0) {
            if (existingWeek) {
              await supabase.from('weekly_data').update(weeklyPatch).eq('id', existingWeek.id);
            } else {
              await supabase.from('weekly_data').insert({
                client_id: client.id,
                week_start_date: weekStartDate,
                technical_score: 90,
                ...weeklyPatch
              });
            }
          }
        } catch (wdErr) {
          console.warn(`[GROK_WEEKLY_UPDATE] weekly_data sync warning for ${client.name}:`, wdErr);
        }

        saved.push({
          client_code: client.short_code || client.name,
          client_name: client.name,
          week_start_date: weekStartDate,
          backlinks_built: backlinksBuilt ?? 0
        });
      }

      console.log(`[GROK_WEEKLY_UPDATE] Processed ${saved.length} saved, ${skipped.length} skipped.`);
      return res.json({
        success: true,
        savedCount: saved.length,
        skippedCount: skipped.length,
        tableMissing,
        saved,
        skipped
      });
    } catch (err: any) {
      console.error('[GROK_WEEKLY_UPDATE] Fatal error:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Failed to save weekly update' });
    }
  });

  // GET /api/grok/weekly-updates
  // Returns saved weekly updates enriched with client metadata + available weeks
  app.get('/api/grok/weekly-updates', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const { weekStart, clientId, limit } = req.query as { weekStart?: string; clientId?: string; limit?: string };

    try {
      const [{ data: clients }, { data: weeksRows, error: weeksErr }] = await Promise.all([
        supabase.from('clients').select('id, name, short_code, project_owner_name, project_owner_code'),
        supabase.from('grok_weekly_updates').select('week_start_date').order('week_start_date', { ascending: false }).limit(200)
      ]);

      if (weeksErr) {
        if (weeksErr.code === '42P01' || weeksErr.message?.includes('grok_weekly_updates')) {
          return res.json({ success: true, tableMissing: true, availableWeeks: [], updates: [] });
        }
        throw weeksErr;
      }

      const availableWeeks = Array.from(new Set((weeksRows || []).map((r: any) => r.week_start_date).filter(Boolean)));

      let query = supabase
        .from('grok_weekly_updates')
        .select('*')
        .order('week_start_date', { ascending: false })
        .order('updated_at', { ascending: false });

      if (weekStart && weekStart !== 'all') {
        query = query.eq('week_start_date', weekStart);
      }
      if (clientId && clientId !== 'all') {
        query = query.eq('client_id', clientId);
      }
      query = query.limit(Math.min(200, Math.max(1, parseInt(limit || '100', 10) || 100)));

      const { data: rows, error } = await query;
      if (error) throw error;

      const clientMap = new Map((clients || []).map(c => [c.id, c]));
      const updates = (rows || []).map((row: any) => {
        const c = clientMap.get(row.client_id);
        return {
          ...row,
          client_name: c?.name || row.client_code,
          short_code: c?.short_code || row.client_code,
          project_owner_name: c?.project_owner_name || 'Unassigned',
          project_owner_code: c?.project_owner_code || '-'
        };
      });

      return res.json({
        success: true,
        tableMissing: false,
        availableWeeks,
        updates
      });
    } catch (err: any) {
      console.error('[GROK_WEEKLY_UPDATE] GET error:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load weekly updates' });
    }
  });
}
