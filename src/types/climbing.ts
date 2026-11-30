export type ClimbType = 'Boulder' | 'TR' | 'Sport' | 'Trad' | 'Aid';

export type GradeBracket = 'all' | 'easy' | 'moderate' | 'hard';

export type RouteSortOption = 'stars' | 'grade-asc' | 'grade-desc' | 'name' | 'nearest';

export interface ClimbingArea {
  id: string;
  name: string;
  description: string;
  lat: number;
  lng: number;
  elevationFt: number | null;
  routeCount: number;
  typesSummary: Record<ClimbType, number>;
  gradeRange: string;
  mpUrl: string;
  theCragUrl: string;
}

export interface ClimbingRoute {
  id: string;
  name: string;
  areaId: string;
  areaName: string;
  subArea: string;
  types: ClimbType[];
  grade: string;
  gradeSort: number;
  stars: number;
  pitches: number;
  lengthFt: number | null;
  lat: number;
  lng: number;
  hasExactGps: boolean;
  description: string;
  imageUrl?: string | null;
  mpUrl: string;
}

export interface RouteWithDisplayCoords extends ClimbingRoute {
  displayLat: number;
  displayLng: number;
}

export interface TrailLine {
  id: string;
  name: string;
  category: string;
  coordinates: [number, number][]; // [lng, lat]
}

export interface PointOfInterest {
  id: string;
  name: string;
  category: 'parking' | 'trailhead' | 'landmark';
  lat: number;
  lng: number;
  description: string;
}

export interface WoodsonDataset {
  meta: {
    generatedAt: string;
    sourcesUsed: string[];
    mpBlocked: boolean;
    theCragBlocked: boolean;
    areaCount: number;
    routeCount: number;
    poiCount: number;
    kmlPointCount: number;
    bounds: {
      minLat: number;
      maxLat: number;
      minLng: number;
      maxLng: number;
    };
  };
  areas: ClimbingArea[];
  routes: ClimbingRoute[];
  trails: TrailLine[];
  pointsOfInterest: PointOfInterest[];
}

export interface FilterState {
  search: string;
  selectedTypes: ClimbType[];
  gradeBracket: GradeBracket;
  minStars: number;
  onlySaved: boolean;
}
