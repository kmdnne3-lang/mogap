-- MoGap D1 schema v2: panel features (links, VIP, notifications, stats, admins)
-- titles: extended metadata
ALTER TABLE titles ADD COLUMN country TEXT DEFAULT '';
ALTER TABLE titles ADD COLUMN director TEXT DEFAULT '';
ALTER TABLE titles ADD COLUMN actors TEXT DEFAULT '';
ALTER TABLE titles ADD COLUMN age_rating TEXT DEFAULT '';
ALTER TABLE titles ADD COLUMN duration_min INTEGER DEFAULT 0;
ALTER TABLE titles ADD COLUMN trailer TEXT DEFAULT '';
ALTER TABLE titles ADD COLUMN subtitles TEXT DEFAULT '';
ALTER TABLE titles ADD COLUMN downloads INTEGER DEFAULT 0;
ALTER TABLE titles ADD COLUMN editor_pick INTEGER DEFAULT 0;
ALTER TABLE titles ADD COLUMN sort_order INTEGER DEFAULT 0;

-- episodes: per-episode thumbnail
ALTER TABLE episodes ADD COLUMN image TEXT DEFAULT '';

-- admins: role based access ('admin' | 'editor' | 'viewer')
ALTER TABLE admins ADD COLUMN role TEXT NOT NULL DEFAULT 'admin';

-- users: role + vip display
ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user';

-- download/play link manager
CREATE TABLE IF NOT EXISTS links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title_id INTEGER NOT NULL,
  episode_id INTEGER,
  kind TEXT NOT NULL DEFAULT 'download',      -- 'download' | 'play'
  quality TEXT DEFAULT '',
  size_mb REAL DEFAULT 0,
  server TEXT DEFAULT '',
  url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ok',          -- 'ok' | 'broken' | 'unknown'
  subtitle TEXT DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_links_title ON links(title_id);
CREATE INDEX IF NOT EXISTS idx_links_ep ON links(episode_id);

-- VIP subscription plans
CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  price INTEGER NOT NULL DEFAULT 0,
  duration_days INTEGER NOT NULL DEFAULT 30,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

-- user subscriptions (active VIP)
CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  plan_id INTEGER NOT NULL,
  starts_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_subs_user ON subscriptions(user_id);

-- purchase history
CREATE TABLE IF NOT EXISTS purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  plan_id INTEGER NOT NULL,
  amount INTEGER DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'paid',
  created_at INTEGER NOT NULL
);

-- push/announcements
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,                             -- NULL = broadcast to everyone
  title TEXT NOT NULL,
  body TEXT DEFAULT '',
  kind TEXT DEFAULT 'general',                 -- 'general' | 'new_episode' | 'new_movie' | 'renew'
  created_at INTEGER NOT NULL
);

-- daily view counters for charts (day = YYYY-MM-DD UTC)
CREATE TABLE IF NOT EXISTS view_stats (
  day TEXT PRIMARY KEY,
  views INTEGER NOT NULL DEFAULT 0,
  downloads INTEGER NOT NULL DEFAULT 0
);

-- default home sections order (editable in panel)
INSERT OR IGNORE INTO settings (key, value) VALUES
  ('home_sections', '["slider","featured","latest_movies","latest_series","top","editor_pick"]'),
  ('app_name', 'MoGap'),
  ('app_logo', ''),
  ('two_fa_enabled', '0'),
  ('login_max_attempts', '5');
