import {
    Banknote, BedDouble, Bus, CarTaxiFront, CircleParking, Coffee, DoorOpen, Droplets, Fuel, Hospital, Info, Landmark, Library, LucideIcon, Mail, MapPin,
    Mountain, MoveVertical, Pill, Plane, Shield, ShoppingBasket, Star, Tent, Toilet, TrainFront, Utensils, Car,
} from 'lucide-react-native';
import type { PlaceKind } from '@/utils/mapPlaces';

export const KIND_ICONS: Record<PlaceKind, LucideIcon> = {
    airport: Plane, area: MapPin, atm: Banknote, bank: Banknote, bus: Bus, cafe: Coffee, camp: Tent, car_rental: Car, clinic: Hospital, elevator: MoveVertical,
    exchange: Banknote, food: Utensils, fuel: Fuel, gate: DoorOpen, hospital: Hospital, hotel: BedDouble, info: Info, library: Library, market: ShoppingBasket,
    mosque: Landmark, parking: CircleParking, peak: Mountain, pharmacy: Pill, police: Shield, post: Mail, shop: ShoppingBasket, sight: Star,
    station: TrainFront, taxi: CarTaxiFront, toilets: Toilet, water: Droplets, wudu: Droplets,
};
