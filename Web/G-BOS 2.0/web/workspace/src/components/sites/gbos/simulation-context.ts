import { beijingDate } from "./beijing-time";

let snapshotDate = "";
export function setBusinessSnapshotDate(date: string) { snapshotDate = date; }
export function businessArchiveDate() { return snapshotDate; }
export function businessDate() {
  return beijingDate();
}
