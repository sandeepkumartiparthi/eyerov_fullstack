export const EQUIPMENT_STATUSES = [
  'Available',
  'Deployed',
  'Maintenance',
  'Offline'
] as const;

export type EquipmentStatus = (typeof EQUIPMENT_STATUSES)[number];

export const EQUIPMENT_TYPES = [
  'ROV',
  'Sensor',
  'Sonar',
  'Camera',
  'Lighting',
  'Tether',
  'Power',
  'Tooling',
  'Navigation',
  'Telemetry',
  'Control'
] as const;

export interface User {
  id: number | string;
  username: string;
  role: string;
}

export interface EquipmentItem {
  id: number;
  name: string;
  type: string;
  status: EquipmentStatus;
  updated_by: string;
  created_at: string;
  updated_at: string;
}

export interface ActivityLog {
  id: number;
  equipment_id: number | null;
  equipment_name: string;
  action: string;
  from_status: string | null;
  to_status: string | null;
  actor: string;
  created_at: string;
}

export type WsEvent =
  | { event: 'ws:connected'; payload: { connectedClients: number } }
  | { event: 'equipment:created'; payload: { item: EquipmentItem; log: ActivityLog } }
  | { event: 'equipment:updated'; payload: { item: EquipmentItem; log: ActivityLog } }
  | { event: 'equipment:deleted'; payload: { id: number; log: ActivityLog } };
