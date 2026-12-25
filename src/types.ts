export type Category = 'landmark' | 'academic' | 'living' | 'sports';
export type BuildingKind = 'library' | 'courtyard' | 'slab' | 'canteen' | 'hall' | 'stadium' | 'courts' | 'gate';
export type Point3 = [number, number, number];
export interface SceneLandmark {
  id: string;
  name: string;
  anchor: Point3;
}
export interface CampusBuilding {
  id: string;
  name: string;
  shortName: string;
  category: Category;
  kind: BuildingKind;
  position: Point3;
  width: number;
  depth: number;
  floors: number;
  rotation?: number;
  accent?: string;
  description: string;
  planNumber?: number;
  aliases?: string[];
  image: string;
  photoCaption: string;
  featured?: boolean;
}
export interface CameraPose {
  position: Point3;
  target: Point3;
}
