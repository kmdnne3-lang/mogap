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
  banned: number | boolean;
}

export interface AppSettings {
  about: string;
  version: string;
  force_update: string | number | boolean;
  min_ver: string;
  announcement: string;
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
  top: { name: string; views: number }[];
}
