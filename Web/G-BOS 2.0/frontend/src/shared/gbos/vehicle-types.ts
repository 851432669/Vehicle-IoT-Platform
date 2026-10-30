export type VehicleCategory = 'passenger' | 'commercial' | 'bus';
export interface PublicVehicle {
  id: string;
  name: string;
  english: string;
  category: Exclude<VehicleCategory, 'passenger'>;
  energy: string;
  headline: string;
  summary: string;
  story: string;
  tags: string[];
  aliases: string[];
  image: string;
  thumbnail: string;
  sourceImage: string;
  sourcePage: string;
}
