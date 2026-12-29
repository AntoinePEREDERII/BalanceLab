import {
  BinaryIcon,
  FlaskConicalIcon,
  Gamepad2Icon,
  GaugeIcon,
  HeartPulseIcon,
  HouseIcon,
  InfoIcon,
  JoystickIcon,
  SettingsIcon,
  PlugIcon,
  type LucideIcon,
} from 'lucide-react';
import type { Screen } from '../screens.ts';

export const SCREEN_ICONS: Record<Screen, LucideIcon> = {
  home: HouseIcon,
  connect: PlugIcon,
  measure: GaugeIcon,
  health: HeartPulseIcon,
  games: Gamepad2Icon,
  controller: JoystickIcon,
  lab: FlaskConicalIcon,
  diagnostics: BinaryIcon,
  settings: SettingsIcon,
  about: InfoIcon,
};
