import Dexie, { type EntityTable } from "dexie";
import type { Equipment, MaintenancePlanRecord, MaintenanceTask, SparePart, StockMovement, SyncQueueItem } from "./types";

class AljazeeraDatabase extends Dexie {
  equipment!: EntityTable<Equipment, "id">;
  maintenanceTasks!: EntityTable<MaintenanceTask, "id">;
  maintenancePlans!: EntityTable<MaintenancePlanRecord, "sourceDocumentId">;
  spareParts!: EntityTable<SparePart, "id">;
  stockMovements!: EntityTable<StockMovement, "id">;
  syncQueue!: EntityTable<SyncQueueItem, "id">;

  constructor() {
    super("AljazeeraMaintenanceDB");
    this.version(1).stores({
      equipment: "++id,&code,name,category,status,updatedAt,syncState",
      maintenanceTasks: "++id,equipmentCode,dueDate,status,assignedTo,updatedAt,syncState",
      spareParts: "++id,&code,name,quantity,updatedAt,syncState",
      stockMovements: "++id,partCode,movement,createdAt,syncState",
      syncQueue: "++id,table,recordId,createdAt"
    });
    this.version(2).stores({
      equipment: "++id,&code,name,category,status,updatedAt,syncState,sourceDocumentId",
      maintenanceTasks: "++id,equipmentCode,dueDate,status,assignedTo,updatedAt,syncState,&sourceKey,sourceDocumentId",
      maintenancePlans: "&sourceDocumentId,kind,equipmentCode,frequency,status,importedAt",
      spareParts: "++id,&code,name,quantity,updatedAt,syncState",
      stockMovements: "++id,partCode,movement,createdAt,syncState",
      syncQueue: "++id,table,recordId,createdAt"
    });
  }
}

export const db = new AljazeeraDatabase();

export async function getLocalCounts() {
  const [equipment, tasks, parts, pending] = await Promise.all([
    db.equipment.count(),
    db.maintenanceTasks.count(),
    db.spareParts.count(),
    db.syncQueue.count()
  ]);
  return { equipment, tasks, parts, pending };
}