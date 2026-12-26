import { BookOpenText, HandHeart, HeartPulse, LucideIcon, ShieldAlert, Landmark, MapPin } from 'lucide-react-native';

/**
 * The umrah guide's structure; its texts are in the locale files under umrahGuideScreen.
 * Rulings follow "Hac ve Umre ile İlgili Fetvalar" (Din İşleri Yüksek Kurulu, 2025), numbers in the comments are its fatwas.
 */
export type UmrahSchool = 'hanafi' | 'shafii';
export const UMRAH_SCHOOLS: UmrahSchool[] = ['hanafi', 'shafii'];

type BySchool = Record<UmrahSchool, string>;

/** One line of the guide; `hanafi`/`shafii` replace `text` where the two schools differ */
export interface UmrahGuidePoint extends Partial<BySchool> {
    title?: string;
    text?: string;
    /** Key in UMRAH_PLACES: the point links to directions there */
    place?: string;
}

/** Coordinates from OpenStreetMap */
export const UMRAH_PLACES: Record<string, { lat: number; lng: number }> = {
    tanim: { lat: 21.46771, lng: 39.80137 },
    jiranah: { lat: 21.56818, lng: 39.95114 },
    dhulhulayfah: { lat: 24.41364, lng: 39.54299 },
};

interface GuideStep {
    id: string;
    /** Has a ruling in the locale file (steps.<id>.ruling) */
    ruled?: boolean;
    duaIds: string[];
    counter?: boolean;
}

export const UMRAH_STEPS: GuideStep[] = [
    { id: 'prepare', duaIds: [] },
    // 21-25, 31, 40, 152
    { id: 'ihram', ruled: true, duaIds: ['ihram-2', 'ihram-1'] },
    { id: 'haram', duaIds: ['harem-1', 'harem-2'] },
    // 77-79, 86, 100, 128
    { id: 'tawaf', ruled: true, duaIds: ['tawaf-1', 'tawaf-2', 'tawaf-4', 'tawaf-3', 'tawaf-5'], counter: true },
    // 80, 81, 83
    { id: 'tawafPrayer', ruled: true, duaIds: ['makam-1', 'zemzem-1'] },
    // 105, 107, 128
    { id: 'say', ruled: true, duaIds: ['say-1', 'say-2', 'say-3', 'say-4'], counter: true },
    // 58, 60, 168
    { id: 'haircut', ruled: true, duaIds: ['ihram-3'] },
];

export const UMRAH_TOPICS: { id: string; Icon: LucideIcon }[] = [
    // 31, 41, 43-48, 62, 67
    { id: 'prohibitions', Icon: ShieldAlert },
    // 24, 53, 57, 86, 94, 96, 99, 100, 104, 105, 107
    { id: 'problems', Icon: HandHeart },
    // 150-152, 155, 161, 164, 167, 168
    { id: 'women', Icon: HeartPulse },
    // 25, 26; Hac İlmihali pp. 53-54, 198
    { id: 'ihramPlaces', Icon: MapPin },
    // 26, 75, 131, 175; Hac İlmihali pp. 66-70, 197; Diyanet İlmihal I p. 544; Shafi'i: Nihâyetü'l-muhtâc 3/258, 3/315-316
    { id: 'after', Icon: BookOpenText },
    // 187, 188
    { id: 'medina', Icon: Landmark },
];

export const pointText = (point: UmrahGuidePoint, school: UmrahSchool): string => point[school] ?? point.text ?? '';
