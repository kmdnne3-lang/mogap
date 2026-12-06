export type TitleType = 'movie' | 'series';

export interface Title {
  id?: number;
  type: TitleType;
  name: string;
  nameEn: string;
  year: number | null;
  imdb: number | null;
  rating: number | null;
  genres: string;
  poster: string;
  backdrop: string;
  description: string;
  categoryId: number | null;
  categoryName?: string;
  featured: number | boolean;
  published: number | boolean;
  views?: number;
  downloads?: number;
  country?: string;
  director?: string;
  actors?: string;
  ageRating?: string;
  durationMin?: number | null;
  trailer?: string;
  subtitles?: string;
  editorPick?: number | boolean;
  sortOrder?: number;
  createdAt?: number;
  updatedAt?: number;
}

export interface Source {
  quality: string;
  url: string;
  r2key?: string;
}

export interface Episode {
  id?: number;
  titleId?: number;
  seasonId: number | null;
  number: number;
  name: string;
  durationMin: number | null;
  subtitle: string;
  sizeMb: number | null;
  image?: string;
  sources: Source[];
  published?: number | boolean;
}

export interface Season {
  id?: number;
  titleId?: number;
  number: number;
  name: string;
  eps: Episode[];
}

export interface Category {
  id?: number;
  name: string;
  slug: string;
  sort: number;
}

export interface Banner {
  id?: number;
  titleId: number | null;
  image: string;
  sort: number;
  active: number | boolean;
}

export interface User {
  id: number;
  email: string;
  name: string;
  createdAt: string;
  lastLogin?: number | null;
  banned: number | boolean;
  vipUntil?: number | null;
}

export interface MediaLink {
  id?: number;
  titleId: number | null;
  titleName?: string;
  episodeId: number | null;
  kind: 'download' | 'play';
  quality: string;
  sizeMb: number | null;
  server: string;
  url: string;
  status: string;
  subtitle: string;
  createdAt?: number;
}

export interface Plan {
  id?: number;
  name: string;
  description: string;
  price: number;
  durationDays: number;
  active: number | boolean;
}

export interface Subscription {
  id: number;
  userId: number;
  userEmail: string;
  planId: number;
  planName: string;
  startsAt: number;
  expiresAt: number;
  active: number | boolean;
}

export interface Purchase {
  id: number;
  userId: number;
  userEmail: string;
  planName: string;
  amount: number;
  status: string;
  createdAt: number;
}

export interface NotificationItem {
  id: number;
  userId: number | null;
  title: string;
  body: string;
  kind: string;
  createdAt: number;
}

export interface AdminAccount {
  id: number;
  username: string;
  role: string;
  createdAt: number;
  lastLogin: number | null;
}

export interface AppSettings {
  about: string;
  version: string;
  force_update: string | number | boolean;
  min_ver: string;
  announcement: string;
  app_name?: string;
  app_logo?: string;
  home_sections?: string;
  two_fa_enabled?: string;
  login_max_attempts?: string;
}

export interface AuditEntry {
  id: number;
  username: string;
  action: string;
  details: string;
  createdAt: string;
}

export interface Stats {
  users: number;
  movies: number;
  series: number;
  episodes: number;
  views: number;
  downloads: number;
  vips: number;
  viewsToday: number;
  daily: { day: string; views: number; downloads: number }[];
  monthly: { month: string; views: number; downloads: number }[];
  top: { id: number; name: string; views: number; downloads: number }[];
  recentTitles: { id: number; name: string; type: string; poster: string; created_at: number }[];
  recentUsers: { id: number; email: string; name: string; created_at: number }[];
}

export const HOME_SECTIONS: { key: string; label: string }[] = [
  { key: 'slider', label: 'اسلایدر تبلیغاتی' },
  { key: 'featured', label: 'فیلم‌های ویژه' },
  { key: 'latest_movies', label: 'جدیدترین فیلم‌ها' },
  { key: 'latest_series', label: 'جدیدترین سریال‌ها' },
  { key: 'top', label: 'پربازدیدترین‌ها' },
  { key: 'popular', label: 'محبوب‌ترین‌ها' },
  { key: 'editor_pick', label: 'پیشنهاد سردبیر' },
];
