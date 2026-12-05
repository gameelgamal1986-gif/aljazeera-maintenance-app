export type EquipmentStatus = "active" | "out_of_service" | "hidden";
export type TaskStatus = "scheduled" | "in_progress" | "completed" | "overdue";

export interface Equipment {
  id?: number;
  code: string;
  name: string;
  category: string;
  manufacturer?: string;
  model?: string;
  refrigerant?: string;
  location?: string;
  notes?: string;
  status: EquipmentStatus;
  updatedAt: string;
  syncState: "local" | "pending" | "synced";
  sourceDocumentId?: string;
  sourceData?: Record<string, unknown>;
}

export interface MaintenanceTask {
  id?: number;
  equipmentCode: string;
  title: string;
  dueDate: string;
  status: TaskStatus;
  assignedTo?: string;
  result?: string;
  notes?: string;
  completedAt?: string;
  updatedAt: string;
  syncState: "local" | "pending" | "synced";
  sourceKey?: string;
  sourceDocumentId?: string;
}

export interface MaintenancePlanRecord {
  sourceDocumentId: string;
  kind: "plan" | "taskDocument";
  equipmentCode?: string;
  title?: string;
  frequency?: string;
  status?: string;
  sourceData: Record<string, unknown>;
  importedAt: string;
}

export interface SparePart {
  id?: number;
  code: string;
  name: string;
  unit: string;
  quantity: number;
  minimumQuantity: number;
  location?: string;
  updatedAt: string;
  syncState: "local" | "pending" | "synced";
}

export interface StockMovement {
  id?: number;
  partCode: string;
  movement: "receipt" | "issue" | "adjustment";
  quantity: number;
  reference?: string;
  notes?: string;
  createdAt: string;
  syncState: "local" | "pending" | "synced";
}

export interface SyncQueueItem {
  id?: number;
  table: "equipment" | "maintenanceTasks" | "spareParts" | "stockMovements";
  recordId: number;
  operation: "create" | "update" | "delete";
  createdAt: string;
}