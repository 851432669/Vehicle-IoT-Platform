export const subsystemPathByName: Readonly<Record<string, string>> = {
  整车控制器: "vehicleControlUnit", 驱动电机: "DrivingMotor", 动力电池: "PowerBattery", 灭火器: "Extinguisher",
  氢燃料: "HydrogenFuel", 热管理: "ThermalManagement", APU: "RangeExtenders", 充电: "SingleCharge",
  发动机系统: "EngineSystem", 后处理系统: "EngineSystemData", 变速箱: "TransmissionSystem", ECAS: "Ecas",
  AEBS: "Aebs", 组合仪表: "InstrumentSystem", TPMS: "TirePressure", 空调系统: "Air",
};
