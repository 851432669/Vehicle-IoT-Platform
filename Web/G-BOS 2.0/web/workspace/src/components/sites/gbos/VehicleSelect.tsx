"use client";

import type { ComponentProps } from "react";
import { useBackendMode } from "./business-api";
import { vehicles, type Vehicle } from "./data";
import { GbosSelect, type SelectChoice } from "./GbosSelect";
import { monitorVehicleGroup } from "./fleet-regions";
import { mergeOrganizationFleet, organizationSegments, unassignedOrganizationId, useVehicleOrganizations, type OrganizationSegment } from "./vehicle-organizations";

type Props = Omit<ComponentProps<typeof GbosSelect>, "options"> & {
  allowedChoices?: readonly SelectChoice[];
  valueKind?: "id" | "name";
  fleet?: readonly Vehicle[];
};

export function VehicleSelect({ allowedChoices, valueKind = "id", fleet, disabled, placeholder, ...props }: Props) {
  const backend = useBackendMode();
  const { directory, error } = useVehicleOrganizations();
  const all = mergeOrganizationFleet(vehicles, directory);
  const byId = new Map(all.map(vehicle => [vehicle.id, vehicle]));
  for (const vehicle of fleet ?? []) if (!byId.has(vehicle.id)) byId.set(vehicle.id, vehicle);
  const byName = new Map([...byId.values()].map(vehicle => [vehicle.name, vehicle]));
  const pathIndex = directory ? organizationSegments(directory) : new Map<string, OrganizationSegment[]>();
  const order = new Map([...pathIndex.keys()].map((id, index) => [id, index]));
  const owners = new Map(directory?.vehicles.map(vehicle => [vehicle.id, vehicle.organizationId]));
  const allowed: readonly SelectChoice[] = allowedChoices ?? (fleet ?? all).map(vehicle => ({
    value: valueKind === "id" ? vehicle.id : vehicle.name,
    label: vehicle.name,
  }));
  const choices = allowed.map(option => {
    const choice = typeof option === "string" ? { value: option, label: option } : option;
    const vehicle = byId.get(choice.value) ?? byName.get(choice.value) ?? byName.get(choice.label);
    const org = vehicle ? owners.get(vehicle.id) : undefined;
    const group = backend ? "未分配组织" : (vehicle ? monitorVehicleGroup(vehicle) : "未分配组织");
    return {
      rank: order.get(org ?? unassignedOrganizationId) ?? Number.MAX_SAFE_INTEGER,
      choice: {
        ...choice, groupPath: pathIndex.get(org ?? unassignedOrganizationId) ?? [{ id: group, label: group }],
        keywords: [choice.keywords, vehicle?.id, vehicle?.terminal, vehicle?.selfNo, vehicle?.importedTerminal, vehicle?.productionNo]
          .filter(Boolean).join(" "),
      },
    };
  }).sort((a, b) => a.rank - b.rank || a.choice.label.localeCompare(b.choice.label, "zh-CN"));
  return <GbosSelect {...props} placeholder={backend && !directory ? (error ? "车辆组织目录暂不可用" : "正在读取车辆组织…") : placeholder}
    disabled={disabled || (backend && !directory)} options={choices.map(item => item.choice)} />;
}
