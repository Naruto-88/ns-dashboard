-- ==========================================================
-- GROK BOT WEEKLY UPDATES TABLE
-- Stores structured Friday 1pm weekly client updates + backlink counts
-- 100% Isolated: does not modify existing leads, GA4, or GSC tables
-- ==========================================================

CREATE TABLE IF NOT EXISTS public.grok_weekly_updates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
    client_code TEXT NOT NULL,
    week_start_date DATE NOT NULL,

    -- Executive Summary & Task Lists
    summary TEXT DEFAULT '',
    completed_tasks JSONB DEFAULT '[]'::jsonb,
    in_progress JSONB DEFAULT '[]'::jsonb,
    blockers JSONB DEFAULT '[]'::jsonb,
    next_actions JSONB DEFAULT '[]'::jsonb,

    -- Deliverable & Backlink Counts (from Work Log & Backlinks Sheet)
    backlinks_built INTEGER DEFAULT 0,
    backlinks_details JSONB DEFAULT '[]'::jsonb,
    blogs_published INTEGER DEFAULT 0,
    pages_optimized INTEGER DEFAULT 0,
    tech_fixes INTEGER DEFAULT 0,

    -- Metadata
    source TEXT DEFAULT 'grok-bot',
    raw_payload JSONB DEFAULT '{}'::jsonb,
    received_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),

    CONSTRAINT uq_grok_weekly_update_client_week UNIQUE (client_id, week_start_date)
);

CREATE INDEX IF NOT EXISTS idx_grok_weekly_updates_week ON public.grok_weekly_updates (week_start_date DESC);
CREATE INDEX IF NOT EXISTS idx_grok_weekly_updates_client ON public.grok_weekly_updates (client_id, week_start_date DESC);

ALTER TABLE public.grok_weekly_updates ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow all read access to grok_weekly_updates') THEN
    CREATE POLICY "Allow all read access to grok_weekly_updates" ON public.grok_weekly_updates FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Allow all write access to grok_weekly_updates') THEN
    CREATE POLICY "Allow all write access to grok_weekly_updates" ON public.grok_weekly_updates FOR ALL USING (true);
  END IF;
END $$;
