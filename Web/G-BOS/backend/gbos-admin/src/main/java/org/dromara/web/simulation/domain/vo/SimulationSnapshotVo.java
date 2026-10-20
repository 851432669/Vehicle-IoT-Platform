package org.dromara.web.simulation.domain.vo;

import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.List;

/** Explicit simulation response whitelist; never contains auth or tenant configuration. */
public record SimulationSnapshotVo(
    String mode, String generatedAt,
    List<ObjectNode> vehicles, List<ObjectNode> positions, List<ObjectNode> alarms,
    List<ObjectNode> energy, List<ObjectNode> charging, List<ObjectNode> maintenance,
    List<ObjectNode> faults, List<ObjectNode> terminals, List<ObjectNode> personnel,
    List<ObjectNode> telemetry
) { }
