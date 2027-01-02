import React from 'react';
import { ArrowUp, ArrowUpLeft, ArrowUpRight, CornerUpLeft, CornerUpRight, Flag, Footprints, LucideIcon, RotateCw, Undo2 } from 'lucide-react-native';
import type { RouteDirection, RouteStep } from '@/utils/routing';

const TURNS: Record<RouteDirection, LucideIcon> = {
    'straight': ArrowUp, 'slight-left': ArrowUpLeft, 'left': CornerUpLeft, 'sharp-left': CornerUpLeft,
    'slight-right': ArrowUpRight, 'right': CornerUpRight, 'sharp-right': CornerUpRight, 'uturn': Undo2,
};

const iconOf = (step: RouteStep): LucideIcon => {
    if (step.kind === 'arrive') return Flag;
    if (step.kind === 'roundabout') return RotateCw;
    if (step.kind === 'steps' || step.kind === 'escalator') return Footprints;
    return TURNS[step.direction ?? 'straight'];
};

export const StepIcon: React.FC<{ step: RouteStep; size: number; color: string }> = ({ step, size, color }) => {
    const Icon = iconOf(step);
    return <Icon size={size} color={color} />;
};
