import {
  FlaskConicalIcon,
  Gamepad2Icon,
  GaugeIcon,
  HeartPulseIcon,
  HouseIcon,
  InfoIcon,
  JoystickIcon,
  SettingsIcon,
  type LucideIcon,
} from 'lucide-react';
import type { Screen } from '../screens.ts';

export const SCREEN_ICONS: Record<Screen, LucideIcon> = {
  home: HouseIcon,
  measure: GaugeIcon,
  health: HeartPulseIcon,
  games: Gamepad2Icon,
  controller: JoystickIcon,
  lab: FlaskConicalIcon,
  settings: SettingsIcon,
  about: InfoIcon,
};
